//! # Bytecode VM
//!
//! A small machine that runs programs the way the JVM and CPython do: one
//! instruction after the other, with all values on a stack.
//!
//! - [`v0`]: a stack of values, and one note with the way back from a call
//! - [`v1`]: a note for every call that is open (a "frame")
//! - [`v2`]: functions share the variables they take along (a "closure")
//! - [`v3`]: a call at the very end of a function takes over its frame
//!   (a "tail call")
//!
//! The same [`programs`] run on all four. What the versions have in common
//! stands here: the instructions, the values, and the stack.

use std::cell::RefCell;
use std::fmt;
use std::rc::Rc;

pub mod programs;
pub mod v0;
pub mod v1;
pub mod v2;
pub mod v3;

use Value::*;

/// One instruction. A "slot" is a variable of the function that is running:
/// first its arguments, then whatever it puts on the stack.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Op {
    /// Put a number on the stack.
    Push(i64),
    /// Take two numbers from the stack, and put the result back.
    Add,
    Sub,
    Mul,
    /// Put the value of a slot on the stack.
    Load(usize),
    /// Take the top value, and put it into a slot.
    Store(usize),
    /// Go on in this line.
    Jump(usize),
    /// Take the top number. If it is zero, go on in this line.
    JumpIfZero(usize),
    /// Call the function that starts in this line. The top values of the
    /// stack are its arguments, and the second number says how many.
    Call(usize, usize),
    /// Put a function on the stack, as a value. It starts in this line.
    MakeFunction(usize),
    /// The function on top of the stack takes the variable in this slot along.
    Capture(usize),
    /// Call a function value. It lies on the stack, under so many arguments.
    CallValue(usize),
    /// Back to the caller. The top value is the result.
    Return,
    Halt,
}

/// Everything that can lie on the stack.
#[derive(Clone, PartialEq)]
pub enum Value {
    Number(i64),
    /// The line where the function starts, and the variables it took along.
    Function(usize, Vec<Value>),
    /// A variable that several functions use together. Only v2 and v3 need it.
    Shared(Rc<RefCell<Value>>),
}

impl fmt::Display for Value {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Number(n) => write!(f, "{n}"),
            Function(line, _) => write!(f, "fn@{line}"),
            Shared(variable) => write!(f, "[{}]", variable.borrow()),
        }
    }
}

impl fmt::Debug for Value {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{self}")
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Error {
    /// An instruction needed a value, and there was none.
    EmptyStack,
    NotANumber,
    NotAFunction,
    NoSuchSlot,
    NoSuchLine,
    /// A function is done, but nobody knows where to go on.
    NoWayBack,
    /// Too many calls are open. In Java this is a `StackOverflowError`.
    TooManyFrames,
}

/// Most instructions have nothing to give back but an error.
pub type Result<T = ()> = std::result::Result<T, Error>;

/// The note that a call leaves behind.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Frame {
    /// The line where the caller goes on.
    pub back: usize,
    /// The place in the stack where the values of this call start.
    pub base: usize,
}

/// What every version can do, so that the same program runs on all of them.
pub trait Machine {
    fn new(program: Vec<Op>) -> Self;

    /// Run one instruction. Returns false when the program is over.
    fn step(&mut self) -> Result<bool>;

    /// The line that runs next.
    fn at(&self) -> usize;

    fn stack(&self) -> &[Value];

    /// The calls that are open, the newest one last.
    fn frames(&self) -> &[Frame];

    /// Run the whole program. The top value is the result.
    fn run(&mut self) -> Result<Value> {
        while self.step()? {}
        self.stack().last().cloned().ok_or(Error::EmptyStack)
    }
}

/// The stack of values.
#[derive(Default)]
pub struct Stack(Vec<Value>);

impl Stack {
    pub fn push(&mut self, value: Value) {
        self.0.push(value);
    }

    pub fn pop(&mut self) -> Result<Value> {
        self.0.pop().ok_or(Error::EmptyStack)
    }

    pub fn number(&mut self) -> Result<i64> {
        match self.pop()? {
            Number(n) => Ok(n),
            _ => Err(Error::NotANumber),
        }
    }

    /// Take two numbers, and put the result back.
    pub fn two(&mut self, f: fn(i64, i64) -> i64) -> Result {
        let b = self.number()?;
        let a = self.number()?;
        self.push(Number(f(a, b)));
        Ok(())
    }

    /// The place where the top `count` values start.
    pub fn start_of(&self, count: usize) -> Result<usize> {
        self.0.len().checked_sub(count).ok_or(Error::EmptyStack)
    }

    pub fn at(&mut self, place: usize) -> Result<&mut Value> {
        self.0.get_mut(place).ok_or(Error::NoSuchSlot)
    }

    /// Take out the values from one place up to another one.
    pub fn remove(&mut self, from: usize, to: usize) {
        self.0.drain(from.min(to)..to);
    }

    /// Throw away everything from this place on.
    pub fn cut(&mut self, place: usize) {
        self.0.truncate(place);
    }

    /// The variables that the function on top of the stack takes along.
    pub fn captured(&mut self) -> Result<&mut Vec<Value>> {
        match self.0.last_mut() {
            Some(Function(_, captured)) => Ok(captured),
            _ => Err(Error::NotAFunction),
        }
    }

    /// A function lies under its arguments. Take it out, and put the variables
    /// it took along on top of them, so that they are slots like all others.
    /// Returns the line where it starts, and how many values it gets.
    pub fn open_function(&mut self, args: usize) -> Result<(usize, usize)> {
        let place = self.start_of(args + 1)?;
        if !matches!(self.0[place], Function(..)) {
            return Err(Error::NotAFunction);
        }
        let Function(line, captured) = self.0.remove(place) else {
            unreachable!()
        };
        let values = args + captured.len();
        self.0.extend(captured);
        Ok((line, values))
    }

    pub fn values(&self) -> &[Value] {
        &self.0
    }
}

/// What you can count when you watch a machine at work.
#[derive(Debug, Clone, PartialEq)]
pub struct Watched {
    pub result: Result<Value>,
    pub steps: usize,
    /// All calls from start to end.
    pub calls: usize,
    /// The most calls that were open at the same time.
    pub deepest: usize,
}

/// Run a program, and count on the way.
pub fn watch<M: Machine>(program: &[Op]) -> Watched {
    let mut machine = M::new(program.to_vec());
    let (mut steps, mut calls, mut deepest) = (0, 0, 0);
    let result = loop {
        if let Some(Op::Call(..) | Op::CallValue(_)) = program.get(machine.at()) {
            calls += 1;
        }
        steps += 1;
        match machine.step() {
            Ok(true) => deepest = deepest.max(machine.frames().len()),
            Ok(false) => break machine.stack().last().cloned().ok_or(Error::EmptyStack),
            Err(error) => break Err(error),
        }
    };
    Watched { result, steps, calls, deepest }
}
