//! The server, from the outside: it is killed without a warning, and after a
//! restart every put and delete that got an answer is there.

use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpStream;
use std::path::Path;
use std::process::{Child, ChildStdout, Command, Stdio};

struct Server {
    child: Child,
    port: u16,
    _says: BufReader<ChildStdout>,
}

impl Server {
    /// With port 0 the server takes a free one, and says which when it is ready.
    fn start(dir: &Path) -> Self {
        let mut child = Command::new(env!("CARGO_BIN_EXE_lsm-server"))
            .arg("--dir")
            .arg(dir)
            .args(["--port", "0"])
            .stdout(Stdio::piped())
            .spawn()
            .unwrap();
        let mut says = BufReader::new(child.stdout.take().unwrap());
        let mut line = String::new();
        let port = loop {
            line.clear();
            assert_ne!(says.read_line(&mut line).unwrap(), 0, "the server did not start");
            if let Some((_, port)) = line.split_once("127.0.0.1:") {
                break port.trim().parse().unwrap();
            }
        };
        Self { child, port, _says: says }
    }

    fn request(&self, method: &str, path: &str, body: &str) -> (u16, String) {
        let mut stream = TcpStream::connect(("127.0.0.1", self.port)).unwrap();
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

    fn put(&self, key: &str, value: &str) {
        let body = serde_json::json!({ "key": key, "value": value }).to_string();
        assert_eq!(self.request("POST", "/put", &body).0, 200);
    }
}

/// Kills the server without a warning. It gets no chance to write anything.
impl Drop for Server {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

#[test]
fn every_answered_write_is_there_after_the_server_was_killed() {
    let dir = tempfile::tempdir().unwrap();

    let server = Server::start(dir.path());
    server.put("user:1", "ana");
    server.put("user:2", "ben");
    server.put("user:1", "ana maria");
    assert_eq!(server.request("DELETE", "/delete?key=user:2", "").0, 200);
    drop(server);

    let server = Server::start(dir.path());
    let ana = server.request("GET", "/get?key=user:1", "");
    assert_eq!(ana, (200, r#"{"key":"user:1","value":"ana maria"}"#.into()));
    assert_eq!(server.request("GET", "/get?key=user:2", "").0, 404);
    assert_eq!(server.request("GET", "/health", ""), (200, r#"{"status":"ok","files":[]}"#.into()));
}
