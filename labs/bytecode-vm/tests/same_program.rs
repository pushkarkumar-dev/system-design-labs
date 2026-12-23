//! Random programs. Each one is a formula with functions, like
//! `3 + f1(2 * f3(x), 5)`. It is computed twice: by hand, and by the machine
//! after it was turned into instructions. Both have to get the same number.
//!
//! The programs are random, but the same in every run: the seed is fixed.

use bytecode_vm::Op::{self, *};
use bytecode_vm::{v0, v1, v2, v3, Machine, Value};

const FUNCTIONS: usize = 4;
const ARGS: usize = 2;

enum Formula {
    Number(i64),
    Arg(usize),
    /// Two formulas, with `Add`, `Sub` or `Mul` between them.
    Two(Op, Box<Formula>, Box<Formula>),
    /// If the first one is zero, the second one, else the third one.
    IfZero(Box<Formula>, Box<Formula>, Box<Formula>),
    Call(usize, Vec<Formula>),
}

use Formula as F;

struct Dice(u64);

impl Dice {
    /// A number from 0 to `sides` - 1.
    fn roll(&mut self, sides: usize) -> usize {
        self.0 ^= self.0 << 13;
        self.0 ^= self.0 >> 7;
        self.0 ^= self.0 << 17;
        (self.0 % sides as u64) as usize
    }

    /// `args`: does it have arguments? `calls`: the functions it can call.
    fn formula(&mut self, depth: usize, args: bool, calls: std::ops::Range<usize>) -> F {
        let part = |dice: &mut Dice| Box::new(dice.formula(depth - 1, args, calls.clone()));
        match self.roll(if depth == 0 { 3 } else { 9 }) {
            0 => F::Number(self.roll(4) as i64),
            1 | 2 if args => F::Arg(self.roll(ARGS)),
            1 | 2 => F::Number(self.roll(100) as i64),
            3..=5 => {
                let op = [Add, Sub, Mul][self.roll(3)];
                F::Two(op, part(self), part(self))
            }
            6 => F::IfZero(part(self), part(self), part(self)),
            _ if calls.is_empty() => F::Number(7),
            _ => {
                let f = calls.start + self.roll(calls.len());
                F::Call(f, (0..ARGS).map(|_| *part(self)).collect())
            }
        }
    }
}

fn by_hand(formula: &F, args: &[i64], functions: &[F]) -> i64 {
    let value = |formula: &F| by_hand(formula, args, functions);
    match formula {
        F::Number(n) => *n,
        F::Arg(slot) => args[*slot],
        F::Two(Add, a, b) => value(a).wrapping_add(value(b)),
        F::Two(Sub, a, b) => value(a).wrapping_sub(value(b)),
        F::Two(_, a, b) => value(a).wrapping_mul(value(b)),
        F::IfZero(n, yes, no) => value(if value(n) == 0 { yes } else { no }),
        F::Call(f, values) => {
            let values: Vec<i64> = values.iter().map(value).collect();
            by_hand(&functions[*f], &values, functions)
        }
    }
}

/// Turns formulas into instructions.
struct Compiler {
    program: Vec<Op>,
    /// The line where each function starts.
    starts: Vec<usize>,
}

impl Compiler {
    fn formula(&mut self, formula: &F) {
        match formula {
            F::Number(n) => self.program.push(Push(*n)),
            F::Arg(slot) => self.program.push(Load(*slot)),
            F::Two(op, a, b) => {
                self.formula(a);
                self.formula(b);
                self.program.push(*op);
            }
            F::IfZero(n, yes, no) => {
                self.formula(n);
                let to_yes = self.program.len();
                self.program.push(Halt); // comes later
                self.formula(no);
                let to_end = self.program.len();
                self.program.push(Halt); // comes later
                self.program[to_yes] = JumpIfZero(self.program.len());
                self.formula(yes);
                self.program[to_end] = Jump(self.program.len());
            }
            F::Call(f, values) => {
                values.iter().for_each(|value| self.formula(value));
                self.program.push(Call(self.starts[*f], values.len()));
            }
        }
    }

    /// The body of a function. Each branch has its own `Return`, so a call at
    /// the end of a branch is a tail call.
    fn body(&mut self, formula: &F) {
        if let F::IfZero(n, yes, no) = formula {
            self.formula(n);
            let to_yes = self.program.len();
            self.program.push(Halt); // comes later
            self.body(no);
            self.program[to_yes] = JumpIfZero(self.program.len());
            self.body(yes);
        } else {
            self.formula(formula);
            self.program.push(Return);
        }
    }
}

/// `nested`: may a function call other functions? Only those with a higher
/// number, so every program comes to an end.
fn check<M: Machine>(nested: bool) {
    for seed in 1..=2000 {
        let mut dice = Dice(seed);
        let functions: Vec<F> = (0..FUNCTIONS)
            .map(|f| dice.formula(3, true, if nested { f + 1..FUNCTIONS } else { 0..0 }))
            .collect();
        let main = dice.formula(4, false, 0..FUNCTIONS);

        let mut compiler = Compiler { program: vec![Halt], starts: vec![0; FUNCTIONS] };
        for f in (0..FUNCTIONS).rev() {
            compiler.starts[f] = compiler.program.len();
            compiler.body(&functions[f]);
        }
        compiler.program[0] = Jump(compiler.program.len());
        compiler.formula(&main);
        compiler.program.push(Halt);

        let mut machine = M::new(compiler.program);
        let expected = by_hand(&main, &[], &functions);
        assert_eq!(machine.run(), Ok(Value::Number(expected)), "seed {seed}");
        assert_eq!(machine.stack().len(), 1, "something was left behind, seed {seed}");
        assert!(machine.frames().is_empty());
    }
}

#[test]
fn v0_is_right_as_long_as_no_function_calls_another_one() {
    check::<v0::Vm>(false);
}

#[test]
fn v1_is_right() {
    check::<v1::Vm>(true);
}

#[test]
fn v2_is_right() {
    check::<v2::Vm>(true);
}

#[test]
fn v3_is_right() {
    check::<v3::Vm>(true);
}
