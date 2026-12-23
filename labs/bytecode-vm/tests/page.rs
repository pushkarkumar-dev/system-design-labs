//! The page of this lab runs a small copy of the four machines in the browser.
//! `page_cases.txt` holds programs and what that copy did with them (made by
//! `node tools/labs_check.mjs bytecode-vm --write`). The real machines have to
//! do the same: the same next line, the same pile of values and the same open
//! calls after each step, and the same end.

use bytecode_vm::Op::{self, *};
use bytecode_vm::{v0, v1, v2, v3, Machine};

fn op(words: &str) -> Op {
    let mut words = words.split(' ');
    let name = words.next().unwrap();
    let numbers: Vec<i64> = words.map(|word| word.parse().unwrap()).collect();
    let line = || numbers[0] as usize;
    match name {
        "push" => Push(numbers[0]),
        "add" => Add,
        "sub" => Sub,
        "mul" => Mul,
        "load" => Load(line()),
        "store" => Store(line()),
        "jump" => Jump(line()),
        "ifzero" => JumpIfZero(line()),
        "call" => Call(line(), numbers[1] as usize),
        "function" => MakeFunction(line()),
        "capture" => Capture(line()),
        "callvalue" => CallValue(line()),
        "return" => Return,
        "halt" => Halt,
        other => panic!("unknown instruction {other}"),
    }
}

/// The last eight of a long list, and how long it is. Like the page writes it.
fn tail(list: Vec<String>) -> String {
    if list.is_empty() {
        return "-".into();
    }
    let long = if list.len() > 8 { format!("{}: ", list.len()) } else { String::new() };
    long + &list[list.len().saturating_sub(8)..].join(" ")
}

fn run<M: Machine>(program: &[Op]) -> Vec<String> {
    let mut machine = M::new(program.to_vec());
    let mut lines = Vec::new();
    let mut n = 0;
    while n < 9000 {
        match machine.step() {
            Ok(true) => n += 1,
            Ok(false) => {
                let result = machine.stack().last().map_or("null".into(), ToString::to_string);
                lines.push(format!("end {result} after {n}"));
                return lines;
            }
            Err(error) => {
                lines.push(format!("end {error:?} after {n}"));
                return lines;
            }
        }
        if n <= 60 || n % 97 == 0 {
            let stack = machine.stack().iter().map(ToString::to_string).collect();
            let frames = machine.frames().iter().map(|f| format!("{}:{}", f.back, f.base)).collect();
            lines.push(format!("{n} {} | {} | {}", machine.at(), tail(stack), tail(frames)));
        }
    }
    lines.push(format!("end circles after {n}"));
    lines
}

#[test]
fn the_machines_on_the_page_do_what_these_do() {
    let mut name = String::new();
    let mut program: Vec<Op> = Vec::new();
    let mut runs = 0;
    let text = include_str!("page_cases.txt");
    for block in text.split("\n\n").filter(|block| block.starts_with("program ")) {
        program.clear();
        let mut expected: Vec<&str> = Vec::new();
        let mut version = 0;
        for line in block.lines().chain(["run v9"]) {
            if let Some(rest) = line.strip_prefix("program ") {
                name = rest.into();
            } else if let Some(rest) = line.strip_prefix("op ") {
                program.push(op(rest));
            } else if let Some(rest) = line.strip_prefix("run v") {
                if !expected.is_empty() {
                    let real = match version {
                        0 => run::<v0::Vm>(&program),
                        1 => run::<v1::Vm>(&program),
                        2 => run::<v2::Vm>(&program),
                        _ => run::<v3::Vm>(&program),
                    };
                    for (i, (page, rust)) in expected.iter().zip(&real).enumerate() {
                        assert_eq!(rust, page, "{name} in v{version}, line {i}");
                    }
                    assert_eq!(real.len(), expected.len(), "{name} in v{version}");
                    runs += 1;
                    expected.clear();
                }
                version = rest.parse().unwrap();
            } else {
                expected.push(line);
            }
        }
    }
    assert!(runs >= 100, "only {runs} runs in page_cases.txt");
}
