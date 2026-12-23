//! # v1 — A note for every call
//!
//! [`v0`](crate::v0) has room for one way back, so a function can't call
//! another one. Here every call gets a note of its own, a **frame**, and the
//! frames lie on a second stack. A call puts one on it, and `Return` takes the
//! top one away. So a function can call itself as often as it wants, and every
//! call finds its own way back and its own values.
//!
//! When a function returns, all that belongs to its call goes away: `Return`
//! cuts the stack at `base`, the place where the values of *this* call start.
//! What lies below belongs to the caller. In `100 + double(5)` that is the 100,
//! and it still has to be there afterwards.
//!
//! What is left: `Capture` gives a function a copy of the variable that it
//! takes along, and the copy lives in the frame. A function that wants to count
//! its calls counts in the copy, and `Return` throws it away. It says 1 every
//! time. [`v2`](crate::v2) solves that.
//!
//! Java copies as well. To keep you out of this trap, the compiler refuses a
//! lambda that changes a local variable of the method around it.

use crate::{Error, Frame, Machine, Op, Result, Stack, Value};

use Error::*;
use Op::*;
use Value::*;

pub struct Vm {
    program: Vec<Op>,
    /// The line that runs next.
    at: usize,
    stack: Stack,
    /// One frame for each call that is open, the newest one last.
    frames: Vec<Frame>,
}

/// The memory for frames is not endless. This limit is small,
/// so that you can see it happen.
pub const MAX_FRAMES: usize = 256;

impl Vm {
    fn call(&mut self, line: usize, args: usize) -> Result {
        if self.frames.len() == MAX_FRAMES {
            return Err(TooManyFrames);
        }
        self.frames.push(Frame {
            back: self.at,
            base: self.stack.start_of(args)?,
        });
        self.at = line;
        Ok(())
    }

    fn give_back(&mut self) -> Result {
        let result = self.stack.pop()?;
        let frame = self.frames.pop().ok_or(NoWayBack)?;
        // Away with the values of this call.
        self.stack.cut(frame.base);
        self.stack.push(result);
        self.at = frame.back;
        Ok(())
    }

    /// Where the values of the running function start.
    fn base(&self) -> usize {
        self.frames.last().map_or(0, |frame| frame.base)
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
        Self { program, at: 0, stack: Stack::default(), frames: vec![] }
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
        &self.frames
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::{programs, watch};

    fn run(program: Vec<Op>) -> Result<Value> {
        Vm::new(program).run()
    }

    #[test]
    fn a_call_in_the_middle_of_a_sum_leaves_the_rest_of_the_stack_alone() {
        let mut vm = Vm::new(programs::plus_double());
        assert_eq!(vm.run(), Ok(Number(110)));
        assert_eq!(vm.stack().len(), 1);
    }

    #[test]
    fn a_function_can_call_itself() {
        assert_eq!(run(programs::factorial(5)), Ok(Number(120)));
        assert_eq!(watch::<Vm>(&programs::factorial(5)).deepest, 6);
    }

    #[test]
    fn many_calls_are_not_the_same_as_deep_calls() {
        let fib = watch::<Vm>(&programs::fib(10));
        assert_eq!(fib.result, Ok(Number(55)));
        assert_eq!(fib.calls, 177);
        assert_eq!(fib.deepest, 10);
    }

    #[test]
    fn a_countdown_from_5_has_six_calls_open_at_the_end() {
        let countdown = watch::<Vm>(&programs::countdown(5));
        assert_eq!(countdown.result, Ok(Number(0)));
        assert_eq!(countdown.deepest, 6);
    }

    #[test]
    fn too_many_open_calls_are_an_error() {
        assert_eq!(run(programs::countdown(255)), Ok(Number(0)));
        assert_eq!(run(programs::countdown(256)), Err(TooManyFrames));
    }

    #[test]
    fn a_function_gets_a_copy_so_the_counter_says_one_every_time() {
        let mut vm = Vm::new(programs::counter());
        assert_eq!(vm.run(), Ok(Number(1)));
        assert_eq!(vm.stack()[2..], [Number(1), Number(1), Number(1)]);
    }

    #[test]
    fn return_without_a_call_is_an_error() {
        assert_eq!(run(vec![Push(1), Return]), Err(NoWayBack));
    }
}
