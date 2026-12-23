//! RESP, the language of Redis. A command is a list of parts, and each part says
//! how many bytes it has:
//!
//! ```text
//! *2\r\n  $3\r\n GET\r\n  $6\r\n user:1\r\n
//! 2 parts  3 bytes         6 bytes
//! ```
//!
//! So a value can hold any bytes, also a `\r\n`. Nobody has to search for its end.
//!
//! The answers: `+OK`, `:42` for a number, `$3 ana` for a value, `$-1` for "no
//! such key" and `-ERR …`.
//!
//! A line that does not start with `*` is a command for people who type:
//! `GET user:1`.

/// The parts of a command, and how many bytes it took.
pub type Command = (Vec<Vec<u8>>, usize);

// A client can write any number into a command, and the server would wait for
// that many bytes. Redis has limits here, too.
const MAX_PARTS: usize = 1024;
const MAX_BYTES: usize = 1024 * 1024;
const MAX_LINE: usize = 4096;

/// Reads the command at the start of `bytes`.
///
/// `Ok(None)`: a part of it is still on its way. An error means that this is not
/// RESP, and then nobody can tell where the next command starts.
pub fn parse(bytes: &[u8]) -> Result<Option<Command>, &'static str> {
    if bytes.first() != Some(&b'*') {
        return typed_by_hand(bytes);
    }
    let Some((count, mut at)) = number(bytes, 0, b'*', MAX_PARTS)? else { return Ok(None) };

    let mut parts = Vec::new();
    for _ in 0..count {
        let Some((len, start)) = number(bytes, at, b'$', MAX_BYTES)? else { return Ok(None) };
        let end = start + len;
        if bytes.len() < end + 2 {
            return Ok(None);
        }
        parts.push(bytes[start..end].to_vec());
        at = end + 2; // the \r\n behind the part
    }
    Ok(Some((parts, at)))
}

/// `$6\r\n` at the position `at`: the number, and where the next line starts.
fn number(bytes: &[u8], at: usize, sign: u8, max: usize) -> Result<Option<(usize, usize)>, &'static str> {
    let Some((line, next)) = line(bytes, at)? else { return Ok(None) };
    let Some((first, digits)) = line.split_first() else { return Err("an empty line") };
    if *first != sign {
        return Err(if sign == b'$' { "expected '$'" } else { "expected '*'" });
    }
    let number = std::str::from_utf8(digits).ok().and_then(|digits| digits.parse().ok());
    match number {
        Some(number) if number <= max => Ok(Some((number, next))),
        _ => Err("invalid length"),
    }
}

fn line(bytes: &[u8], at: usize) -> Result<Option<(&[u8], usize)>, &'static str> {
    let rest = &bytes[at..];
    match rest.iter().position(|byte| *byte == b'\n') {
        Some(end) => {
            let line = &rest[..end];
            Ok(Some((line.strip_suffix(b"\r").unwrap_or(line), at + end + 1)))
        }
        None if rest.len() > MAX_LINE => Err("too long line"),
        None => Ok(None),
    }
}

fn typed_by_hand(bytes: &[u8]) -> Result<Option<Command>, &'static str> {
    let Some((line, next)) = line(bytes, 0)? else { return Ok(None) };
    let words = line.split(|byte| *byte == b' ').filter(|word| !word.is_empty());
    Ok(Some((words.map(<[u8]>::to_vec).collect(), next)))
}

/// A command as bytes. v3 writes its log with this.
pub fn encode(parts: &[&[u8]]) -> Vec<u8> {
    let mut bytes = format!("*{}\r\n", parts.len()).into_bytes();
    for part in parts {
        bytes.extend(value(part));
    }
    bytes
}

pub fn text(text: &str) -> Vec<u8> {
    format!("+{text}\r\n").into_bytes()
}

pub fn integer(number: i64) -> Vec<u8> {
    format!(":{number}\r\n").into_bytes()
}

pub fn value(value: &[u8]) -> Vec<u8> {
    let mut bytes = format!("${}\r\n", value.len()).into_bytes();
    bytes.extend(value);
    bytes.extend(b"\r\n");
    bytes
}

/// There is no such key.
pub fn nothing() -> Vec<u8> {
    b"$-1\r\n".to_vec()
}

pub fn error(message: &str) -> Vec<u8> {
    format!("-ERR {message}\r\n").into_bytes()
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_command_is_read_when_its_last_byte_is_there() {
        let tricky: [&[u8]; 4] = [b"SET", b"user:1", b"a\r\nDEL b\r\n\xff\x00", b""];
        let bytes = encode(&tricky);
        for len in 0..bytes.len() {
            assert_eq!(parse(&bytes[..len]), Ok(None), "{len} of {} bytes", bytes.len());
        }
        let parts: Vec<Vec<u8>> = tricky.iter().map(|part| part.to_vec()).collect();
        assert_eq!(parse(&bytes), Ok(Some((parts.clone(), bytes.len()))));

        let more = [bytes.clone(), b"*1\r\n$4\r\nPI".to_vec()].concat();
        assert_eq!(parse(&more), Ok(Some((parts, bytes.len()))), "the next command has begun");
    }

    #[test]
    fn a_line_typed_by_hand_is_a_command() {
        let get = vec![b"GET".to_vec(), b"user:1".to_vec()];
        assert_eq!(parse(b"GET  user:1\r\n"), Ok(Some((get.clone(), 13))));
        assert_eq!(parse(b"GET user:1\n"), Ok(Some((get, 11))));
        assert_eq!(parse(b"GET user:1"), Ok(None));
        assert_eq!(parse(b"\r\n"), Ok(Some((vec![], 2))));
    }

    #[test]
    fn what_is_not_resp_is_an_error() {
        for bad in ["*x\r\n", "*-1\r\n", "*1\r\n:5\r\n", "*1\r\n\r\n", "*1\r\n$-1\r\n", "*1025\r\n", "*1\r\n$1048577\r\n"] {
            assert!(parse(bad.as_bytes()).is_err(), "{bad:?}");
        }
        assert!(parse(&[b'a'; 5000]).is_err(), "a line without an end");
    }
}
