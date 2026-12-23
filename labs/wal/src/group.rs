//! # Group commit for many writers
//!
//! One thread owns the log. It collects the writes that arrive within `wait`,
//! puts all of them into the log, commits **once**, and only then answers.
//! So every writer that hears Ok has its record on the disk, and forty writers
//! paid for one fsync.
//!
//! While that fsync runs, new writes pile up in the channel: they are the next
//! group. That is why a group grows by itself when more writers arrive, even
//! with `wait` at zero.

use std::io;
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::{mpsc, Arc};
use std::thread;
use std::time::{Duration, Instant};

/// What the thread needs from a log. v2 and v3 both have it.
pub trait Log: Send + 'static {
    fn append(&mut self, data: &[u8]) -> io::Result<u64>;
    fn commit(&mut self) -> io::Result<u64>;
    fn next_offset(&self) -> u64;
}

struct Job {
    data: Vec<u8>,
    answer: mpsc::Sender<io::Result<u64>>,
}

/// A handle for the writers. Clone it, one for each thread.
#[derive(Clone)]
pub struct Group {
    jobs: mpsc::Sender<Job>,
    saved: Arc<AtomicU64>,
    failed: Arc<AtomicBool>,
}

impl Group {
    pub fn start(mut log: impl Log, wait: Duration) -> Self {
        let (jobs, inbox) = mpsc::channel::<Job>();
        let saved = Arc::new(AtomicU64::new(log.next_offset()));
        let failed = Arc::new(AtomicBool::new(false));
        let handle = Self { jobs, saved: saved.clone(), failed: failed.clone() };
        thread::spawn(move || {
            while let Ok(first) = inbox.recv() {
                let mut group = vec![first];
                let until = Instant::now() + wait;
                while let Ok(job) = inbox.recv_timeout(until.saturating_duration_since(Instant::now())) {
                    group.push(job);
                }
                if write_together(&mut log, group, &saved).is_err() {
                    failed.store(true, Ordering::Release);
                }
            }
        });
        handle
    }

    /// Returns when the fsync that covers this record is done.
    pub fn write(&self, data: &[u8]) -> io::Result<u64> {
        let (answer, done) = mpsc::channel();
        self.jobs.send(Job { data: data.to_vec(), answer }).map_err(|_| stopped())?;
        done.recv().map_err(|_| stopped())?
    }

    /// Every record before this offset is on the disk.
    pub fn saved(&self) -> u64 {
        self.saved.load(Ordering::Acquire)
    }

    /// A write or an fsync failed: the log takes nothing more until a restart.
    pub fn has_failed(&self) -> bool {
        self.failed.load(Ordering::Acquire)
    }
}

fn write_together(log: &mut impl Log, group: Vec<Job>, saved: &AtomicU64) -> io::Result<()> {
    let offsets: Vec<_> = group.iter().map(|job| log.append(&job.data)).collect();
    let synced = log.commit();
    if synced.is_ok() {
        saved.store(log.next_offset(), Ordering::Release);
    }
    for (job, offset) in group.into_iter().zip(offsets) {
        let answer = match &synced {
            Ok(_) => offset,
            Err(e) => Err(io::Error::new(e.kind(), e.to_string())),
        };
        let _ = job.answer.send(answer); // the writer may have gone away
    }
    synced.map(|_| ())
}

fn stopped() -> io::Error {
    io::Error::other("the log thread has stopped")
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::v1;
    use std::sync::Mutex;
    use tempfile::NamedTempFile;

    /// Counts the commits, and can fail them.
    struct Counting {
        log: crate::v2::Wal,
        commits: Arc<Mutex<Vec<u64>>>,
        broken: bool,
    }
    impl Log for Counting {
        fn append(&mut self, data: &[u8]) -> io::Result<u64> {
            self.log.append(data)
        }
        fn commit(&mut self) -> io::Result<u64> {
            if self.broken {
                return Err(io::Error::other("no space left"));
            }
            let n = self.log.commit()?;
            self.commits.lock().unwrap().push(n);
            Ok(n)
        }
        fn next_offset(&self) -> u64 {
            self.log.next_offset()
        }
    }

    fn write_from_threads(group: &Group, writers: usize) -> Vec<io::Result<u64>> {
        let threads: Vec<_> = (0..writers)
            .map(|i| {
                let group = group.clone();
                thread::spawn(move || group.write(format!("writer {i}").as_bytes()))
            })
            .collect();
        threads.into_iter().map(|t| t.join().unwrap()).collect()
    }

    #[test]
    fn forty_writers_share_fsyncs_and_every_ok_is_on_the_disk() {
        let f = NamedTempFile::new().unwrap();
        let commits = Arc::new(Mutex::new(Vec::new()));
        let (log, _) = crate::v2::Wal::open(f.path()).unwrap();
        let group = Group::start(Counting { log, commits: commits.clone(), broken: false }, Duration::from_millis(50));

        let mut offsets: Vec<u64> = write_from_threads(&group, 40).into_iter().map(|r| r.unwrap()).collect();
        offsets.sort_unstable();
        assert_eq!(offsets, (0..40).collect::<Vec<u64>>(), "every writer has an offset of its own");

        // The group thread still runs and nothing was closed: what is in the file now is what a killed program leaves.
        assert_eq!(v1::read_from(f.path(), 0).unwrap().len(), 40);
        assert_eq!((group.saved(), group.has_failed()), (40, false));
        let commits = commits.lock().unwrap();
        assert_eq!(commits.iter().sum::<u64>(), 40);
        assert!(commits.len() < 40, "{} commits for 40 writes: nobody shared", commits.len());
    }

    #[test]
    fn nobody_hears_ok_when_the_commit_fails() {
        let f = NamedTempFile::new().unwrap();
        let (log, _) = crate::v2::Wal::open(f.path()).unwrap();
        let group = Group::start(Counting { log, commits: Arc::default(), broken: true }, Duration::from_millis(5));
        assert!(write_from_threads(&group, 5).iter().all(|r| r.is_err()));
        assert_eq!((group.saved(), group.has_failed()), (0, true));
    }
}
