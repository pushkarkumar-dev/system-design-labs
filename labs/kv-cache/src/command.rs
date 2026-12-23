//! What the commands do. A command comes in as a list of parts, and the answer
//! goes out in the words of `resp`.

use std::io;

use crate::{resp, Millis, Store};

type Answer = Result<Vec<u8>, String>;

/// Runs one command. An empty line gets no answer, as in Redis.
pub fn run(parts: &[Vec<u8>], store: &mut dyn Store, now: Millis) -> Vec<u8> {
    let Some((name, args)) = parts.split_first() else { return Vec::new() };
    let name = String::from_utf8_lossy(name).to_uppercase();
    let args: Vec<&[u8]> = args.iter().map(Vec::as_slice).collect();
    answer(&name, &args, store, now).unwrap_or_else(|message| resp::error(&message))
}

fn answer(name: &str, args: &[&[u8]], store: &mut dyn Store, now: Millis) -> Answer {
    match (name, args) {
        ("PING", []) => Ok(resp::text("PONG")),
        ("PING", [message]) => Ok(resp::value(message)),

        ("GET", [key]) => Ok(match store.get(key, now) {
            Some(value) => resp::value(&value),
            None => resp::nothing(),
        }),

        ("SET", [key, value]) => set(store, key, value, None, now),
        ("SET", [key, value, unit, time]) => set(store, key, value, Some((unit, time)), now),
        ("SETEX", [key, time, value]) => set(store, key, value, Some((b"EX", time)), now),
        ("PSETEX", [key, time, value]) => set(store, key, value, Some((b"PX", time)), now),
        // Other options, like NX. Without this, the client would think that they work.
        ("SET", [_, _, _, ..]) => Err("syntax error".into()),

        ("DEL", [_, ..]) => {
            let mut deleted = 0;
            for key in args {
                deleted += i64::from(store.del(key, now).map_err(no_log)?);
            }
            Ok(resp::integer(deleted))
        }
        ("EXISTS", [_, ..]) => {
            let there = args.iter().filter(|key| store.peek(key, now).is_some());
            Ok(resp::integer(there.count() as i64))
        }

        ("EXPIRE", [key, time]) => expire(store, key, b"EX", time, now),
        ("PEXPIRE", [key, time]) => expire(store, key, b"PX", time, now),
        ("PEXPIREAT", [key, time]) => expire(store, key, b"PXAT", time, now),
        ("PTTL", [key]) => Ok(resp::integer(time_left(store, key, now))),
        ("TTL", [key]) => {
            let ms = time_left(store, key, now);
            Ok(resp::integer(if ms < 0 { ms } else { (ms + 500) / 1000 }))
        }

        ("DBSIZE", []) => Ok(resp::integer(store.len() as i64)),

        (
            "PING" | "GET" | "SET" | "SETEX" | "PSETEX" | "DEL" | "EXISTS" | "EXPIRE" | "PEXPIRE"
            | "PEXPIREAT" | "PTTL" | "TTL" | "DBSIZE",
            _,
        ) => Err(format!("wrong number of arguments for '{}' command", name.to_lowercase())),
        _ => Err(format!("unknown command '{name}'")),
    }
}

fn set(store: &mut dyn Store, key: &[u8], value: &[u8], time: Option<(&[u8], &[u8])>, now: Millis) -> Answer {
    let mut expires_at = None;
    if let Some((unit, time)) = time {
        let time = integer(time)?;
        if time <= 0 {
            return Err("invalid expire time in 'set' command".into());
        }
        expires_at = Some(end(unit, time, now)?);
    }
    store.set(key, value, expires_at, now).map_err(no_log)?;
    Ok(resp::text("OK"))
}

fn expire(store: &mut dyn Store, key: &[u8], unit: &[u8], time: &[u8], now: Millis) -> Answer {
    // A time in the past is fine here: the key is over at once.
    let end = end(unit, integer(time)?, now)?;
    let there = store.expire(key, end, now).map_err(no_log)?;
    Ok(resp::integer(there.into()))
}

/// When a key is over. `EX 60` and `PX 60000` count from now, `PXAT` is a time of day.
fn end(unit: &[u8], time: i64, now: Millis) -> Result<Millis, String> {
    let (start, ms) = match unit.to_ascii_uppercase().as_slice() {
        b"EX" => (now, time.checked_mul(1000)),
        b"PX" => (now, Some(time)),
        b"PXAT" => (0, Some(time)),
        _ => return Err("syntax error".into()),
    };
    ms.and_then(|ms| start.checked_add_signed(ms)).ok_or_else(|| "invalid expire time".into())
}

