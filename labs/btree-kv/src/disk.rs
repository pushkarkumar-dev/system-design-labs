//! # The disk
//!
//! A write does not go to the disk. It goes to the memory of the operating
//! system, which writes it down later, in an order of its own. `sync` waits
//! until everything that was written to this file is really there.
//!
//! The trees work on a [`File`], or on a file of [`Sim`]: a computer in memory
//! for the crash tests. It notes every step, so a test can ask what is on the
//! disk when the power fails after step 3.

use std::collections::BTreeMap;
use std::fs::{File, OpenOptions};
use std::io::{self, Read, Seek, SeekFrom, Write};
use std::path::Path;
use std::sync::{Arc, Mutex};

pub trait Disk: Send {
    fn size(&self) -> io::Result<u64>;
    fn read_at(&self, at: u64, bytes: &mut [u8]) -> io::Result<()>;
    fn write_at(&mut self, at: u64, bytes: &[u8]) -> io::Result<()>;
    fn set_size(&mut self, size: u64) -> io::Result<()>;
    fn sync(&mut self) -> io::Result<()>;
}

// ── A real file ─────────────────────────────────────────────────────────────

pub fn open(path: &Path) -> io::Result<Box<dyn Disk>> {
    let file = OpenOptions::new().read(true).write(true).create(true).truncate(false).open(path)?;
    // The bytes of a new file can be on the disk while its name is not. Windows
    // cannot open a folder as a file, and does not need this step.
    let folder = path.parent().filter(|p| !p.as_os_str().is_empty()).unwrap_or(Path::new("."));
    if cfg!(unix) {
        File::open(folder)?.sync_all()?;
    }
    Ok(Box::new(file))
}

impl Disk for File {
    fn size(&self) -> io::Result<u64> {
        Ok(self.metadata()?.len())
    }
    fn read_at(&self, at: u64, bytes: &mut [u8]) -> io::Result<()> {
        let mut file = self;
        file.seek(SeekFrom::Start(at))?;
        file.read_exact(bytes)
    }
    fn write_at(&mut self, at: u64, bytes: &[u8]) -> io::Result<()> {
        self.seek(SeekFrom::Start(at))?;
        self.write_all(bytes)
    }
    fn set_size(&mut self, size: u64) -> io::Result<()> {
        self.set_len(size)
    }
    fn sync(&mut self) -> io::Result<()> {
        self.sync_all()
    }
}

// ── A computer in memory, whose power can fail ──────────────────────────────

