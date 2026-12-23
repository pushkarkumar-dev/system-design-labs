//! A small SQL database in four versions. The tables and the questions are the
//! same for all of them.
//!
//! - [`v0`]: takes the whole table, throws rows away step by step, cuts at the end.
//! - [`v1`]: asks for one row at a time. Who needs 5 rows reads 5.
//! - [`v2`]: looks up where a value is in an index and reads only those rows.
//! - [`v3`]: transactions. Several changes are kept together or taken back together.
//!
//! [`sql`] turns text into statements, [`query`] looks up the names in them.
//! Everything is in memory: when the program stops, the data is gone.

use std::collections::BTreeMap;
use std::fmt;

use serde::Serialize;

pub mod query;
pub mod sql;
pub mod v0;
pub mod v1;
pub mod v2;
pub mod v3;

/// One field. `Null` means that nobody knows the value. It is not 0 and not "".
/// Sorted up, NULL comes last.
#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Serialize)]
#[serde(untagged)]
pub enum Value {
    Int(i64),
    Text(String),
    Bool(bool),
    Null,
}

/// What a column holds.
#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Kind {
    Int,
    Text,
    Bool,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Column {
    pub name: String,
    pub kind: Kind,
}

pub type Row = Vec<Value>;

#[derive(Debug, Default)]
pub struct Table {
    pub columns: Vec<Column>,
    pub rows: Vec<Row>,
    /// Only v2 and v3 look at them.
    pub indexes: Vec<v2::Index>,
}

pub type Tables = BTreeMap<String, Table>;

/// What comes back from a statement.
#[derive(Debug, Clone, Default, PartialEq, Serialize)]
pub struct Answer {
    pub columns: Vec<String>,
    pub rows: Vec<Row>,
    pub message: String,
    /// The steps of the query, the top one first, with the rows each one gave to
    /// the step above.
    pub steps: Vec<Step>,
    /// How many rows were read from the tables.
    pub read: usize,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct Step {
    pub name: String,
    pub rows: usize,
}

#[derive(Debug, Clone, PartialEq)]
pub enum SqlError {
    /// The text is not SQL that this database knows.
    Syntax(String),
    TableNotFound(String),
    ColumnNotFound(String),
    /// Correct SQL that makes no sense here, like a word in a column of numbers.
    Refused(String),
}

impl fmt::Display for SqlError {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        match self {
            Self::Syntax(why) => write!(f, "syntax error: {why}"),
            Self::TableNotFound(name) => write!(f, "there is no table {name}"),
            Self::ColumnNotFound(name) => write!(f, "there is no column {name}"),
            Self::Refused(why) => write!(f, "{why}"),
        }
    }
}

impl std::error::Error for SqlError {}

impl fmt::Display for Value {
    fn fmt(&self, f: &mut fmt::Formatter) -> fmt::Result {
        match self {
            Self::Int(n) => write!(f, "{n}"),
            Self::Text(text) => write!(f, "{text}"),
            Self::Bool(yes) => write!(f, "{yes}"),
            Self::Null => write!(f, "NULL"),
        }
    }
}

impl Value {
    /// `None` for NULL: it fits into every column.
    pub fn kind(&self) -> Option<Kind> {
        match self {
            Self::Int(_) => Some(Kind::Int),
            Self::Text(_) => Some(Kind::Text),
            Self::Bool(_) => Some(Kind::Bool),
            Self::Null => None,
        }
    }
}

impl Kind {
    /// The value as this kind. The text '42' becomes a number, and a number a text.
    pub fn fit(self, value: Value) -> Result<Value, SqlError> {
        match (self, value) {
            (Kind::Int, Value::Text(text)) => match text.parse() {
                Ok(n) => Ok(Value::Int(n)),
                Err(_) => Err(SqlError::Refused(format!("'{text}' is not a number"))),
            },
            (Kind::Text, Value::Int(n)) => Ok(Value::Text(n.to_string())),
            (kind, value) if value.kind().map_or(true, |k| k == kind) => Ok(value),
            (kind, value) => Err(SqlError::Refused(format!("{value} does not fit into a column of {kind:?}"))),
        }
    }
}

impl Table {
    pub fn new(columns: Vec<Column>) -> Self {
        Self { columns, ..Self::default() }
    }

    pub fn place_of(&self, column: &str) -> Result<usize, SqlError> {
        let place = self.columns.iter().position(|c| c.name == column);
        place.ok_or_else(|| SqlError::ColumnNotFound(column.to_string()))
    }

    /// The index on this column, if there is one.
    pub fn index_on(&self, place: usize) -> Option<&v2::Index> {
        self.indexes.iter().find(|index| index.column == place)
    }

    /// Adds rows. All of them are checked first: they go in together or not at all.
    /// `names` says which columns the values are for, empty means all in order.
    pub fn insert(&mut self, names: &[String], rows: Vec<Row>) -> Result<usize, SqlError> {
        let places = match names {
            [] => (0..self.columns.len()).collect(),
            _ => names.iter().map(|name| self.place_of(name)).collect::<Result<Vec<_>, _>>()?,
        };
        let mut ready = Vec::new();
        for values in rows {
            if values.len() != places.len() {
                return Err(SqlError::Refused(format!("{} columns but {} values", places.len(), values.len())));
            }
            let mut row = vec![Value::Null; self.columns.len()];
            for (&place, value) in places.iter().zip(values) {
                row[place] = self.columns[place].kind.fit(value)?;
            }
            ready.push(row);
        }
        let count = ready.len();
        for row in ready {
            for index in &mut self.indexes {
                index.add(&row, self.rows.len());
            }
            self.rows.push(row);
        }
        Ok(count)
    }

    /// Takes the newest rows away again until `count` are left.
    pub fn cut(&mut self, count: usize) {
        while self.rows.len() > count {
            let row = self.rows.pop().unwrap();
            for index in &mut self.indexes {
                index.forget_newest(&row);
            }
        }
    }
}

pub fn find<'a>(tables: &'a Tables, name: &str) -> Result<&'a Table, SqlError> {
    tables.get(name).ok_or_else(|| SqlError::TableNotFound(name.to_string()))
}
