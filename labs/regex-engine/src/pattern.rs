//! Reads a pattern like `^(a|b)+c$` and turns it into a tree.
//!
//! Supported: characters, `.`, `[a-z]`, `[^a-z]`, `\d \w \s \D \W \S`,
//! `\n \t \r`, `( )`, `|`, `*`, `+`, `?`, `^` and `$`. Everything else that
//! means something in other engines is an error here, and never a guess.

use Part::*;

/// The longest pattern. Brackets can be nested, and every level needs memory.
pub const MAX_LENGTH: usize = 200;

/// A part of a pattern.
#[derive(Debug, Clone, PartialEq)]
pub enum Part {
    /// One character, like `a`, `.` or `[a-z]`.
    Char(Chars),
    /// `^`
    Start,
    /// `$`
    End,
    /// One part after the other. An empty list matches the empty text.
    Sequence(Vec<Part>),
    /// `a|b`
    Either(Box<Part>, Box<Part>),
    /// `a?`
    Maybe(Box<Part>),
    /// `a*`
    Star(Box<Part>),
    /// `a+`
    Plus(Box<Part>),
}

/// The characters that fit in one place.
#[derive(Debug, Clone, PartialEq)]
pub struct Chars {
    ranges: Vec<(char, char)>,
    /// `[^a-z]`: everything fits, but not these.
    not: bool,
}

impl Chars {
    fn one(c: char) -> Self {
        Self { ranges: vec![(c, c)], not: false }
    }

    pub fn fit(&self, c: char) -> bool {
        let listed = self.ranges.iter().any(|&(from, to)| from <= c && c <= to);
        listed != self.not
    }

    /// Some if it is a single character.
    fn single(&self) -> Option<char> {
        match self.ranges[..] {
            [(from, to)] if from == to && !self.not => Some(from),
            _ => None,
        }
    }
}

pub fn parse(pattern: &str) -> Result<Part, String> {
    let mut parser = Parser { chars: pattern.chars().collect(), at: 0 };
    if parser.chars.len() > MAX_LENGTH {
        return Err(format!("a pattern can have {MAX_LENGTH} characters at most"));
    }
    let part = parser.either()?;
    match parser.peek() {
        None => Ok(part),
        Some(_) => Err(format!("the ) at {} was never opened", parser.at)),
    }
}

struct Parser {
    chars: Vec<char>,
    at: usize,
}

impl Parser {
    fn peek(&self) -> Option<char> {
        self.chars.get(self.at).copied()
    }

    fn next(&mut self) -> Option<char> {
        let c = self.peek();
        self.at += 1;
        c
    }

    /// Go on, if this is the next character.
    fn eat(&mut self, c: char) -> bool {
        let found = self.peek() == Some(c);
        if found {
            self.at += 1;
        }
        found
    }

    /// `a|b|c`
    fn either(&mut self) -> Result<Part, String> {
        let first = self.sequence()?;
        if self.eat('|') {
            Ok(Either(Box::new(first), Box::new(self.either()?)))
        } else {
            Ok(first)
        }
    }

    /// `abc`
    fn sequence(&mut self) -> Result<Part, String> {
        let mut parts = vec![];
        while !matches!(self.peek(), None | Some('|' | ')')) {
            parts.push(self.repeated()?);
        }
        Ok(Sequence(parts))
    }

    /// `a`, `a*`, `a+` or `a?`
    fn repeated(&mut self) -> Result<Part, String> {
        let part = self.one()?;
        if self.eat('*') {
            Ok(Star(Box::new(part)))
        } else if self.eat('+') {
            Ok(Plus(Box::new(part)))
        } else if self.eat('?') {
            Ok(Maybe(Box::new(part)))
        } else {
            Ok(part)
        }
    }

    fn one(&mut self) -> Result<Part, String> {
        let at = self.at;
        match self.next().ok_or("the pattern ends too early")? {
            '^' => Ok(Start),
            '$' => Ok(End),
            '.' => Ok(Char(Chars { ranges: vec![('\n', '\n')], not: true })),
            '\\' => Ok(Char(self.escaped()?)),
            '[' => Ok(Char(self.class()?)),
            '(' => {
                let part = self.either()?;
                if self.eat(')') {
                    Ok(part)
                } else {
                    Err(format!("the ( at {at} is never closed"))
                }
            }
            c @ ('*' | '+' | '?') => Err(format!("the {c} at {at} has nothing to repeat")),
            '{' => Err(format!("the {{ at {at}: a{{2}} is not supported, write aa")),
            c => Ok(Char(Chars::one(c))),
        }
    }

