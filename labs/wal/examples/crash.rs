//! Kill the program for real, in the middle of its work, and count.
//!
//! A second copy of this program writes records and says "ok" after each one
//! that the log has promised. After a moment it is killed, without a warning
//! and without a chance to clean up. Then the log is opened again.
//!
//! Run with: cargo run --release --example crash

use std::io::{self, BufRead, BufReader, Write};
use std::path::Path;
use std::process::{Command, Stdio};
use std::time::{Duration, Instant};

use wal::{v1, v2};

/// The program that gets killed. It never stops by itself.
fn write_forever(kind: &str, path: &Path) -> io::Result<()> {
    let mut out = io::stdout();
    let mut say_ok = |offset: u64| writeln!(out, "{offset}").and_then(|_| out.flush());
    match kind {
        "v1" => {
            let (mut log, _) = v1::Wal::open(path)?;
            loop {
                say_ok(log.append(b"paid 40")?)?;
            }
        }
        "v2" => {
            let (mut log, _) = v2::Wal::open(path)?;
            loop {
                let group: Vec<u64> = (0..40).map(|_| log.append(b"paid 40")).collect::<Result<_, _>>()?;
                log.commit()?;
                group.into_iter().try_for_each(&mut say_ok)?;
            }
        }
        _ => {
            let (mut log, _) = v2::Wal::open(path)?;
            let mut last = Instant::now();
            loop {
                say_ok(log.append(b"paid 40")?)?; // the promise comes before the commit
                std::thread::sleep(Duration::from_micros(200));
                if last.elapsed() > Duration::from_secs(1) {
                    log.commit()?;
                    last = Instant::now();
                }
            }
        }
    }
}

fn main() -> io::Result<()> {
    let args: Vec<String> = std::env::args().collect();
    if args.len() == 4 && args[1] == "write" {
        return write_forever(&args[2], Path::new(&args[3]));
    }

    let dir = std::env::temp_dir().join(format!("wal-crash-{}", std::process::id()));
    std::fs::create_dir_all(&dir)?;
    println!("{:<36}{:>8}{:>10}{:>18}", "", "OKs", "records", "broken promises");
    for (kind, name) in [
        ("v1", "v1, one fsync for each"),
        ("v2", "v2, one fsync for 40"),
        ("early", "v2, OK at once, commit on a timer"),
    ] {
        let path = dir.join(kind);
        let mut program = Command::new(std::env::current_exe()?)
            .args(["write", kind])
            .arg(&path)
            .stdout(Stdio::piped())
            .spawn()?;
        // Read the OKs beside the writing, so that a full pipe never stops the program.
        let said = BufReader::new(program.stdout.take().unwrap());
        let listener = std::thread::spawn(move || said.lines().map_while(Result::ok).count());
        std::thread::sleep(Duration::from_millis(600));
        program.kill()?;
        program.wait()?;

        let promised = listener.join().unwrap();
        let kept = v1::Wal::open(&path)?.1.len();
        println!("{name:<36}{promised:>8}{kept:>10}{:>18}", promised.saturating_sub(kept));
    }
    std::fs::remove_dir_all(&dir)
}
