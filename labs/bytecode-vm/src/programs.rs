//! The programs that run on every version. The number behind an instruction is
//! its line. What a function takes along lies behind its arguments.

use crate::Op::{self, *};

/// `100 + double(5)`
pub fn plus_double() -> Vec<Op> {
    vec![
        Push(100),  // 0
        Push(5),    // 1
        Call(5, 1), // 2
        Add,        // 3
        Halt,       // 4
        // double(n) = n + n
        Load(0), // 5
        Load(0), // 6
        Add,     // 7
        Return,  // 8
    ]
}

/// The function calls itself, and still has to multiply afterwards.
pub fn factorial(n: i64) -> Vec<Op> {
    vec![
        Push(n),    // 0
        Call(3, 1), // 1
        Halt,       // 2
        // factorial(n) = if n == 0 { 1 } else { n * factorial(n - 1) }
        Load(0),        // 3
        JumpIfZero(12), // 4
        Load(0),        // 5: this n waits for the multiplication
        Load(0),        // 6
        Push(1),        // 7
        Sub,            // 8
        Call(3, 1),     // 9
        Mul,            // 10
        Return,         // 11
        Push(1),        // 12
        Return,         // 13
    ]
}

/// The function calls itself, and has nothing left to do afterwards.
pub fn countdown(n: i64) -> Vec<Op> {
    vec![
        Push(n),    // 0
        Call(3, 1), // 1
        Halt,       // 2
        // countdown(n) = if n == 0 { 0 } else { countdown(n - 1) }
        Load(0),        // 3
        JumpIfZero(10), // 4
        Load(0),        // 5
        Push(1),        // 6
        Sub,            // 7
        Call(3, 1),     // 8
        Return,         // 9
        Push(0),        // 10
        Return,         // 11
    ]
}

/// ```text
/// count = 0
/// next = () => { count = count + 1; return count }
/// next(); next(); next()
/// ```
pub fn counter() -> Vec<Op> {
    vec![
        Push(0),          // 0: count is slot 0
        MakeFunction(10), // 1: next is slot 1
        Capture(0),       // 2
        Load(1),          // 3
        CallValue(0),     // 4
        Load(1),          // 5
        CallValue(0),     // 6
        Load(1),          // 7
        CallValue(0),     // 8
        Halt,             // 9
        // next(), with count in slot 0
        Load(0),  // 10
        Push(1),  // 11
        Add,      // 12
        Store(0), // 13
        Load(0),  // 14
        Return,   // 15
    ]
}

/// ```text
/// money = 100
/// pay_in = (x) => { money = money + x; return money }
/// show = () => money
/// pay_in(50); show()
/// ```
pub fn account() -> Vec<Op> {
    vec![
        Push(100),        // 0: money is slot 0
        MakeFunction(11), // 1: pay_in is slot 1
        Capture(0),       // 2
        MakeFunction(17), // 3: show is slot 2
        Capture(0),       // 4
        Load(1),          // 5
        Push(50),         // 6
        CallValue(1),     // 7
        Load(2),          // 8
        CallValue(0),     // 9
        Halt,             // 10
        // pay_in(x), with x in slot 0 and money in slot 1
        Load(1),  // 11
        Load(0),  // 12
        Add,      // 13
        Store(1), // 14
        Load(1),  // 15
        Return,   // 16
        // show(), with money in slot 0
        Load(0), // 17
        Return,  // 18
    ]
}

/// ```text
/// make_counter = () => { count = 0; return next }
/// a = make_counter(); b = make_counter()
/// a(); a(); b()
/// ```
pub fn two_counters() -> Vec<Op> {
    vec![
        Call(9, 0),   // 0: a is slot 0
        Call(9, 0),   // 1: b is slot 1
        Load(0),      // 2
        CallValue(0), // 3
        Load(0),      // 4
        CallValue(0), // 5
        Load(1),      // 6
        CallValue(0), // 7
        Halt,         // 8
        // make_counter()
        Push(0),          // 9: count is slot 0
        MakeFunction(13), // 10
        Capture(0),       // 11
        Return,           // 12: its frame is gone now, and count is still needed
        // next(), with count in slot 0
        Load(0),  // 13
        Push(1),  // 14
        Add,      // 15
        Store(0), // 16
        Load(0),  // 17
        Return,   // 18
    ]
}

/// `1 + 2 + ... + n`, with a loop and no call.
pub fn sum(n: i64) -> Vec<Op> {
    vec![
        Push(0),        // 0: the sum is slot 0
        Push(n),        // 1: n is slot 1
        Load(1),        // 2
        JumpIfZero(13), // 3
        Load(0),        // 4
        Load(1),        // 5
        Add,            // 6
        Store(0),       // 7
        Load(1),        // 8
        Push(1),        // 9
        Sub,            // 10
        Store(1),       // 11
        Jump(2),        // 12
        Load(0),        // 13
        Halt,           // 14
    ]
}

/// The plain Fibonacci function: two calls in every call.
pub fn fib(n: i64) -> Vec<Op> {
    vec![
        Push(n),    // 0
        Call(3, 1), // 1
        Halt,       // 2
        // fib(n) = if n < 2 { n } else { fib(n - 1) + fib(n - 2) }
        Load(0),        // 3
        JumpIfZero(19), // 4
        Load(0),        // 5
        Push(1),        // 6
        Sub,            // 7
        JumpIfZero(19), // 8
        Load(0),        // 9
        Push(1),        // 10
        Sub,            // 11
        Call(3, 1),     // 12
        Load(0),        // 13
        Push(2),        // 14
        Sub,            // 15
        Call(3, 1),     // 16
        Add,            // 17
        Return,         // 18
        Load(0),        // 19
        Return,         // 20
    ]
}

/// Fibonacci with the last two numbers as arguments. So the call is the last
/// thing that happens.
pub fn fib_tail(n: i64) -> Vec<Op> {
    vec![
        Push(n),    // 0
        Push(0),    // 1
        Push(1),    // 2
        Call(5, 3), // 3
        Halt,       // 4
        // fib(n, a, b) = if n == 0 { a } else { fib(n - 1, b, a + b) }
        Load(0),        // 5
        JumpIfZero(16), // 6
        Load(0),        // 7
        Push(1),        // 8
        Sub,            // 9
        Load(2),        // 10
        Load(1),        // 11
        Load(2),        // 12
        Add,            // 13
        Call(5, 3),     // 14
        Return,         // 15
        Load(1),        // 16
        Return,         // 17
    ]
}