/// What a program did to a file.
#[derive(Clone, Debug, PartialEq)]
pub enum Step {
    Write { file: &'static str, at: u64, bytes: Vec<u8> },
    SetSize { file: &'static str, size: u64 },
    Sync { file: &'static str },
}

impl Step {
    pub fn file(&self) -> &'static str {
        match self {
            Step::Write { file, .. } | Step::SetSize { file, .. } | Step::Sync { file } => file,
        }
    }
}

type Files = BTreeMap<&'static str, Vec<u8>>;

#[derive(Default)]
struct Inside {
    /// The files as the program sees them.
    now: Files,
    /// The disk before the first step.
    before: Files,
    steps: Vec<Step>,
    reads: usize,
}

/// Clones are handles to the same computer.
#[derive(Clone, Default)]
pub struct Sim(Arc<Mutex<Inside>>);

impl Sim {
    pub fn file(&self, name: &'static str) -> Box<dyn Disk> {
        Box::new(SimFile { sim: self.clone(), name })
    }

    /// Forgets the steps that no power cut can undo any more, and counts from here.
    pub fn settle(&self) {
        let all = self.steps().len();
        let safe = self.at_risk(all).first().copied().unwrap_or(all);
        let inside = &mut *self.0.lock().unwrap();
        for step in inside.steps.drain(..safe) {
            apply(&mut inside.before, &step, usize::MAX);
        }
        inside.reads = 0;
    }

    pub fn steps(&self) -> Vec<Step> {
        self.0.lock().unwrap().steps.clone()
    }

    pub fn reads(&self) -> usize {
        self.0.lock().unwrap().reads
    }

    /// The power fails after the first `done` steps. These of them are not safe,
    /// because no `sync` of their file came after them. Each can be on the disk or not.
    pub fn at_risk(&self, done: usize) -> Vec<usize> {
        let steps = self.steps();
        let is_sync = |i: usize| matches!(steps[i], Step::Sync { .. });
        let synced = |i: usize| (i + 1..done).any(|j| is_sync(j) && steps[j].file() == steps[i].file());
        (0..done).filter(|&i| !is_sync(i) && !synced(i)).collect()
    }

    /// The computer after a power cut. For each step at risk, `arrived` says how
    /// many of its bytes got to the disk.
    pub fn power_cut(&self, done: usize, arrived: impl Fn(usize) -> usize) -> Sim {
        let (steps, at_risk) = (self.steps(), self.at_risk(done));
        let mut files = self.0.lock().unwrap().before.clone();
        for (i, step) in steps[..done].iter().enumerate() {
            apply(&mut files, step, if at_risk.contains(&i) { arrived(i) } else { usize::MAX });
        }
        Sim(Arc::new(Mutex::new(Inside { now: files.clone(), before: files, ..Inside::default() })))
    }

    /// The program is killed after the first `done` steps, and the computer goes
    /// on. The next program sees all of them. What was at risk is still at risk.
    pub fn kill(&self, done: usize) -> Sim {
        let now = self.power_cut(done, |_| usize::MAX).0.lock().unwrap().now.clone();
        let before = self.0.lock().unwrap().before.clone();
        Sim(Arc::new(Mutex::new(Inside { now, before, steps: self.steps()[..done].to_vec(), reads: 0 })))
    }

    fn step(&self, step: Step) -> io::Result<()> {
        let mut inside = self.0.lock().unwrap();
        apply(&mut inside.now, &step, usize::MAX);
        inside.steps.push(step);
        Ok(())
    }
}

fn apply(files: &mut Files, step: &Step, arrived: usize) {
    match step {
        Step::Write { file, at, bytes } => {
            let (content, at) = (files.entry(file).or_default(), *at as usize);
            let bytes = &bytes[..arrived.min(bytes.len())];
            if !bytes.is_empty() {
                content.resize(content.len().max(at + bytes.len()), 0);
                content[at..at + bytes.len()].copy_from_slice(bytes);
            }
        }
        Step::SetSize { file, size } if arrived > 0 => files.entry(file).or_default().resize(*size as usize, 0),
        _ => {}
    }
}

struct SimFile {
    sim: Sim,
    name: &'static str,
}

impl Disk for SimFile {
    fn size(&self) -> io::Result<u64> {
        Ok(self.sim.0.lock().unwrap().now.get(self.name).map_or(0, |bytes| bytes.len() as u64))
    }
    fn read_at(&self, at: u64, bytes: &mut [u8]) -> io::Result<()> {
        let mut inside = self.sim.0.lock().unwrap();
        inside.reads += 1;
        let content = inside.now.get(self.name).map_or(&[][..], |b| &b[..]);
        let part = content.get(at as usize..at as usize + bytes.len());
        bytes.copy_from_slice(part.ok_or(io::ErrorKind::UnexpectedEof)?);
        Ok(())
    }
    fn write_at(&mut self, at: u64, bytes: &[u8]) -> io::Result<()> {
        self.sim.step(Step::Write { file: self.name, at, bytes: bytes.to_vec() })
    }
    fn set_size(&mut self, size: u64) -> io::Result<()> {
        self.sim.step(Step::SetSize { file: self.name, size })
    }
    fn sync(&mut self) -> io::Result<()> {
        self.sim.step(Step::Sync { file: self.name })
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn content(disk: &dyn Disk) -> Vec<u8> {
        let mut bytes = vec![0; disk.size().unwrap() as usize];
        disk.read_at(0, &mut bytes).unwrap();
        bytes
    }

    /// The simulated file does what a real one does.
    #[test]
    fn both_disks_behave_the_same() {
        let dir = tempfile::tempdir().unwrap();
        for mut disk in [open(&dir.path().join("file")).unwrap(), Sim::default().file("file")] {
            assert_eq!(disk.size().unwrap(), 0);
            disk.write_at(4, b"four").unwrap();
            disk.write_at(0, b"zero").unwrap();
            disk.write_at(6, b"UR and more").unwrap();
            assert_eq!(content(&*disk), b"zerofoUR and more");
            disk.set_size(6).unwrap();
            disk.sync().unwrap();
            assert_eq!(content(&*disk), b"zerofo");
            disk.write_at(8, b"!").unwrap();
            assert_eq!(content(&*disk), b"zerofo\0\0!");
            assert!(disk.read_at(8, &mut [0; 2]).is_err(), "there is only one byte left");
        }
    }

    #[test]
    fn a_power_cut_takes_only_what_was_not_synced() {
        let sim = Sim::default();
        let (mut a, mut b) = (sim.file("a"), sim.file("b"));
        a.write_at(0, b"one").unwrap(); // step 0
        a.sync().unwrap();
        a.write_at(3, b"two").unwrap(); // step 2
        b.write_at(0, b"bbb").unwrap(); // step 3
        b.sync().unwrap();

        assert_eq!(sim.at_risk(1), [0]);
        assert_eq!(sim.at_risk(5), [2], "a sync only helps its own file");
        let show = |sim: Sim| (content(&*sim.file("a")), content(&*sim.file("b")));
        assert_eq!(show(sim.power_cut(5, |_| 0)), (b"one".to_vec(), b"bbb".to_vec()));
        assert_eq!(show(sim.power_cut(5, |_| 2)), (b"onetw".to_vec(), b"bbb".to_vec()));
        assert_eq!(show(sim.kill(4)), (b"onetwo".to_vec(), b"bbb".to_vec()));
        assert_eq!(sim.kill(4).at_risk(4), [2, 3], "a new program does not make it safe");

        sim.settle();
        assert_eq!(sim.steps().len(), 3, "the first two steps are safe, and step 2 is not");
        assert_eq!(show(sim.power_cut(3, |_| 0)), (b"one".to_vec(), b"bbb".to_vec()));
    }
}
