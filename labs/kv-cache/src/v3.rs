//! # v3 — A log file, so that a restart does not empty the cache
//!
//! Every change goes to the end of a file, too, in the same words that a client
//! would use. A restart reads the file and runs the commands again. Redis calls
//! this an append-only file.
//!
//! Two things look fine and are wrong:
//!
//! - `EX 300` in the log. The restart would start the 300 seconds again, and an
//!   expired key would live. So the log has the time of day at which a key ends.
//! - Not to mention a key that had to go because the cache was full. The restart
//!   would bring it back, with a value that may be out of date by now.
//!
//! A change does not wait for the disk. The server calls `sync` once a second:
//! a killed program loses nothing, and a power cut at most the last second.
//!
//! The problem that is left: the log grows with every change, although the
//! cache does not. Redis writes a new, short log from time to time.

use std::fs::{File, OpenOptions};
use std::io::{self, Read, Write};
use std::path::Path;

use crate::command::run;
use crate::{resp, v2, Entry, Millis, Store};

pub struct Cache {
    cache: v2::Cache,
    log: File,
    unsynced: bool,
    failed: bool,
}

impl Cache {
    /// Opens the log and runs all its commands.
    pub fn open(path: &Path, max_keys: usize, now: Millis) -> io::Result<Self> {
        let mut log = OpenOptions::new().read(true).append(true).create(true).open(path)?;
        let mut bytes = Vec::new();
        log.read_to_end(&mut bytes)?;

        // Without a limit: the log says which keys had to go.
        let mut cache = v2::Cache::new(usize::MAX);
        let mut done = 0;
        loop {
            match resp::parse(&bytes[done..]) {
                Ok(Some((command, len))) => {
                    run(&command, &mut cache, now);
                    done += len;
                }
                Ok(None) => break,
                Err(message) => {
                    let what = format!("{} is damaged at byte {done}: {message}", path.display());
                    return Err(io::Error::new(io::ErrorKind::InvalidData, what));
                }
            }
        }
        // The program can die while it writes. Half a command at the end goes, or
        // the next one would be read as a part of it.
        log.set_len(done as u64)?;

        let mut this = Self { cache, log, unsynced: false, failed: false };
        for key in this.cache.limit(max_keys, now) {
            this.write(&[b"DEL", &key])?;
        }
        Ok(this)
    }

    fn write(&mut self, command: &[&[u8]]) -> io::Result<()> {
        // After an error nobody knows how much of the command is in the file.
        self.failed = true;
        self.log.write_all(&resp::encode(command))?;
        self.failed = false;
        self.unsynced = true;
        Ok(())
    }

    /// Without a log that works, the cache takes no changes. Reading goes on.
    fn check(&self) -> io::Result<()> {
        match self.failed {
            false => Ok(()),
            true => Err(io::Error::other("an earlier write failed, start the server again")),
        }
    }
}

impl Store for Cache {
    fn set(&mut self, key: &[u8], value: &[u8], expires_at: Option<Millis>, now: Millis) -> io::Result<()> {
        self.check()?;
        if let Some(evicted) = self.cache.set(key, value, expires_at, now) {
            self.write(&[b"DEL", &evicted])?;
        }
        match expires_at {
            None => self.write(&[b"SET", key, value]),
            Some(end) => {
                let end = end.to_string();
                self.write(&[b"SET", key, value, b"PXAT", end.as_bytes()])
            }
        }
    }

    fn get(&mut self, key: &[u8], now: Millis) -> Option<Vec<u8>> {
        self.cache.get(key, now)
    }

    fn del(&mut self, key: &[u8], now: Millis) -> io::Result<bool> {
        self.check()?;
        let there = self.cache.del(key, now)?;
        if there {
            self.write(&[b"DEL", key])?;
        }
        Ok(there)
    }

    fn expire(&mut self, key: &[u8], expires_at: Millis, now: Millis) -> io::Result<bool> {
        self.check()?;
        let there = self.cache.expire(key, expires_at, now)?;
        if there {
            self.write(&[b"PEXPIREAT", key, expires_at.to_string().as_bytes()])?;
        }
        Ok(there)
    }

    fn peek(&self, key: &[u8], now: Millis) -> Option<&Entry> {
        self.cache.peek(key, now)
    }

    fn len(&self) -> usize {
        self.cache.len()
    }

    /// Waits until the log is on the disk.
    fn sync(&mut self) -> io::Result<()> {
        if self.unsynced {
            self.unsynced = false;
            self.log.sync_data().inspect_err(|_| self.failed = true)?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;
    use tempfile::tempdir;

    /// Runs lines typed by hand, and gives back the last answer.
    fn type_in(cache: &mut Cache, now: Millis, lines: &str) -> String {
        let mut answer = Vec::new();
        for line in lines.split(", ") {
            let (parts, _) = resp::parse(format!("{line}\n").as_bytes()).unwrap().unwrap();
            answer = run(&parts, cache, now);
        }
        String::from_utf8_lossy(&answer).trim_end().replace("\r\n", " ")
    }

    #[test]
    fn a_restart_brings_everything_back() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("log");
        let mut cache = Cache::open(&path, 10, 0).unwrap();
        type_in(&mut cache, 0, "SET a 1, SET b 2, SET c 3, DEL b, SET a 4, PEXPIRE c 5000");
        cache.set(b"bytes", b"\r\n\xff\x00*1", None, 0).unwrap();
        drop(cache);

        let mut cache = Cache::open(&path, 10, 1_000).unwrap();
        assert_eq!(type_in(&mut cache, 1_000, "GET a"), "$1 4");
        assert_eq!(type_in(&mut cache, 1_000, "GET b"), "$-1");
        assert_eq!(type_in(&mut cache, 1_000, "PTTL c"), ":4000");
        assert_eq!(cache.get(b"bytes", 1_000), Some(b"\r\n\xff\x00*1".to_vec()));
    }

    #[test]
    fn a_key_that_is_over_does_not_come_back() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("log");
        let mut cache = Cache::open(&path, 10, 0).unwrap();
        type_in(&mut cache, 0, "SET a old, SET a new EX 3, SET b 1, EXPIRE b 3");
        drop(cache); // and the server is off for 4 seconds
        let mut cache = Cache::open(&path, 10, 4_000).unwrap();
        assert_eq!(type_in(&mut cache, 4_000, "GET a"), "$-1");
        assert_eq!(type_in(&mut cache, 4_000, "GET b"), "$-1");
    }

