//! The server, from the outside. It is killed without a warning in the middle.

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
        let mut child = Command::new(env!("CARGO_BIN_EXE_docdb-server"))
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

    fn post(&self, path: &str, body: &str) -> (u16, String) {
        self.request("POST", path, body)
    }
}

/// Kills the server without a warning. It gets no chance to write anything.
impl Drop for Server {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

fn ok(body: &str) -> (u16, String) {
    (200, body.into())
}

#[test]
fn documents_and_indexes_are_there_after_the_server_was_killed() {
    let dir = tempfile::tempdir().unwrap();

    let server = Server::start(dir.path());
    assert_eq!(server.post("/collections/users/docs", r#"{"name":"ana","city":"Rome"}"#), ok(r#"{"id":1}"#));
    assert_eq!(server.post("/collections/users/docs", r#"{"name":"ben"}"#), ok(r#"{"id":2}"#));
    let find_ben = r#"{"filter":{"name":"ben"}}"#;
    let ben = r#"{"documents":[{"_id":2,"name":"ben"}],"read":2,"index":null}"#;
    assert_eq!(server.post("/collections/users/find", find_ben), ok(ben));
    assert_eq!(server.post("/collections/users/indexes", r#"{"field":"name"}"#), ok(""));
    assert_eq!(server.request("PUT", "/collections/users/docs/1", r#"{"name":"ana","city":"Oslo"}"#), ok(""));
    drop(server);

    let server = Server::start(dir.path());
    let ana = r#"{"_id":1,"city":"Oslo","name":"ana"}"#;
    assert_eq!(server.request("GET", "/collections/users/docs/1", ""), ok(ana));
    let ben = r#"{"documents":[{"_id":2,"name":"ben"}],"read":1,"index":"name"}"#;
    assert_eq!(server.post("/collections/users/find", find_ben), ok(ben));
    assert_eq!(server.request("GET", "/health", ""), ok(r#"{"status":"ok"}"#));
}

#[test]
fn a_wrong_request_gets_an_answer_that_says_so() {
    let dir = tempfile::tempdir().unwrap();
    let server = Server::start(dir.path());
    assert_eq!(server.request("GET", "/collections/users/docs/1", "").0, 404);
    assert_eq!(server.request("PUT", "/collections/users/docs/1", "{}").0, 404);
    assert_eq!(server.post("/collections/..%2Fstolen/docs", "{}").0, 400);
    assert_eq!(server.post("/collections/users/docs", r#"{"n":18446744073709551615}"#).0, 400);
    assert_eq!(server.post("/collections/users/docs", "[1,2,3]").0, 422);
    assert_eq!(server.post("/collections/users/docs", "{").0, 400);
    assert_eq!(server.post("/collections/users/find", "{}"), ok(r#"{"documents":[],"read":0,"index":null}"#));
}
