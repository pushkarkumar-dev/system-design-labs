//! The server, from the outside: 40 clients write at the same time, the server
//! is killed, and after a restart every record that got an answer is there.

use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::Path;
use std::process::{Child, Command};
use std::thread;
use std::time::Duration;

use wal::LogRecord;

struct Server {
    child: Child,
    port: u16,
}

impl Server {
    fn start(log: &Path) -> Self {
        let port = TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port();
        let child = Command::new(env!("CARGO_BIN_EXE_wal-server"))
            .arg("--path")
            .arg(log)
            .args(["--port", &port.to_string(), "--wait-ms", "5"])
            .spawn()
            .unwrap();
        let server = Self { child, port };
        let up = (0..200).any(|_| {
            thread::sleep(Duration::from_millis(25));
            TcpStream::connect(("127.0.0.1", port)).is_ok()
        });
        assert!(up, "the server did not start");
        server
    }

    /// Kills the server without a warning. It gets no chance to write anything.
    fn kill(self) {
        drop(self);
    }
}

impl Drop for Server {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

fn request(port: u16, method: &str, path: &str, body: &str) -> (u16, String) {
    let mut stream = TcpStream::connect(("127.0.0.1", port)).unwrap();
    write!(
        stream,
        "{method} {path} HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\nContent-Length: {}\r\n\r\n{body}",
        body.len()
    )
    .unwrap();
    let mut answer = String::new();
    stream.read_to_string(&mut answer).unwrap();
    let status = answer.split(' ').nth(1).unwrap().parse().unwrap();
    let (_, body) = answer.split_once("\r\n\r\n").unwrap();
    (status, body.to_string())
}

#[test]
fn every_answered_write_is_there_after_the_server_was_killed() {
    let dir = tempfile::tempdir().unwrap();
    let log = dir.path().join("log");

    let server = Server::start(&log);
    let port = server.port;
    let clients: Vec<_> = (0..40)
        .map(|i| {
            thread::spawn(move || {
                let data = format!("client {i}");
                let (status, body) = request(port, "POST", "/append", &data);
                assert_eq!(status, 200);
                let answer: serde_json::Value = serde_json::from_str(&body).unwrap();
                (answer["offset"].as_u64().unwrap(), data)
            })
        })
        .collect();
    let mut answered: Vec<_> = clients.into_iter().map(|c| c.join().unwrap()).collect();
    answered.sort();
    server.kill();

    let server = Server::start(&log);
    let (status, body) = request(server.port, "GET", "/replay?from=0", "");
    assert_eq!(status, 200);
    let records: Vec<LogRecord> = serde_json::from_str(&body).unwrap();
    let kept: Vec<_> =
        records.iter().map(|r| (r.offset, String::from_utf8(r.decode_data()).unwrap())).collect();
    assert_eq!(kept, answered);

    let (_, health) = request(server.port, "GET", "/health", "");
    assert_eq!(health, r#"{"status":"ok","next_offset":40}"#);
    server.kill();
}