/// Milliseconds, or -1 for a key without an end, or -2 for no such key.
fn time_left(store: &dyn Store, key: &[u8], now: Millis) -> i64 {
    match store.peek(key, now) {
        None => -2,
        Some(entry) => entry.expires_at.map_or(-1, |end| (end - now) as i64),
    }
}

fn integer(text: &[u8]) -> Result<i64, String> {
    let number = std::str::from_utf8(text).ok().and_then(|text| text.parse().ok());
    number.ok_or_else(|| "value is not an integer or out of range".into())
}

fn no_log(e: io::Error) -> String {
    format!("the log can not be written: {e}")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::v0::Cache;

    /// Runs lines typed by hand, at the time in front of them.
    fn check(steps: &[(Millis, &str, &str)]) {
        let mut cache = Cache::default();
        for (now, line, expected) in steps {
            let (parts, _) = resp::parse(format!("{line}\r\n").as_bytes()).unwrap().unwrap();
            let answer = String::from_utf8(run(&parts, &mut cache, *now)).unwrap();
            assert_eq!(answer.trim_end().replace("\r\n", " "), *expected, "{line} at {now}");
        }
    }

    #[test]
    fn values_come_and_go() {
        check(&[
            (0, "PING", "+PONG"),
            (0, "ping hello", "$5 hello"),
            (0, "GET a", "$-1"),
            (0, "SET a 1", "+OK"),
            (0, "set b 2", "+OK"),
            (0, "GET a", "$1 1"),
            (0, "EXISTS a b c a", ":3"),
            (0, "DBSIZE", ":2"),
            (0, "DEL a b c", ":2"),
            (0, "GET a", "$-1"),
        ]);
    }

    #[test]
    fn every_way_to_give_a_key_a_time() {
        check(&[
            (5_000, "SET a 1 EX 60", "+OK"),
            (5_000, "TTL a", ":60"),
            (6_600, "TTL a", ":58"),
            (6_600, "PTTL a", ":58400"),
            (64_999, "GET a", "$1 1"),
            (65_000, "GET a", "$-1"),
            (0, "SET a 1 px 1500", "+OK"),
            (0, "PTTL a", ":1500"),
            (0, "SET a 1 PXAT 700", "+OK"),
            (0, "PTTL a", ":700"),
            (0, "SETEX a 2 1", "+OK"),
            (0, "PTTL a", ":2000"),
            (0, "PSETEX a 3 1", "+OK"),
            (0, "PTTL a", ":3"),
            (0, "SET a 1", "+OK"),
            (0, "TTL a", ":-1"),
            (0, "EXPIRE a 10", ":1"),
            (0, "PEXPIRE a 11", ":1"),
            (0, "PEXPIREAT a 12", ":1"),
            (0, "PTTL a", ":12"),
            (12, "EXPIRE a 10", ":0"),
            (12, "TTL a", ":-2"),
            (12, "SET a 1", "+OK"),
            (12, "PEXPIRE a -1", ":1"),
            (12, "GET a", "$-1"),
        ]);
    }

    #[test]
    fn what_the_server_does_not_know_is_an_error_and_changes_nothing() {
        check(&[
            (0, "SET a 1", "+OK"),
            (0, "SET a 2 NX", "-ERR syntax error"),
            (0, "SET a 2 KEEPTTL", "-ERR syntax error"),
            (0, "SET a 2 EX 60 NX", "-ERR syntax error"),
            (0, "SET a 2 MINUTES 1", "-ERR syntax error"),
            (0, "SET a 2 EX soon", "-ERR value is not an integer or out of range"),
            (0, "SET a 2 EX 0", "-ERR invalid expire time in 'set' command"),
            (0, "SETEX a -5 2", "-ERR invalid expire time in 'set' command"),
            (0, "SET a 2 EX 9223372036854775807", "-ERR invalid expire time"),
            (0, "SET a", "-ERR wrong number of arguments for 'set' command"),
            (0, "DEL", "-ERR wrong number of arguments for 'del' command"),
            (0, "LPUSH a 2", "-ERR unknown command 'LPUSH'"),
            (0, "GET a", "$1 1"),
            (0, "TTL a", ":-1"),
        ]);
    }
}
