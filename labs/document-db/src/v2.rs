//! # v2 — An index
//!
//! An index is a second list, for one field. For each value it has the ids of the
//! documents with this value:
//!
//! ```text
//! city     "Lima" → 2, 7      "Oslo" → 4      "Rome" → 1, 3, 9
//! ```
//!
//! A find looks into the list, and then reads only the documents on it. In
//! return, every save has to keep all the lists of the collection right.
//!
//! The lists are in memory. Which indexes there are is in a file, so a restart
//! can build them again.
//!
//! The problem: with two indexes, a find takes the first one that fits, and that
//! can be the bad one. For a field with only two values, each list has half of
//! all the documents.

use std::collections::{BTreeMap, BTreeSet, HashMap};
use std::io;
use std::path::Path;

use serde_json::{json, Value};

use crate::collection::Collection;
use crate::v1::{self, check_name};
use crate::{id_of, DocId, Document, Filter, Found, Store};

/// For each value of one field, the documents that have it. A real database
/// keeps the values sorted, so that it can also answer "older than 30".
#[derive(Default)]
pub struct Index {
    lists: HashMap<Value, BTreeSet<DocId>>,
}

impl Index {
    fn add(&mut self, value: &Value, id: DocId) {
        self.lists.entry(value.clone()).or_default().insert(id);
    }

    fn remove(&mut self, value: &Value, id: DocId) {
        if let Some(ids) = self.lists.get_mut(value) {
            ids.remove(&id);
        }
    }

    pub fn ids(&self, value: &Value) -> impl ExactSizeIterator<Item = DocId> + '_ {
        static NOBODY: BTreeSet<DocId> = BTreeSet::new();
        self.lists.get(value).unwrap_or(&NOBODY).iter().copied()
    }
}

pub struct Db {
    pub(crate) files: v1::Db,
    /// By collection and field.
    indexes: BTreeMap<(String, String), Index>,
    /// Which indexes there are: again a collection of documents.
    names: Collection,
}

impl Db {
    pub fn open(dir: &Path) -> io::Result<Self> {
        let files = v1::Db::open(dir)?;
        let names = Collection::open(&dir.join("indexes"))?;
        let mut indexes = BTreeMap::new();
        for name in names.read_all()? {
            let part = |field| name.get(field).and_then(Value::as_str).unwrap_or_default().to_string();
            let (collection, field) = (part("collection"), part("field"));
            let index = build(&files, &collection, &field)?;
            indexes.insert((collection, field), index);
        }
        Ok(Self { files, indexes, names })
    }

    pub(crate) fn index(&self, collection: &str, field: &str) -> Option<&Index> {
        self.indexes.get(&(collection.into(), field.into()))
    }

    /// Reads only the documents that are on the list of this field.
    pub(crate) fn find_with(&self, field: &str, collection: &str, filter: &Filter) -> io::Result<Found> {
        let mut found = Found { index: Some(field.into()), ..Found::default() };
        let Some(index) = self.index(collection, field) else { return Ok(found) };
        for id in index.ids(&filter[field]) {
            let Some(document) = self.files.get(collection, id)? else { continue };
            found.read += 1;
            // The list is trusted for its own field. The filter can have more.
            let mut rest = filter.iter().filter(|(f, _)| *f != field);
            if rest.all(|(f, value)| document.get(f) == Some(value)) {
                found.documents.push(document);
            }
        }
        Ok(found)
    }
}

/// Reads all the documents once.
fn build(files: &v1::Db, collection: &str, field: &str) -> io::Result<Index> {
    let mut index = Index::default();
    for document in files.read_all(collection)? {
        if let Some(value) = document.get(field) {
            index.add(value, id_of(&document)?);
        }
    }
    Ok(index)
}

impl Store for Db {
    fn save(&mut self, collection: &str, document: Document) -> io::Result<()> {
        let id = id_of(&document)?;
        let old = self.files.get(collection, id)?.unwrap_or_default();
        self.files.save(collection, document.clone())?;
        for ((c, field), index) in &mut self.indexes {
            if c != collection {
                continue;
            }
            if let Some(value) = old.get(field) {
                index.remove(value, id);
            }
            if let Some(value) = document.get(field) {
                index.add(value, id);
            }
        }
        Ok(())
    }

    fn get(&self, collection: &str, id: DocId) -> io::Result<Option<Document>> {
        self.files.get(collection, id)
    }

    fn find(&self, collection: &str, filter: &Filter) -> io::Result<Found> {
        for field in filter.keys() {
            if self.index(collection, field).is_some() {
                return self.find_with(field, collection, filter);
            }
        }
        self.files.find(collection, filter)
    }

    fn create_index(&mut self, collection: &str, field: &str) -> io::Result<bool> {
        if self.index(collection, field).is_some() {
            return Ok(true);
        }
        check_name(collection)?;
        let index = build(&self.files, collection, field)?;
        let name = json!({"_id": self.names.next_id(), "collection": collection, "field": field});
        self.names.append(name.as_object().unwrap())?;
        self.indexes.insert((collection.into(), field.into()), index);
        Ok(true)
    }

    fn next_id(&self, collection: &str) -> DocId {
        self.files.next_id(collection)
    }
}
