//! From names to places. `prepare` looks up every table and column of a SELECT
//! once. After that a condition only says "field 3 of the row", and nothing can
//! go wrong any more while the query runs.

use std::cmp::Ordering;

use crate::sql::{Comparison, Condition, Name, Operand, Select};
use crate::{find, Kind, Row, SqlError, Table, Tables, Value};

/// A SELECT that is ready to run. With a join, a row has the fields of the first
/// table and then those of the second.
pub struct Query<'a> {
    pub table: &'a Table,
    pub join: Option<Join<'a>>,
    pub condition: Option<Condition<usize>>,
    pub order: Option<Order>,
    pub offset: usize,
    pub limit: Option<usize>,
    /// The places of the wanted columns, and what they are called.
    pub columns: Vec<usize>,
    pub names: Vec<String>,
    /// For the names of the steps.
    pub table_name: &'a str,
}

pub struct Join<'a> {
    pub table: &'a Table,
    pub name: &'a str,
    /// The fields that have to be equal: one of the first table, one of the second.
    pub left: usize,
    pub right: usize,
}

#[derive(Debug, Clone, Copy)]
pub struct Order {
    pub by: usize,
    pub down: bool,
}

impl Join<'_> {
    /// Whether two rows belong together. Two NULLs are two unknown values, not
    /// the same one.
    pub fn fits(&self, left: &Row, right: &Row) -> bool {
        let a = &left[self.left];
        let b = &right[self.right];
        compare(a, Comparison::Equal, b) == Some(true)
    }
}

impl Order {
    pub fn compare(&self, a: &Row, b: &Row) -> Ordering {
        let up = a[self.by].cmp(&b[self.by]);
        if self.down { up.reverse() } else { up }
    }
}

pub fn prepare<'a>(tables: &'a Tables, select: &'a Select) -> Result<Query<'a>, SqlError> {
    let table = find(tables, &select.table)?;
    let mut fields = Fields(Vec::new());
    fields.add(&select.table, table);

    let mut join = None;
    if let Some(with) = &select.join {
        let other = find(tables, &with.table)?;
        fields.add(&with.table, other);
        // The two sides of ON can be written in any order.
        let (a, b) = (fields.place(&with.on.0)?, fields.place(&with.on.1)?);
        let (left, right) = (a.min(b), a.max(b));
        let first = table.columns.len();
        if left >= first || right < first {
            return Err(SqlError::Refused("ON has to compare a column of each table".into()));
        }
        if fields.kind(left) != fields.kind(right) {
            return Err(SqlError::Refused("ON compares two different kinds of columns".into()));
        }
        join = Some(Join { table: other, name: &with.table, left, right: right - first });
    }

    let condition = match &select.condition {
        Some(condition) => Some(fields.look_up(condition)?),
        None => None,
    };
    let order = match &select.order {
        Some(order) => Some(Order { by: fields.place(&order.by)?, down: order.down }),
        None => None,
    };
    let columns = match select.columns.as_slice() {
        [] => (0..fields.0.len()).collect(),
        names => names.iter().map(|name| fields.place(name)).collect::<Result<Vec<_>, _>>()?,
    };
    let names = columns.iter().map(|&place| fields.0[place].column.clone()).collect();
    let (offset, limit) = (select.offset, select.limit);
    Ok(Query { table, join, condition, order, offset, limit, columns, names, table_name: &select.table })
}

struct Field {
    table: String,
    column: String,
    kind: Kind,
}

/// The fields of a row, in order.
struct Fields(Vec<Field>);

impl Fields {
    fn add(&mut self, name: &str, table: &Table) {
        for column in &table.columns {
            self.0.push(Field { table: name.into(), column: column.name.clone(), kind: column.kind });
        }
    }

    fn kind(&self, place: usize) -> Kind {
        self.0[place].kind
    }

    /// Where the column is. A name that fits two columns is an error, not a guess.
    fn place(&self, name: &Name) -> Result<usize, SqlError> {
        let fits = |field: &Field| {
            field.column == name.column && name.table.as_ref().map_or(true, |table| *table == field.table)
        };
        let mut places = (0..self.0.len()).filter(|&at| fits(&self.0[at]));
        let written = match &name.table {
            Some(table) => format!("{table}.{}", name.column),
            None => name.column.clone(),
        };
        match (places.next(), places.next()) {
            (Some(place), None) => Ok(place),
            (None, _) => Err(SqlError::ColumnNotFound(written)),
            _ => Err(SqlError::Refused(format!("{written} is in both tables: write table.{written}"))),
        }
    }

