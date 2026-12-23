//! # v0 — One way back
//!
//! All values lie on a stack. An instruction takes what it needs from the top
//! and puts its result there. So `2 + 3 * 4` needs no brackets and no names:
//! push 2, push 3, push 4, multiply, add. The JVM works the same way.
//!
//! A function finds its arguments on the stack. When it is called, the machine
//! writes a note: where to go on afterwards, and where in the stack the values
//! of this call start. `Return` uses the note and throws it away.
//!
//! But there is room for one note only. When a function calls another function
//! (or itself), the new note replaces the old one. The inner call still finds
//! its way back, and the outer one never does. [`v1`](crate::v1) keeps a note
//! for every call.
//!
//! Processors have this problem too: an ARM chip has one register for the way
//! back. A function that calls another one has to save it on the stack first.

use crate::{Error, Frame, Machine, Op, Result, Stack, Value};

use Error::*;
use Op::*;
use Value::*;

pub struct Vm {
    program: Vec<Op>,
    /// The line that runs next.
    at: usize,
    stack: Stack,
    /// The way back from the call that is open.
    note: Option<Frame>,
}

impl Vm {
    fn call(&mut self, line: usize, args: usize) -> Result {
        self.note = Some(Frame {
            back: self.at,
            base: self.stack.start_of(args)?,
        });
        self.at = line;
        Ok(())
    }

    fn give_back(&mut self) -> Result {
        let result = self.stack.pop()?;
        let note = self.note.take().ok_or(NoWayBack)?;
        // Away with the values of this call.
        self.stack.cut(note.base);
        self.stack.push(result);
        self.at = note.back;
        Ok(())
    }

    /// Where the values of the running function start.
    fn base(&self) -> usize {
        self.note.map_or(0, |note| note.base)
    }

    fn load(&mut self, slot: usize) -> Result {
        let value = self.stack.at(self.base() + slot)?.clone();
        self.stack.push(value);
        Ok(())
    }

    fn store(&mut self, slot: usize) -> Result {
        let value = self.stack.pop()?;
        *self.stack.at(self.base() + slot)? = value;
        Ok(())
    }

    fn capture(&mut self, slot: usize) -> Result {
        let copy = self.stack.at(self.base() + slot)?.clone();
        self.stack.captured()?.push(copy);
        Ok(())
    }
}

impl Machine for Vm {
    fn new(program: Vec<Op>) -> Self {
        Self { program, at: 0, stack: Stack::default(), note: None }
    }

    fn step(&mut self) -> Result<bool> {
        let op = *self.program.get(self.at).ok_or(NoSuchLine)?;
        self.at += 1;
        match op {
            Push(n) => self.stack.push(Number(n)),
            Add => self.stack.two(i64::wrapping_add)?,
            Sub => self.stack.two(i64::wrapping_sub)?,
            Mul => self.stack.two(i64::wrapping_mul)?,
            Load(slot) => self.load(slot)?,
            Store(slot) => self.store(slot)?,
            Jump(line) => self.at = line,
            JumpIfZero(line) => {
                if self.stack.number()? == 0 {
                    self.at = line;
                }
            }
            Call(line, args) => self.call(line, args)?,
            MakeFunction(line) => {
                self.stack.push(Function(line, vec![]));
            }
            Capture(slot) => self.capture(slot)?,
            CallValue(args) => {
                let (line, values) = self.stack.open_function(args)?;
                self.call(line, values)?;
            }
            Return => self.give_back()?,
            Halt => return Ok(false),
        }
        Ok(true)
    }

    fn at(&self) -> usize {
        self.at
    }

    fn stack(&self) -> &[Value] {
        self.stack.values()
    }

    fn frames(&self) -> &[Frame] {
        self.note.as_slice()
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::programs;

    fn run(program: Vec<Op>) -> Result<Value> {
        Vm::new(program).run()
    }

    #[test]
    fn two_plus_three_times_four() {
        assert_eq!(run(vec![Push(2), Push(3), Push(4), Mul, Add, Halt]), Ok(Number(14)));
    }

    #[test]
    fn minus_takes_the_top_from_the_one_below() {
        assert_eq!(run(vec![Push(10), Push(3), Sub, Halt]), Ok(Number(7)));
    }

    #[test]
    fn a_loop_adds_up_the_numbers_from_1_to_10() {
        assert_eq!(run(programs::sum(10)), Ok(Number(55)));
        assert_eq!(run(programs::sum(0)), Ok(Number(0)));
    }

    #[test]
    fn a_call_in_the_middle_of_a_sum_leaves_the_rest_of_the_stack_alone() {
        let mut vm = Vm::new(programs::plus_double());
        assert_eq!(vm.run(), Ok(Number(110)));
        assert_eq!(vm.stack().len(), 1);
    }

    #[test]
    fn after_a_call_the_main_program_finds_its_own_slots_again() {
        // x = 7; double(5); x
        let program =
            vec![Push(7), Push(5), Call(5, 1), Load(0), Halt, Load(0), Load(0), Add, Return];
        assert_eq!(run(program), Ok(Number(7)));
    }

    #[test]
    fn a_function_that_calls_itself_loses_its_way_back() {
        assert_eq!(run(programs::factorial(0)), Ok(Number(1)));
        assert_eq!(run(programs::factorial(1)), Err(NoWayBack));
        assert_eq!(run(programs::factorial(5)), Err(NoWayBack));
    }

    #[test]
    fn a_wrong_program_is_an_error_and_not_a_crash() {
        assert_eq!(run(vec![Add]), Err(EmptyStack));
        assert_eq!(run(vec![Push(1), Call(9, 2)]), Err(EmptyStack));
        assert_eq!(run(vec![CallValue(0)]), Err(EmptyStack));
        assert_eq!(run(vec![Push(1), CallValue(0)]), Err(NotAFunction));
        assert_eq!(run(vec![Push(1), Push(1), Capture(0)]), Err(NotAFunction));
        assert_eq!(run(vec![Push(1), MakeFunction(0), Add]), Err(NotANumber));
        assert_eq!(run(vec![Load(0)]), Err(NoSuchSlot));
        assert_eq!(run(vec![Push(1), Store(3)]), Err(NoSuchSlot));
        assert_eq!(run(vec![Jump(7)]), Err(NoSuchLine));
        assert_eq!(run(vec![Push(1), Return]), Err(NoWayBack));
        assert_eq!(run(vec![Halt]), Err(EmptyStack));
    }

    #[test]
    fn a_number_that_gets_too_big_wraps_around_like_a_long_in_java() {
        assert_eq!(run(vec![Push(i64::MAX), Push(1), Add, Halt]), Ok(Number(i64::MIN)));
    }
}
