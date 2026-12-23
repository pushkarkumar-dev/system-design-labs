//! The same programs on all four versions.
//! Run with: cargo run --example demo

use bytecode_vm::{programs, v0, v1, v2, v3, watch, Machine, Op};

/// All results that lie on the stack at the end, after `skip` variables, and
/// the most calls that were open at the same time.
fn outcome<M: Machine>(program: &[Op], skip: usize) -> String {
    let watched = watch::<M>(program);
    if let Err(error) = watched.result {
        return format!("{error:?}");
    }
    let mut machine = M::new(program.to_vec());
    machine.run().unwrap();
    let results: Vec<String> = machine.stack()[skip..].iter().map(|v| v.to_string()).collect();
    format!("{} ({} open)", results.join(", "), watched.deepest)
}

fn row(name: &str, program: Vec<Op>, skip: usize) {
    println!(
        "{name:<20}{:<20}{:<20}{:<20}{}",
        outcome::<v0::Vm>(&program, skip),
        outcome::<v1::Vm>(&program, skip),
        outcome::<v2::Vm>(&program, skip),
        outcome::<v3::Vm>(&program, skip),
    );
}

fn main() {
    println!("The result, and how many calls were open at the same time\n");
    println!("{:<20}{:<20}{:<20}{:<20}v3", "", "v0", "v1", "v2");
    row("sum(10), a loop", programs::sum(10), 2);
    row("100 + double(5)", programs::plus_double(), 0);
    row("factorial(5)", programs::factorial(5), 0);
    row("counter, 3 calls", programs::counter(), 2);
    row("pay in 50, show", programs::account(), 3);
    row("two counters", programs::two_counters(), 2);
    row("countdown(5)", programs::countdown(5), 0);
    row("countdown(1000)", programs::countdown(1000), 0);
    row("factorial(1000)", programs::factorial(1000), 0);

    println!("\nMany calls are not the same as deep calls");
    println!("{:<20}{:>10}{:>22}", "", "all calls", "open at the same time");
    for n in [5, 10, 20] {
        let fib = watch::<v1::Vm>(&programs::fib(n));
        println!("{:<20}{:>10}{:>22}", format!("fib({n}) on v1"), fib.calls, fib.deepest);
    }
    let fib = watch::<v3::Vm>(&programs::fib_tail(100_000));
    println!("{:<20}{:>10}{:>22}", "fib(100000) on v3", fib.calls, fib.deepest);
}