    /// What stands behind a backslash.
    fn escaped(&mut self) -> Result<Chars, String> {
        let c = self.next().ok_or("the pattern ends with a backslash")?;
        let ranges = match c {
            'd' | 'D' => vec![('0', '9')],
            'w' | 'W' => vec![('a', 'z'), ('A', 'Z'), ('0', '9'), ('_', '_')],
            's' | 'S' => vec![(' ', ' '), ('\t', '\r')],
            'n' => vec![('\n', '\n')],
            't' => vec![('\t', '\t')],
            'r' => vec![('\r', '\r')],
            c if c.is_ascii_alphanumeric() => return Err(format!("\\{c} is not supported")),
            c => vec![(c, c)],
        };
        Ok(Chars { ranges, not: matches!(c, 'D' | 'W' | 'S') })
    }

    /// `[a-z_]` or `[^0-9]`. The first bracket was read already.
    fn class(&mut self) -> Result<Chars, String> {
        let not = self.eat('^');
        let mut ranges = vec![];
        while !self.eat(']') {
            let first = self.class_char()?;
            let to_the_end = self.chars.get(self.at + 1) == Some(&']');
            if self.peek() != Some('-') || to_the_end {
                ranges.extend(first.ranges);
                continue;
            }
            let dash = self.at;
            self.at += 1;
            match (first.single(), self.class_char()?.single()) {
                (Some(from), Some(to)) if from <= to => ranges.push((from, to)),
                _ => return Err(format!("the - at {dash} makes no range")),
            }
        }
        if ranges.is_empty() {
            return Err("there is nothing between [ and ]".into());
        }
        Ok(Chars { ranges, not })
    }

    fn class_char(&mut self) -> Result<Chars, String> {
        match self.next().ok_or("a [ is never closed")? {
            '\\' => {
                let chars = self.escaped()?;
                if chars.not {
                    return Err("\\D, \\W and \\S are not supported between [ and ]".into());
                }
                Ok(chars)
            }
            '[' => Err("write \\[ for a [ inside of [ ]".into()),
            c => Ok(Chars::one(c)),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn fit(class: &str, c: char) -> bool {
        match parse(class).unwrap() {
            Sequence(parts) => match &parts[..] {
                [Char(chars)] => chars.fit(c),
                _ => panic!("not a single character"),
            },
            _ => panic!("not a sequence"),
        }
    }

    #[test]
    fn a_repetition_belongs_to_the_part_right_before_it() {
        let a = || Char(Chars::one('a'));
        let b = || Char(Chars::one('b'));
        assert_eq!(parse("ab+"), Ok(Sequence(vec![a(), Plus(Box::new(b()))])));
        let group = Sequence(vec![a(), b()]);
        assert_eq!(parse("(ab)+"), Ok(Sequence(vec![Plus(Box::new(group))])));
    }

    #[test]
    fn a_bar_splits_all_that_stands_around_it() {
        let a = Sequence(vec![Start, Char(Chars::one('a'))]);
        let b = Sequence(vec![Char(Chars::one('b')), End]);
        assert_eq!(parse("^a|b$"), Ok(Either(Box::new(a), Box::new(b))));
    }

    #[test]
    fn classes() {
        assert!(fit("[a-c_]", 'b') && fit("[a-c_]", '_') && !fit("[a-c_]", 'd'));
        assert!(!fit("[^a-c]", 'b') && fit("[^a-c]", 'd'));
        assert!(fit("[a-]", '-') && fit("[-a]", '-') && fit("[a-]", 'a'));
        assert!(fit(r"[\d.]", '7') && fit(r"[\d.]", '.') && !fit(r"[\d.]", 'd'));
        assert!(fit(r"[\]\\]", ']') && fit(r"[\]\\]", '\\'));
        assert!(fit("[é-ü]", 'ö'));
    }

    #[test]
    fn escapes() {
        assert!(fit(r"\d", '7') && !fit(r"\d", 'd') && fit(r"\D", 'd'));
        assert!(fit(r"\w", '_') && !fit(r"\w", '-') && fit(r"\W", '-'));
        assert!(fit(r"\s", '\t') && !fit(r"\s", 's') && fit(r"\S", 's'));
        assert!(fit(r"\n", '\n') && !fit(r"\n", 'n'));
        assert!(fit(r"\.", '.') && !fit(r"\.", 'x') && fit(".", 'x') && !fit(".", '\n'));
    }

    #[test]
    fn what_is_not_supported_is_an_error_and_never_a_guess() {
        for pattern in [
            "(a", "a)", "*a", "a**", "a+?", "a{2}", "(?:a)", "[a", "[]", "[z-a]", "[a-\\d]", "\\",
            r"\bfoo", r"(a)\1", r"[\D]", "[[a]]",
        ] {
            assert!(parse(pattern).is_err(), "{pattern}");
        }
    }

    #[test]
    fn a_pattern_can_not_eat_all_memory() {
        assert!(parse(&"(".repeat(200)).is_err());
        assert!(parse(&"(".repeat(100_000)).is_err());
        assert!(parse(&("(".repeat(99) + "a" + &")".repeat(99))).is_ok());
        assert!(parse(&"a|".repeat(100)).is_ok());
    }
}
