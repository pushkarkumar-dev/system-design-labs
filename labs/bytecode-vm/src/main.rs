//! Shows a program at work, instruction after instruction.
//! Run with: cargo run

use bytecode_vm::{programs, v0, v1, Machine, Op};

/// One line for each step: the instruction, then the stack after it. A bar
/// stands where the values of a call start.
fn show<M: Machine>(title: &str, program: Vec<Op>) {
    println!("{title}");
    println!("  line  instruction    stack");
    let mut machine = M::new(program.clone());
    loop {
        let line = machine.at();
        let step = machine.step();
        let mut stack = String::new();
        for place in 0..=machine.stack().len() {
            for _ in machine.frames().iter().filter(|frame| frame.base == place) {
                stack += "| ";
            }
            if let Some(value) = machine.stack().get(place) {
                stack += &format!("{value} ");
            }
        }
        let op = format!("{:?}", program[line]);
        println!("  {line:>4}  {op:<14} {stack}");
        match step {
            Ok(true) => {}
            Ok(false) => break,
            Err(error) => {
                println!("        error: {error:?}");
                break;
            }
        }
    }
    println!();
}

fn main() {
    show::<v0::Vm>("v0: 100 + double(5)", programs::plus_double());
    show::<v0::Vm>("v0: factorial(2) loses its way back", programs::factorial(2));
    show::<v1::Vm>("v1: factorial(2)", programs::factorial(2));
}