    #[test]
    fn a_key_that_had_to_go_does_not_come_back() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("log");
        let mut cache = Cache::open(&path, 2, 0).unwrap();
        // The price has to go, because a and b need the room. Then it changes in
        // the database, and the shop deletes it from the cache, to be sure.
        type_in(&mut cache, 0, "SET price 10, SET a 1, SET b 2");
        assert_eq!(type_in(&mut cache, 0, "DEL price"), ":0");
        type_in(&mut cache, 0, "DEL a");
        drop(cache);
        let mut cache = Cache::open(&path, 2, 0).unwrap();
        assert_eq!(type_in(&mut cache, 0, "GET price"), "$-1");
        assert_eq!(type_in(&mut cache, 0, "GET b"), "$1 2");
        assert_eq!(cache.len(), 1);
    }

    #[test]
    fn it_does_not_come_back_with_a_higher_limit_either() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("log");
        let mut cache = Cache::open(&path, 3, 0).unwrap();
        type_in(&mut cache, 0, "SET price 10, SET a 1, SET b 2");
        drop(cache);
        // Somebody tries a lower limit, and the price has to go. Then it changes.
        let mut cache = Cache::open(&path, 2, 0).unwrap();
        assert_eq!(type_in(&mut cache, 0, "DEL price"), ":0");
        drop(cache);
        let mut cache = Cache::open(&path, 3, 0).unwrap();
        assert_eq!(type_in(&mut cache, 0, "GET price"), "$-1");
        assert_eq!(cache.len(), 2);
    }

    #[test]
    fn the_limit_holds_after_a_restart_too() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("log");
        let mut cache = Cache::open(&path, 10, 0).unwrap();
        for i in 0..10 {
            type_in(&mut cache, 0, &format!("SET k{i} v"));
        }
        drop(cache);
        let mut cache = Cache::open(&path, 3, 0).unwrap();
        assert_eq!(cache.len(), 3);
        assert_eq!(type_in(&mut cache, 0, "EXISTS k7 k8 k9"), ":3");
    }

    #[test]
    fn half_a_command_at_the_end_is_cut_off() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("log");
        let mut cache = Cache::open(&path, 10, 0).unwrap();
        type_in(&mut cache, 0, "SET a 1");
        let whole = fs::read(&path).unwrap().len();
        type_in(&mut cache, 0, "SET b 2");
        let bytes = fs::read(&path).unwrap();
        for len in whole..bytes.len() {
            fs::write(&path, &bytes[..len]).unwrap();
            let mut cache = Cache::open(&path, 10, 0).unwrap();
            assert_eq!(type_in(&mut cache, 0, "GET b"), "$-1");
            type_in(&mut cache, 0, "SET c 3");
            drop(cache);
            let mut cache = Cache::open(&path, 10, 0).unwrap();
            assert_eq!(type_in(&mut cache, 0, "GET a"), "$1 1", "cut at {len}");
            assert_eq!(type_in(&mut cache, 0, "GET c"), "$1 3", "cut at {len}");
        }
    }

    #[test]
    fn a_damaged_log_is_an_error_and_not_an_empty_cache() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("log");
        let mut cache = Cache::open(&path, 10, 0).unwrap();
        type_in(&mut cache, 0, "SET a 1, SET b 2");
        let mut bytes = fs::read(&path).unwrap();
        bytes[4] = b'?'; // the $ of the first part
        fs::write(&path, &bytes).unwrap();
        let error = Cache::open(&path, 10, 0).err().unwrap();
        assert!(error.to_string().contains("damaged at byte 0"), "{error}");
    }

    #[test]
    fn after_a_failed_write_the_cache_can_only_be_read() {
        let dir = tempdir().unwrap();
        let path = dir.path().join("log");
        let mut cache = Cache::open(&path, 10, 0).unwrap();
        type_in(&mut cache, 0, "SET a 1");
        let read_only = File::open(&path).unwrap();
        let good = std::mem::replace(&mut cache.log, read_only);
        assert!(type_in(&mut cache, 0, "SET b 2").starts_with("-ERR the log can not be written"));
        cache.log = good;
        assert!(type_in(&mut cache, 0, "SET c 3").starts_with("-ERR the log can not be written"));
        assert_eq!(type_in(&mut cache, 0, "GET c"), "$-1");
        assert_eq!(type_in(&mut cache, 0, "GET a"), "$1 1");
    }
}