    fn look_up(&self, condition: &Condition<Name>) -> Result<Condition<usize>, SqlError> {
        let both = |a: &Condition<Name>, b: &Condition<Name>| {
            Ok::<_, SqlError>((Box::new(self.look_up(a)?), Box::new(self.look_up(b)?)))
        };
        Ok(match condition {
            Condition::Compare(left, how, right) => self.compare(left, *how, right)?,
            Condition::IsNull(operand) => Condition::IsNull(self.operand(operand)?),
            Condition::Holds(operand) => match self.operand(operand)? {
                Operand::Column(place) if self.kind(place) != Kind::Bool => {
                    return Err(SqlError::Refused(format!("{} is not true or false", self.0[place].column)));
                }
                Operand::Fixed(value) if value.kind().is_some_and(|kind| kind != Kind::Bool) => {
                    return Err(SqlError::Refused(format!("{value} is not true or false")));
                }
                operand => Condition::Holds(operand),
            },
            Condition::Not(inner) => Condition::Not(Box::new(self.look_up(inner)?)),
            Condition::And(a, b) => both(a, b).map(|(a, b)| Condition::And(a, b))?,
            Condition::Or(a, b) => both(a, b).map(|(a, b)| Condition::Or(a, b))?,
        })
    }

    /// Both sides have to be of the same kind. A value is turned into the kind of
    /// the column next to it, so `id = '42'` works.
    fn compare(
        &self,
        left: &Operand<Name>,
        how: Comparison,
        right: &Operand<Name>,
    ) -> Result<Condition<usize>, SqlError> {
        let (left, right) = match (self.operand(left)?, self.operand(right)?) {
            (Operand::Column(place), Operand::Fixed(value)) => {
                (Operand::Column(place), Operand::Fixed(self.kind(place).fit(value)?))
            }
            (Operand::Fixed(value), Operand::Column(place)) => {
                (Operand::Fixed(self.kind(place).fit(value)?), Operand::Column(place))
            }
            both => both,
        };
        let kind = |operand: &Operand<usize>| match operand {
            Operand::Column(place) => Some(self.kind(*place)),
            Operand::Fixed(value) => value.kind(),
        };
        if let (Some(a), Some(b)) = (kind(&left), kind(&right)) {
            if a != b {
                return Err(SqlError::Refused(format!("{a:?} can't be compared with {b:?}")));
            }
        }
        Ok(Condition::Compare(left, how, right))
    }

    fn operand(&self, operand: &Operand<Name>) -> Result<Operand<usize>, SqlError> {
        Ok(match operand {
            Operand::Column(name) => Operand::Column(self.place(name)?),
            Operand::Fixed(value) => Operand::Fixed(value.clone()),
        })
    }
}

impl Operand<usize> {
    fn value<'a>(&'a self, row: &'a Row) -> &'a Value {
        match self {
            Operand::Column(place) => &row[*place],
            Operand::Fixed(value) => value,
        }
    }
}

impl Condition<usize> {
    /// WHERE keeps a row only if this is true. "Unknown" is not enough.
    pub fn is_true(&self, row: &Row) -> bool {
        self.check(row) == Some(true)
    }

    /// `None` means unknown: a NULL is involved.
    fn check(&self, row: &Row) -> Option<bool> {
        match self {
            Condition::Compare(left, how, right) => compare(left.value(row), *how, right.value(row)),
            Condition::IsNull(operand) => Some(*operand.value(row) == Value::Null),
            Condition::Holds(operand) => match operand.value(row) {
                Value::Bool(yes) => Some(*yes),
                _ => None,
            },
            // NOT unknown is still unknown.
            Condition::Not(inner) => inner.check(row).map(|yes| !yes),
            Condition::And(a, b) => match (a.check(row), b.check(row)) {
                (Some(false), _) | (_, Some(false)) => Some(false),
                (Some(true), Some(true)) => Some(true),
                _ => None,
            },
            Condition::Or(a, b) => match (a.check(row), b.check(row)) {
                (Some(true), _) | (_, Some(true)) => Some(true),
                (Some(false), Some(false)) => Some(false),
                _ => None,
            },
        }
    }
}

