//! # v3 — A call at the very end
//!
//! When `countdown(5)` calls `countdown(4)`, it has nothing left to do: the
//! next instruction is `Return`. In [`v2`](crate::v2) its frame stays open
//! anyway, only to hand the result on. Here the new call takes over that frame.
//! The old values go away, the new arguments move into their place, and the
//! way back stays the one of the first call. So a countdown from a million
//! needs one frame. This is a **tail call**.
//!
//! It only works when nothing is left to do. `factorial(5)` still has to
//! multiply after its call, and the 5 waits in the frame. So it keeps its
//! frame, and `factorial(1000)` still fails.
//!
//! Lua and Scheme promise this in the language. HotSpot, the usual JVM, doesn't
//! do it. Kotlin and Scala can turn a function that calls itself at the end into
//! a loop, before the JVM ever sees it.
//!
//! The price: a frame that is gone can't tell you anything. When something
//! fails after a million calls, the list of open calls has one line.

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
        let args = self.stack.start_of(args)?;
        if self.program.get(self.at) == Some(&Return) {
            // Nothing is left to do here. The new call
            // takes over this frame: only its arguments stay.
            self.stack.remove(self.base(), args);
        } else {
            self.open_frame(args)?;
        }
        self.at = line;
        Ok(())
    }

    fn open_frame(&mut self, base: usize) -> Result {
        if self.frames.len() == MAX_FRAMES {
            return Err(TooManyFrames);
        }
        self.frames.push(Frame { back: self.at, base });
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
    fn a_countdown_needs_one_frame_however_long_it_is() {
        for n in [0, 5, 100_000] {
            let countdown = watch::<Vm>(&programs::countdown(n));
            assert_eq!(countdown.result, Ok(Number(0)));
            assert_eq!(countdown.calls, n as usize + 1);
            assert_eq!(countdown.deepest, 1);
        }
    }

    #[test]
    fn the_stack_of_values_does_not_grow_either() {
        let mut vm = Vm::new(programs::countdown(1000));
        let mut most = 0;
        while vm.step().unwrap() {
            most = most.max(vm.stack().len());
        }
        assert_eq!(most, 3);
    }

    #[test]
    fn a_function_that_still_has_to_multiply_keeps_its_frame() {
        let factorial = watch::<Vm>(&programs::factorial(5));
        assert_eq!(factorial.result, Ok(Number(120)));
        assert_eq!(factorial.deepest, 6);
        assert_eq!(run(programs::factorial(1000)), Err(TooManyFrames));
    }

    #[test]
    fn a_hundred_thousand_fibonacci_steps_in_one_frame() {
        let fib = watch::<Vm>(&programs::fib_tail(100_000));
        // The real number has 20,899 digits. This is what is left of it in 64 bits.
        assert_eq!(fib.result, Ok(Number(2754320626097736315)));
        assert_eq!(fib.deepest, 1);
        assert_eq!(run(programs::fib_tail(30)), Ok(Number(832040)));
    }

    #[test]
    fn the_first_caller_keeps_its_values() {
        // 100 + countdown(5)
        let mut program = vec![Push(100), Push(5), Call(5, 1), Add, Halt];
        for op in &programs::countdown(5)[3..] {
            program.push(match *op {
                Call(line, args) => Call(line + 2, args),
                JumpIfZero(line) => JumpIfZero(line + 2),
                op => op,
            });
        }
        assert_eq!(run(program), Ok(Number(100)));
    }

    #[test]
    fn a_function_value_can_be_the_last_call_too() {
        // count = 0; next = () => ...; again = () => next(); again(); again()
        let program = vec![
            Push(0),          // 0: count is slot 0
            MakeFunction(10), // 1: next is slot 1
            Capture(0),       // 2
            MakeFunction(16), // 3: again is slot 2
            Capture(1),       // 4
            Load(2),          // 5
            CallValue(0),     // 6
            Load(2),          // 7
            CallValue(0),     // 8
            Halt,             // 9
            Load(0),          // 10
            Push(1),          // 11
            Add,              // 12
            Store(0),         // 13
            Load(0),          // 14
            Return,           // 15
            Load(0),          // 16
            CallValue(0),     // 17
            Return,           // 18
        ];
        let again = watch::<Vm>(&program);
        assert_eq!(again.result, Ok(Number(2)));
        assert_eq!(again.deepest, 1);
    }

    #[test]
    fn shared_variables_work_as_before() {
        assert_eq!(run(programs::counter()), Ok(Number(3)));
        assert_eq!(run(programs::account()), Ok(Number(150)));
        assert_eq!(run(programs::two_counters()), Ok(Number(1)));
    }
}
