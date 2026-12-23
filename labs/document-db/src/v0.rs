//! # v0 — Documents in memory
//!
//! A collection is a map from the id to the document. Nobody has to say before
//! which fields there are.
//!
//! The problem: after a restart everything is gone.

use std::collections::BTreeMap;
use std::io;

use crate::{id_of, matches, DocId, Document, Filter, Found, Store};

#[derive(Default)]
pub struct Db {
    collections: BTreeMap<String, BTreeMap<DocId, Document>>,
}

impl Store for Db {
    fn save(&mut self, collection: &str, document: Document) -> io::Result<()> {
        let id = id_of(&document)?;
        self.collections.entry(collection.into()).or_default().insert(id, document);
        Ok(())
    }

    fn get(&self, collection: &str, id: DocId) -> io::Result<Option<Document>> {
        Ok(self.collections.get(collection).and_then(|documents| documents.get(&id)).cloned())
    }

    fn find(&self, collection: &str, filter: &Filter) -> io::Result<Found> {
        let mut found = Found::default();
        let Some(documents) = self.collections.get(collection) else { return Ok(found) };
        for document in documents.values() {
            found.read += 1;
            if matches(document, filter) {
                found.documents.push(document.clone());
            }
        }
        Ok(found)
    }

    fn create_index(&mut self, _collection: &str, _field: &str) -> io::Result<bool> {
        Ok(false)
    }

    fn next_id(&self, collection: &str) -> DocId {
        let documents = self.collections.get(collection);
        documents.and_then(BTreeMap::last_key_value).map_or(1, |(id, _)| id + 1)
    }
}
