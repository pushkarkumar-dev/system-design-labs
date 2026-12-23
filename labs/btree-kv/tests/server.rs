//! The server, from the outside: 20 clients write at the same time, the server is
//! killed, and after a restart every record that got an answer is there.

use std::io::{Read, Write};
use std::net::{TcpListener, TcpStream};
use std::path::Path;
use std::process::{Child, Command};
use std::thread;
use std::time::Duration;

struct Server {
    child: Child,
    port: u16,
}

impl Server {
    fn start(tree: &Path) -> Self {
        let port = TcpListener::bind("127.0.0.1:0").unwrap().local_addr().unwrap().port();
        let child = Command::new(env!("CARGO_BIN_EXE_btree-server"))
            .arg("--path")
            .arg(tree)
            .args(["--port", &port.to_string()])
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

    fn ask(&self, method: &str, path: &str) -> (u16, String) {
        request(self.port, method, path, "")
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
        "{method} {path} HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\
         Content-Type: application/json\r\nContent-Length: {}\r\n\r\n{body}",
        body.len()
    )
    .unwrap();
    let mut answer = String::new();
    stream.read_to_string(&mut answer).unwrap();
    let status = answer.split(' ').nth(1).unwrap().parse().unwrap();
    let (_, body) = answer.split_once("\r\n\r\n").unwrap();
    (status, body.to_string())
}

fn put(port: u16, key: &str, value: &str) -> (u16, String) {
    let body = serde_json::json!({ "key": key, "value": value }).to_string();
    request(port, "POST", "/put", &body)
}

#[test]
fn every_answered_write_is_there_after_the_server_was_killed() {
    let dir = tempfile::tempdir().unwrap();
    let tree = dir.path().join("tree.db");

    let server = Server::start(&tree);
    let port = server.port;
    let clients: Vec<_> = (0..20)
        .map(|i| {
            thread::spawn(move || {
                // Long values, so that the 4 KB pages split.
                for n in 0..5 {
                    let value = format!("{i}-{n} ").repeat(100);
                    assert_eq!(put(port, &format!("user:{i:02}:{n}"), &value), (200, String::new()));
                }
            })
        })
        .collect();
    clients.into_iter().for_each(|client| client.join().unwrap());
    assert_eq!(server.ask("DELETE", "/delete?key=user:07:3").0, 200);
    server.kill();

    let server = Server::start(&tree);
    let (status, body) = server.ask("GET", "/range?start=user:&end=user:z");
    assert_eq!(status, 200);
    let records: Vec<serde_json::Value> = serde_json::from_str(&body).unwrap();
    let found: Vec<&str> = records.iter().map(|r| r["key"].as_str().unwrap()).collect();
    let mut expected: Vec<String> = (0..100).map(|i| format!("user:{:02}:{}", i / 5, i % 5)).collect();
    expected.retain(|key| key != "user:07:3");
    assert_eq!(found, expected);
    assert_eq!(records[0]["value"], "0-0 ".repeat(100));

    assert_eq!(server.ask("GET", "/get?key=user:07:3").0, 404);
    assert_eq!(server.ask("GET", "/health"), (200, r#"{"status":"ok","engine":"v3"}"#.to_string()));
}

#[test]
fn the_answers_of_every_route() {
    let dir = tempfile::tempdir().unwrap();
    let server = Server::start(&dir.path().join("tree.db"));

    assert_eq!(server.ask("GET", "/get?key=a").0, 404);
    assert_eq!(put(server.port, "a", "1"), (200, String::new()));
    assert_eq!(put(server.port, "b c/ü", "\"2\""), (200, String::new()));
    assert_eq!(server.ask("GET", "/get?key=a"), (200, r#"{"key":"a","value":"1"}"#.to_string()));
    assert_eq!(
        server.ask("GET", "/range?start=a&end=z"),
        (200, r#"[{"key":"a","value":"1"},{"key":"b c/ü","value":"\"2\""}]"#.to_string())
    );
    assert_eq!(server.ask("DELETE", "/delete?key=a").0, 200);
    assert_eq!(server.ask("DELETE", "/delete?key=a").0, 200, "gone already is fine too");

    // Too long is an answer, not a cut-off value. And the server goes on.
    let (status, why) = put(server.port, "a", &"x".repeat(5000));
    assert_eq!((status, why.as_str()), (400, "a record can have 1017 bytes here, and this one has 5001"));
    assert_eq!(server.ask("GET", "/get?key=a").0, 404);
    assert_eq!(server.ask("GET", "/health").0, 200);
}
