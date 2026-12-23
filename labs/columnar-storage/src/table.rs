//! A table in memory: columns with names, and the same number of rows in each.
//! And a query: which columns, and which rows.

use std::cmp::Ordering;
use std::collections::BTreeSet;
use std::io;

use crate::refused;

#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord)]
pub enum Value {
    Number(i64),
    Text(String),
}

#[derive(Debug, Clone, PartialEq, Eq)]
pub enum Column {
    Numbers(Vec<i64>),
    Texts(Vec<String>),
}

#[derive(Debug, Default, Clone, PartialEq, Eq)]
pub struct Table {
    pub columns: Vec<(String, Column)>,
}

/// `SELECT columns WHERE` all the filters are true.
#[derive(Debug, Clone)]
pub struct Query {
    pub columns: Vec<String>,
    pub filters: Vec<Filter>,
}

/// `day = 3` is the column "day", `Equal`, and the value 3.
#[derive(Debug, Clone)]
pub struct Filter {
    pub column: String,
    pub is: Ordering,
    pub value: Value,
}

pub fn less(column: &str, than: impl Into<Value>) -> Filter {
    Filter { column: column.into(), is: Ordering::Less, value: than.into() }
}

pub fn equal(column: &str, to: impl Into<Value>) -> Filter {
    Filter { column: column.into(), is: Ordering::Equal, value: to.into() }
}

pub fn greater(column: &str, than: impl Into<Value>) -> Filter {
    Filter { column: column.into(), is: Ordering::Greater, value: than.into() }
}

impl Query {
    pub fn new(columns: &[&str], filters: &[Filter]) -> Self {
        Self { columns: columns.iter().map(|name| name.to_string()).collect(), filters: filters.to_vec() }
    }

    /// Does the query show this column, or filter by it?
    pub fn needs(&self, name: &str) -> bool {
        self.columns.iter().any(|column| column == name) || self.filters.iter().any(|filter| filter.column == name)
    }
}

impl Column {
    pub fn len(&self) -> usize {
        match self {
            Column::Numbers(numbers) => numbers.len(),
            Column::Texts(texts) => texts.len(),
        }
    }

    pub fn is_empty(&self) -> bool {
        self.len() == 0
    }

    /// These rows, in this order.
    pub fn pick(&self, rows: &[usize]) -> Column {
        match self {
            Column::Numbers(numbers) => Column::Numbers(rows.iter().map(|row| numbers[*row]).collect()),
            Column::Texts(texts) => Column::Texts(rows.iter().map(|row| texts[*row].clone()).collect()),
        }
    }

    /// The smallest and the biggest value.
    pub fn min_max(&self) -> Option<(Value, Value)> {
        match self {
            Column::Numbers(numbers) => Some(((*numbers.iter().min()?).into(), (*numbers.iter().max()?).into())),
            Column::Texts(texts) => Some((texts.iter().min()?.as_str().into(), texts.iter().max()?.as_str().into())),
        }
    }

    /// `None`: one is a number and the other a text.
    fn compare(&self, row: usize, value: &Value) -> Option<Ordering> {
        match (self, value) {
            (Column::Numbers(numbers), Value::Number(value)) => Some(numbers[row].cmp(value)),
            (Column::Texts(texts), Value::Text(value)) => Some(texts[row].cmp(value)),
            _ => None,
        }
    }

    fn append(&mut self, more: Column) {
        match (self, more) {
            (Column::Numbers(numbers), Column::Numbers(more)) => numbers.extend(more),
            (Column::Texts(texts), Column::Texts(more)) => texts.extend(more),
            _ => unreachable!("every group has the same columns"),
        }
    }
}

impl Table {
    pub fn new(columns: Vec<(&str, Column)>) -> Self {
        Self { columns: columns.into_iter().map(|(name, column)| (name.into(), column)).collect() }
    }

    pub fn rows(&self) -> usize {
        self.columns.first().map_or(0, |(_, column)| column.len())
    }

    pub fn column(&self, name: &str) -> io::Result<&Column> {
        let found = self.columns.iter().find(|(n, _)| n == name);
        found.map(|(_, column)| column).ok_or_else(|| refused(format!("there is no column {name}")))
    }

    /// These rows of all columns, in this order.
    pub fn pick(&self, rows: &[usize]) -> Table {
        Table { columns: self.columns.iter().map(|(name, column)| (name.clone(), column.pick(rows))).collect() }
    }

    /// The columns of the query, with the rows for which all filters are true.
    pub fn select(&self, query: &Query) -> io::Result<Table> {
        let mut rows: Vec<usize> = (0..self.rows()).collect();
        for filter in &query.filters {
            let column = self.column(&filter.column)?;
            rows.retain(|row| column.compare(*row, &filter.value) == Some(filter.is));
        }
        let mut answer = Table::default();
        for name in &query.columns {
            answer.columns.push((name.clone(), self.column(name)?.pick(&rows)));
        }
        Ok(answer)
    }

    /// Puts the rows of a table with the same columns behind these.
    pub fn append(&mut self, more: Table) {
        for ((_, column), (_, more)) in self.columns.iter_mut().zip(more.columns) {
            column.append(more);
        }
    }

    /// Can this table be written?
    pub fn check(&self) -> io::Result<()> {
        let mut names = BTreeSet::new();
        for (name, column) in &self.columns {
            if !names.insert(name) {
                return Err(refused(format!("there are two columns {name}")));
            }
            if column.len() != self.rows() {
                return Err(refused(format!("the column {name} has another number of rows")));
            }
            let longest = match column {
                Column::Numbers(_) => 0,
                Column::Texts(texts) => texts.iter().map(String::len).max().unwrap_or(0),
            };
            if u32::try_from(longest.max(name.len())).is_err() {
                return Err(refused(format!("a text in the column {name} is too long")));
            }
        }
        Ok(())
    }

    /// Can this query be answered? A mistake in it is an error in every version,
    /// also if no row would have been looked at.
    pub fn check_query(&self, query: &Query) -> io::Result<()> {
        if query.columns.is_empty() {
            return Err(refused("a query needs at least one column".into()));
        }
        for name in &query.columns {
            self.column(name)?;
        }
        for Filter { column, value, .. } in &query.filters {
            match (self.column(column)?, value) {
                (Column::Numbers(_), Value::Number(_)) | (Column::Texts(_), Value::Text(_)) => {}
                (Column::Numbers(_), _) => return Err(refused(format!("{column} is compared with a text"))),
                (Column::Texts(_), _) => return Err(refused(format!("{column} is compared with a number"))),
            }
        }
        Ok(())
    }
}

impl From<i64> for Value {
    fn from(number: i64) -> Self {
        Value::Number(number)
    }
}

impl From<&str> for Value {
    fn from(text: &str) -> Self {
        Value::Text(text.into())
    }
}
