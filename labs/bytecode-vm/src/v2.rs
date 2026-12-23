//! # v2 — Shared variables
//!
//! In [`v1`](crate::v1) a function gets a copy of the variable that it takes
//! along, and everything it does to the copy is lost. Here the variable moves
//! out of the stack into a small box of its own, and both sides hold the same
//! box: the function that owned the variable, and the one that takes it along.
//! So a counter counts, and two functions can work on the same variable.
//!
//! The box also outlives the call that made the variable. A function can
//! return a function, and what that one needs is still there. A function with
//! the variables it took along is called a **closure**. Python, JavaScript and
//! Lua share the variable like this.
//!
//! `Load` and `Store` look into the box by themselves, so a program doesn't
//! need to know which of its variables are shared.
//!
//! What is left: every call still opens a frame. `countdown(1000)` needs 1001
//! of them, and none of the callers has anything left to do. [`v3`](crate::v3)
//! solves that.

use std::cell::RefCell;
use std::rc::Rc;

use crate::v1::MAX_FRAMES;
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

fn in_a_box(value: &Value) -> Value {
    Shared(Rc::new(RefCell::new(value.clone())))
}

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
        let value = match self.stack.at(self.base() + slot)? {
            Shared(variable) => variable.borrow().clone(),
            value => value.clone(),
        };
        self.stack.push(value);
        Ok(())
    }

    fn store(&mut self, slot: usize) -> Result {
        let value = self.stack.pop()?;
        match self.stack.at(self.base() + slot)? {
            Shared(variable) => *variable.borrow_mut() = value,
            place => *place = value,
        }
        Ok(())
    }

    fn capture(&mut self, slot: usize) -> Result {
        let variable = self.stack.at(self.base() + slot)?;
        let shared = match &*variable {
            // Another function took it along already.
            Shared(same) => Shared(same.clone()),
            value => in_a_box(value),
        };
        // From now on both sides hold the same box.
        *variable = shared.clone();
        self.stack.captured()?.push(shared);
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
    fn a_counter_counts_from_call_to_call() {
        let mut vm = Vm::new(programs::counter());
        assert_eq!(vm.run(), Ok(Number(3)));
        assert_eq!(vm.stack()[2..], [Number(1), Number(2), Number(3)]);
    }

    #[test]
    fn two_functions_work_on_the_same_variable() {
        assert_eq!(run(programs::account()), Ok(Number(150)));
    }

    #[test]
    fn the_owner_sees_the_change_too() {
        // The counter program, and the main program reads `count` at the end.
        let mut program = programs::counter();
        program[7] = Load(0);
        program[8] = Halt;
        assert_eq!(run(program), Ok(Number(2)));
    }

    #[test]
    fn two_counters_do_not_disturb_each_other() {
        let mut vm = Vm::new(programs::two_counters());
        vm.run().unwrap();
        assert_eq!(vm.stack()[2..], [Number(1), Number(2), Number(1)]);
    }

    #[test]
    fn a_function_can_take_another_function_along() {
        // double(n) = n + n; twice = (n) => double(double(n)); twice(5)
        let program = vec![
            MakeFunction(7), // 0: double is slot 0
            MakeFunction(11), // 1: twice is slot 1
            Capture(0),      // 2
            Load(1),         // 3
            Push(5),         // 4
            CallValue(1),    // 5
            Halt,            // 6
            Load(0),         // 7
            Load(0),         // 8
            Add,             // 9
            Return,          // 10
            Load(1),         // 11: double, for the second call
            Load(1),         // 12: double, for the first one
            Load(0),         // 13
            CallValue(1),    // 14
            CallValue(1),    // 15
            Return,          // 16
        ];
        assert_eq!(run(program), Ok(Number(20)));
    }

    #[test]
    fn plain_calls_work_as_before() {
        assert_eq!(run(programs::plus_double()), Ok(Number(110)));
        assert_eq!(run(programs::factorial(5)), Ok(Number(120)));
        assert_eq!(watch::<Vm>(&programs::countdown(5)).deepest, 6);
        assert_eq!(run(programs::countdown(1000)), Err(TooManyFrames));
    }
}
