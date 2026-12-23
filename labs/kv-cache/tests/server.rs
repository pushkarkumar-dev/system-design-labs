//! The server, from the outside: real connections, bytes in pieces, and a
//! server that is killed.

use std::io::{BufRead, BufReader, Read, Write};
use std::net::TcpStream;
use std::path::Path;
use std::process::{Child, ChildStdout, Command, Stdio};
use std::thread;
use std::time::Duration;

struct Server {
    child: Child,
    port: u16,
    _says: BufReader<ChildStdout>,
}

impl Server {
    /// With port 0 the server takes a free one, and says which when it is ready.
    fn start(version: u32, log: &Path) -> Self {
        let mut child = Command::new(env!("CARGO_BIN_EXE_kv-server"))
            .args(["--version", &version.to_string(), "--port", "0", "--max-keys", "3", "--log"])
            .arg(log)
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

    fn connect(&self) -> TcpStream {
        let client = TcpStream::connect(("127.0.0.1", self.port)).unwrap();
        client.set_nodelay(true).unwrap();
        // Only so that a test does not hang for ever. A busy machine is slow.
        client.set_read_timeout(Some(Duration::from_secs(30))).unwrap();
        client
    }
}

/// Kills the server without a warning. It gets no chance to write anything.
impl Drop for Server {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

/// Sends the bytes, and reads exactly the answer that has to come.
fn ask(client: &mut TcpStream, bytes: &[u8], expected: &str) {
    client.write_all(bytes).unwrap();
    let mut answer = vec![0; expected.len()];
    client.read_exact(&mut answer).unwrap();
    assert_eq!(String::from_utf8_lossy(&answer), expected);
}

/// Sends a command whose answer is a number, and reads it.
fn number(client: &mut TcpStream, bytes: &[u8]) -> i64 {
    client.write_all(bytes).unwrap();
    let mut line = String::new();
    BufReader::new(client).read_line(&mut line).unwrap();
    line.trim_end().trim_start_matches(':').parse().unwrap()
}

#[test]
fn two_programs_see_the_same_keys() {
    let dir = tempfile::tempdir().unwrap();
    for version in 1..=3 {
        let server = Server::start(version, &dir.path().join("log"));
        let (mut one, mut two) = (server.connect(), server.connect());
        ask(&mut one, b"SET user:1 ana\r\n", "+OK\r\n");
        ask(&mut two, b"GET user:1\r\n", "$3\r\nana\r\n");
        ask(&mut two, b"SETEX user:1 300 ben\r\n", "+OK\r\n");
        ask(&mut one, b"GET user:1\r\n", "$3\r\nben\r\n");
        // How many seconds are left depends on how fast this machine is today.
        let left = number(&mut one, b"TTL user:1\r\n");
        assert!((200..=300).contains(&left), "{left} seconds left");
    }
}

#[test]
fn a_command_can_come_in_pieces_and_ten_can_come_at_once() {
    let dir = tempfile::tempdir().unwrap();
    let server = Server::start(1, &dir.path().join("log"));
    let mut client = server.connect();
    client.write_all(b"*3\r\n$3\r\nSET\r\n$1\r\na\r\n$1").unwrap();
    thread::sleep(Duration::from_millis(50)); // the first piece arrives alone
    ask(&mut client, b"0\r\n\xff\r\nDEL a\r\n\r\n", "+OK\r\n");
    ask(&mut client, &b"EXISTS a\r\n".repeat(10), &":1\r\n".repeat(10));
}

#[test]
fn after_nonsense_the_server_hangs_up_and_goes_on_with_the_others() {
    let dir = tempfile::tempdir().unwrap();
    let server = Server::start(1, &dir.path().join("log"));
    let (mut good, mut bad) = (server.connect(), server.connect());
    ask(&mut good, b"SET a 1\r\n", "+OK\r\n");
    bad.write_all(b"PING\r\n*1\r\nnonsense\r\nDEL a\r\n").unwrap();
    let mut answer = String::new();
    bad.read_to_string(&mut answer).unwrap(); // up to the end of the connection
    assert_eq!(answer, "+PONG\r\n-ERR Protocol error: expected '$'\r\n");
    ask(&mut good, b"GET a\r\n", "$1\r\n1\r\n");
}

#[test]
fn a_killed_server_comes_back_with_its_keys() {
    let dir = tempfile::tempdir().unwrap();
    for (version, a, d) in [(2, "$-1\r\n", "$-1\r\n"), (3, "$-1\r\n", "$1\r\n4\r\n")] {
        let log = dir.path().join("log");
        let server = Server::start(version, &log);
        let mut client = server.connect();
        ask(&mut client, b"SET a 1\r\nSET b 2\r\nSET c 3\r\nSET d 4\r\n", &"+OK\r\n".repeat(4));
        ask(&mut client, b"DBSIZE\r\n", ":3\r\n");
        drop(server);

        let server = Server::start(version, &log);
        let mut client = server.connect();
        ask(&mut client, b"GET a\r\n", a);
        ask(&mut client, b"GET d\r\n", d);
    }
}