fn compare(a: &Value, how: Comparison, b: &Value) -> Option<bool> {
    if *a == Value::Null || *b == Value::Null {
        return None;
    }
    Some(match how {
        Comparison::Equal => a == b,
        Comparison::Different => a != b,
        Comparison::Less => a < b,
        Comparison::LessOrEqual => a <= b,
        Comparison::More => a > b,
        Comparison::MoreOrEqual => a >= b,
    })
}


#[cfg(test)]
mod tests {
    use super::*;
    use crate::sql::{parse, Statement};
    use crate::Column;

    fn column(name: &str, kind: Kind) -> Column {
        Column { name: name.into(), kind }
    }

    fn tables() -> Tables {
        let people = Table::new(vec![column("id", Kind::Int), column("name", Kind::Text), column("ok", Kind::Bool)]);
        let orders = Table::new(vec![column("id", Kind::Int), column("person", Kind::Int)]);
        Tables::from([("people".to_string(), people), ("orders".to_string(), orders)])
    }

    /// The condition of `SELECT * FROM people WHERE …`, asked about one row.
    fn check(condition: &str, row: [Value; 3]) -> Result<Option<bool>, SqlError> {
        let tables = tables();
        let statements = parse(&format!("SELECT * FROM people WHERE {condition}")).unwrap();
        let Statement::Select(select) = &statements[0] else { panic!() };
        let query = prepare(&tables, select)?;
        Ok(query.condition.unwrap().check(&row.to_vec()))
    }

    fn error(sql: &str) -> SqlError {
        let tables = tables();
        let statements = parse(sql).unwrap();
        let Statement::Select(select) = &statements[0] else { panic!() };
        prepare(&tables, select).err().unwrap()
    }

    #[test]
    fn a_comparison_with_null_is_unknown() {
        let row = || [Value::Int(1), Value::Null, Value::Bool(true)];
        for (condition, answer) in [
            ("name = 'ann'", None),
            ("NOT name = 'ann'", None),
            ("name = NULL", None),
            ("name IS NULL", Some(true)),
            ("name IS NOT NULL", Some(false)),
            ("name = 'ann' AND id = 1", None),
            ("name = 'ann' AND id = 2", Some(false)),
            ("NOT (name = 'ann' AND id = 1)", None),
            ("name = 'ann' OR id = 1", Some(true)),
            ("name = 'ann' OR id = 2", None),
            ("ok", Some(true)),
            ("NOT ok", Some(false)),
        ] {
            assert_eq!(check(condition, row()).unwrap(), answer, "{condition}");
        }
    }

    #[test]
    fn a_value_gets_the_kind_of_its_column() {
        let row = || [Value::Int(42), Value::Text("5".into()), Value::Null];
        assert_eq!(check("id = '42'", row()).unwrap(), Some(true));
        assert_eq!(check("5 = name", row()).unwrap(), Some(true));
        for condition in ["id = 'many'", "id = name", "id = true", "id", "1 = 'a'"] {
            assert!(matches!(check(condition, row()), Err(SqlError::Refused(_))), "{condition}");
        }
    }

    #[test]
    fn names_have_to_be_clear() {
        assert_eq!(error("SELECT ghost FROM people"), SqlError::ColumnNotFound("ghost".into()));
        assert_eq!(error("SELECT * FROM ghosts"), SqlError::TableNotFound("ghosts".into()));
        let both = "SELECT id FROM people JOIN orders ON people.id = person";
        assert!(matches!(error(both), SqlError::Refused(why) if why.contains("both tables")));
        let one_side = "SELECT * FROM people JOIN orders ON orders.id = person";
        assert!(matches!(error(one_side), SqlError::Refused(_)));
    }

    #[test]
    fn the_sides_of_on_can_be_swapped() {
        let tables = tables();
        for on in ["people.id = person", "person = people.id"] {
            let statements = parse(&format!("SELECT * FROM people JOIN orders ON {on}")).unwrap();
            let Statement::Select(select) = &statements[0] else { panic!() };
            let join = prepare(&tables, select).unwrap().join.unwrap();
            assert_eq!((join.left, join.right), (0, 1), "{on}");
        }
    }
}
