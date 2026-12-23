//! One collection in one file. New documents go to the end:
//!
//! ```text
//! length (4) │ checksum (4) │ document
//! ```
//!
//! Nothing is changed in place. A document that is replaced comes again, at the
//! end, and `places` points to the newer one. The old bytes stay where they are,
//! and nobody reads them any more.
//!
//! An insert does not wait for the disk; the write-ahead log lab is about that. So
//! a killed program loses nothing, and a power cut can take the last inserts.

use std::collections::BTreeMap;
use std::fs::{File, OpenOptions};
use std::io::{self, Read, Seek, SeekFrom, Write};
use std::path::Path;

use crate::bytes::{damaged, decode, encode};
use crate::{id_of, DocId, Document};

/// Length and checksum.
const HEAD: usize = 8;

pub struct Collection {
    file: File,
    /// Where each document is: its first byte, and how many it has.
    places: BTreeMap<DocId, (u64, usize)>,
    /// Where the next document goes.
    end: u64,
}

impl Collection {
    /// Opens the file, and reads it once to learn where the documents are.
    pub fn open(path: &Path) -> io::Result<Self> {
        let file = OpenOptions::new().read(true).write(true).create(true).truncate(false).open(path)?;
        let mut this = Self { file, places: BTreeMap::new(), end: 0 };
        let bytes = this.bytes()?;
        while let Some((document, len)) = record_at(&bytes[this.end as usize..])? {
            this.places.insert(id_of(&document)?, (this.end, len));
            this.end += len as u64;
        }
        // A crash can leave half a document at the end. It goes, or the next one
        // would be written behind it, and no restart would find that one.
        this.file.set_len(this.end)?;
        Ok(this)
    }

    pub fn append(&mut self, document: &Document) -> io::Result<()> {
        let id = id_of(document)?;
        let document = encode(document)?;
        let len = u32::try_from(document.len()).map_err(io::Error::other)?;
        let record = [&len.to_le_bytes(), &checksum(&document), document.as_slice()].concat();

        // If this fails halfway, `end` stays, and the next document goes over it.
        self.file.seek(SeekFrom::Start(self.end))?;
        self.file.write_all(&record)?;
        self.places.insert(id, (self.end, record.len()));
        self.end += record.len() as u64;
        Ok(())
    }

    /// Reads one document, and nothing else.
    pub fn get(&self, id: DocId) -> io::Result<Option<Document>> {
        let Some((start, len)) = self.places.get(&id) else { return Ok(None) };
        let mut record = vec![0; *len];
        let mut file = &self.file;
        file.seek(SeekFrom::Start(*start))?;
        file.read_exact(&mut record)?;
        whole(&record).map(Some)
    }

    /// Reads all documents, in the order of their ids.
    pub fn read_all(&self) -> io::Result<Vec<Document>> {
        let bytes = self.bytes()?;
        let mut documents = Vec::new();
        for (start, _) in self.places.values() {
            documents.push(whole(&bytes[*start as usize..])?);
        }
        Ok(documents)
    }

    pub fn next_id(&self) -> DocId {
        self.places.last_key_value().map_or(1, |(id, _)| id + 1)
    }

    fn bytes(&self) -> io::Result<Vec<u8>> {
        let mut bytes = Vec::new();
        let mut file = &self.file;
        file.seek(SeekFrom::Start(0))?;
        file.read_to_end(&mut bytes)?;
        Ok(bytes)
    }
}

/// The document at the start of `bytes`, and how many bytes it takes.
///
/// `None`: the last write did not get through. Its bytes end too early, or a
/// power cut has left zeros in their place. Anything else that is wrong is an
/// error, or a damaged document would take all the good ones behind it with it.
fn record_at(bytes: &[u8]) -> io::Result<Option<(Document, usize)>> {
    if bytes.len() < HEAD || bytes[..HEAD] == [0; HEAD] {
        return Ok(None);
    }
    let len = u32::from_le_bytes([bytes[0], bytes[1], bytes[2], bytes[3]]);
    let end = HEAD + len as usize;
    let Some(document) = bytes.get(HEAD..end) else { return Ok(None) };
    if checksum(document) == bytes[4..HEAD] {
        return Ok(Some((decode(document)?, end)));
    }
    match end == bytes.len() {
        true => Ok(None),
        false => Err(damaged("a document in the file is damaged")),
    }
}

fn whole(record: &[u8]) -> io::Result<Document> {
    match record_at(record)? {
        Some((document, _)) => Ok(document),
        None => Err(damaged("a document in the file is damaged")),
    }
}

