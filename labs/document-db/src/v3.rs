//! # v3 — The index with the shortest list
//!
//! Before a find reads anything, it asks every index that fits: how many
//! documents are on your list? The shortest list wins. In a database, the part
//! that decides this is called the query planner.
//!
//! The problem that is left: every index makes every save slower, and takes
//! memory. So somebody has to choose which fields get one.

use std::io;
use std::path::Path;

use crate::{v2, DocId, Document, Filter, Found, Store};

/// v2, with another way to find.
pub struct Db(v2::Db);

impl Db {
    pub fn open(dir: &Path) -> io::Result<Self> {
        Ok(Self(v2::Db::open(dir)?))
    }

    /// The field of the filter whose index has the shortest list.
    fn best_field<'a>(&self, collection: &str, filter: &'a Filter) -> Option<&'a String> {
        let mut best = None;
        let mut shortest = usize::MAX;
        for (field, value) in filter {
            let Some(index) = self.0.index(collection, field) else { continue };
            let len = index.ids(value).len();
            if len < shortest {
                shortest = len;
                best = Some(field);
            }
        }
        best
    }
}

impl Store for Db {
    fn find(&self, collection: &str, filter: &Filter) -> io::Result<Found> {
        match self.best_field(collection, filter) {
            Some(field) => self.0.find_with(field, collection, filter),
            None => self.0.files.find(collection, filter),
        }
    }

    // The rest is v2.

    fn save(&mut self, collection: &str, document: Document) -> io::Result<()> {
        self.0.save(collection, document)
    }
    fn get(&self, collection: &str, id: DocId) -> io::Result<Option<Document>> {
        self.0.get(collection, id)
    }
    fn create_index(&mut self, collection: &str, field: &str) -> io::Result<bool> {
        self.0.create_index(collection, field)
    }
    fn next_id(&self, collection: &str) -> DocId {
        self.0.next_id(collection)
    }
}
