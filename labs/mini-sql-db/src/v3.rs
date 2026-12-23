//! v3: transactions.
//!
//! Between BEGIN and COMMIT the database writes down how to take back every
//! change. ROLLBACK goes through these notes from the last to the first. An error
//! does the same, so the changes stay together: all of them or none.
//!
//! The notes are in memory. They help against a mistake in the middle, not
//! against a power cut: for that see the write-ahead log lab.

use crate::query::prepare;
use crate::sql::{parse, Statement};
use crate::v2::{self, Index};
use crate::{Answer, SqlError, Table, Tables};

#[derive(Default)]
pub struct Database {
    pub tables: Tables,
    /// How to take back what the open transaction has done. `None`: none is open.
    undo: Option<Vec<Undo>>,
}

#[derive(Debug)]
enum Undo {
    /// The table had only so many rows.
    Insert { table: String, rows_before: usize },
    /// The table did not exist.
    CreateTable { name: String },
    /// The table had one index less.
    CreateIndex { table: String },
}

impl Database {
    /// Runs one or more statements, separated by `;`, and returns the last answer.
    pub fn execute(&mut self, sql: &str) -> Result<Answer, SqlError> {
        let mut last = Answer::default();
        for statement in parse(sql)? {
            match self.run(statement) {
                Ok(answer) => last = answer,
                Err(error) => {
                    self.rollback();
                    return Err(error);
                }
            }
        }
        Ok(last)
    }

    fn run(&mut self, statement: Statement) -> Result<Answer, SqlError> {
        let done = match statement {
            Statement::Select(select) => return Ok(v2::run(&prepare(&self.tables, &select)?)),
            Statement::Insert { table: name, columns, rows } => {
                let table = self.table(&name)?;
                let rows_before = table.rows.len();
                let count = table.insert(&columns, rows)?;
                self.remember(Undo::Insert { table: name, rows_before });
                format!("{count} rows inserted")
            }
            Statement::CreateTable { name, columns } => {
                if self.tables.contains_key(&name) {
                    return Err(SqlError::Refused(format!("there is a table {name} already")));
                }
                self.tables.insert(name.clone(), Table::new(columns));
                let done = format!("table {name} created");
                self.remember(Undo::CreateTable { name });
                done
            }
            Statement::CreateIndex { table: name, column } => {
                let table = self.table(&name)?;
                let place = table.place_of(&column)?;
                if table.index_on(place).is_some() {
                    return Err(SqlError::Refused(format!("{name}.{column} has an index already")));
                }
                table.indexes.push(Index::build(place, &table.rows));
                let done = format!("index on {name}.{column} created");
                self.remember(Undo::CreateIndex { table: name });
                done
            }
            Statement::Begin if self.undo.is_some() => {
                return Err(SqlError::Refused("a transaction is open already".into()));
            }
            Statement::Begin => {
                self.undo = Some(Vec::new());
                "transaction open".to_string()
            }
            Statement::Commit | Statement::Rollback if self.undo.is_none() => {
                return Err(SqlError::Refused("no transaction is open".into()));
            }
            Statement::Commit => {
                self.undo = None;
                "committed".to_string()
            }
            Statement::Rollback => {
                self.rollback();
                "rolled back".to_string()
            }
        };
        Ok(Answer { message: done, ..Answer::default() })
    }

    /// Takes back everything since BEGIN, the last change first.
    pub fn rollback(&mut self) {
        let Some(mut undo) = self.undo.take() else { return };
        while let Some(change) = undo.pop() {
            self.take_back(change);
        }
    }

    fn take_back(&mut self, change: Undo) {
        match change {
            Undo::Insert { table, rows_before } => {
                let table = self.tables.get_mut(&table).unwrap();
                table.cut(rows_before);
            }
            Undo::CreateTable { name } => {
                self.tables.remove(&name);
            }
            Undo::CreateIndex { table } => {
                let table = self.tables.get_mut(&table).unwrap();
                table.indexes.pop();
            }
        }
    }

    pub fn in_transaction(&self) -> bool {
        self.undo.is_some()
    }

    fn remember(&mut self, change: Undo) {
        if let Some(undo) = &mut self.undo {
            undo.push(change);
        }
    }

    fn table(&mut self, name: &str) -> Result<&mut Table, SqlError> {
        self.tables.get_mut(name).ok_or_else(|| SqlError::TableNotFound(name.to_string()))
    }
}