/// FNV-1a. It notices every changed byte, and it fits in five lines.
fn checksum(bytes: &[u8]) -> [u8; 4] {
    let mut sum: u32 = 0x811c_9dc5;
    for byte in bytes {
        sum = (sum ^ u32::from(*byte)).wrapping_mul(0x0100_0193);
    }
    sum.to_le_bytes()
}

#[cfg(test)]
mod tests {
    use super::*;
    use serde_json::json;
    use std::fs;
    use tempfile::{tempdir, TempDir};

    fn document(id: DocId, name: &str) -> Document {
        json!({"_id": id, "name": name}).as_object().unwrap().clone()
    }

    /// A file with ana, ben and cem, and where each of them ends.
    fn three() -> (TempDir, std::path::PathBuf, Collection, [usize; 3]) {
        let dir = tempdir().unwrap();
        let path = dir.path().join("users");
        let mut users = Collection::open(&path).unwrap();
        let ends = [(1, "ana"), (2, "ben"), (3, "cem")].map(|(id, name)| {
            users.append(&document(id, name)).unwrap();
            users.end as usize
        });
        (dir, path, users, ends)
    }

    #[test]
    fn after_a_torn_end_the_next_document_is_found_again() {
        let (_dir, path, _, ends) = three();
        let bytes = fs::read(&path).unwrap();
        for len in ends[1]..ends[2] {
            // Two ways for a power cut to end: the bytes are missing, or they are zeros.
            for zeros in [0, ends[2] - len] {
                fs::write(&path, [&bytes[..len], &vec![0; zeros]].concat()).unwrap();
                let mut users = Collection::open(&path).unwrap();
                assert_eq!(users.next_id(), 3, "cut after {len}, {zeros} zeros");
                users.append(&document(3, "dia")).unwrap();
                let users = Collection::open(&path).unwrap();
                assert_eq!(users.get(3).unwrap(), Some(document(3, "dia")), "cut after {len}, {zeros} zeros");
                assert_eq!(users.read_all().unwrap().len(), 3);
            }
        }
    }

    /// The next document can be shorter than the torn one. Without the cut, the
    /// rest of the torn one lies behind it, and that looks like damage.
    #[test]
    fn nothing_of_a_torn_document_is_left() {
        let (_dir, path, mut users, _) = three();
        let long = json!({"_id": 4, "a": 1, "b": 2, "c": 3, "d": 4, "e": 5, "f": 6});
        users.append(long.as_object().unwrap()).unwrap();
        let bytes = fs::read(&path).unwrap();
        for letters in 0..20 {
            fs::write(&path, &bytes[..bytes.len() - 1]).unwrap();
            let mut users = Collection::open(&path).unwrap();
            users.append(&document(4, &"x".repeat(letters))).unwrap();
            let users = Collection::open(&path).unwrap();
            assert_eq!(users.read_all().unwrap().len(), 4, "{letters} letters");
        }
    }

    #[test]
    fn a_failed_write_leaves_no_hole() {
        let (_dir, path, mut users, _) = three();
        // What a full disk leaves behind: a part of the document.
        (&users.file).write_all(&[90, 0, 0, 0, 1, 2]).unwrap();
        users.append(&document(4, "dia")).unwrap();
        assert_eq!(users.get(4).unwrap(), Some(document(4, "dia")));
        assert_eq!(Collection::open(&path).unwrap().read_all().unwrap().len(), 4);
    }

    #[test]
    fn a_damaged_document_is_an_error_and_not_an_answer() {
        let (_dir, path, users, ends) = three();
        let mut bytes = fs::read(&path).unwrap();
        bytes[ends[1] - 1] ^= 1; // ben becomes beo
        fs::write(&path, &bytes).unwrap();
        assert!(users.get(2).is_err());
        assert!(users.read_all().is_err());
        assert_eq!(users.get(3).unwrap(), Some(document(3, "cem")));

        assert!(Collection::open(&path).is_err());
        assert_eq!(fs::read(&path).unwrap(), bytes, "and cem is still in the file");
    }

    #[test]
    fn a_replaced_document_counts_once() {
        let (_dir, path, mut users, _) = three();
        users.append(&document(1, "ana maria")).unwrap();
        for users in [users, Collection::open(&path).unwrap()] {
            assert_eq!(users.get(1).unwrap(), Some(document(1, "ana maria")));
            assert_eq!(users.read_all().unwrap().len(), 3);
            assert_eq!(users.next_id(), 4);
        }
    }
}
