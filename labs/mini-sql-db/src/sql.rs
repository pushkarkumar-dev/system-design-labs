//! From text to statements, in two steps: `tokens` cuts the text into words,
//! numbers and signs, and the parser reads them from left to right.
//!
//!   SELECT * | name, table.name FROM table
//!          [JOIN table ON name = name] [WHERE condition]
//!          [ORDER BY name [DESC]] [LIMIT n] [OFFSET n]
//!   INSERT INTO table [(name, …)] VALUES (value, …), …
//!   CREATE TABLE table (name INT | TEXT | BOOL, …)
//!   CREATE INDEX [name] ON table (name)
//!   BEGIN | COMMIT | ROLLBACK
//!
//!   condition: a = b, <>, <, >, <=, >=, a IS [NOT] NULL, NOT, AND, OR, ( … )

use crate::{Column, Kind, Row, SqlError, Value};

type Result<T> = std::result::Result<T, SqlError>;

#[derive(Debug, Clone, PartialEq)]
pub enum Statement {
    Select(Select),
    Insert { table: String, columns: Vec<String>, rows: Vec<Row> },
    CreateTable { name: String, columns: Vec<Column> },
    CreateIndex { table: String, column: String },
    Begin,
    Commit,
    Rollback,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Select {
    /// Empty means `*`.
    pub columns: Vec<Name>,
    pub table: String,
    pub join: Option<Join>,
    pub condition: Option<Condition<Name>>,
    pub order: Option<Order>,
    pub limit: Option<usize>,
    pub offset: usize,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Join {
    pub table: String,
    pub on: (Name, Name),
}

#[derive(Debug, Clone, PartialEq)]
pub struct Order {
    pub by: Name,
    pub down: bool,
}

/// A column, as somebody wrote it: `price` or `products.price`.
#[derive(Debug, Clone, PartialEq)]
pub struct Name {
    pub table: Option<String>,
    pub column: String,
}

/// `C` is how a column is written: a [`Name`] here, its place in the row later.
#[derive(Debug, Clone, PartialEq)]
pub enum Condition<C> {
    Compare(Operand<C>, Comparison, Operand<C>),
    IsNull(Operand<C>),
    /// A column of kind BOOL, or TRUE and FALSE.
    Holds(Operand<C>),
    Not(Box<Condition<C>>),
    And(Box<Condition<C>>, Box<Condition<C>>),
    Or(Box<Condition<C>>, Box<Condition<C>>),
}

#[derive(Debug, Clone, PartialEq)]
pub enum Operand<C> {
    Column(C),
    Fixed(Value),
}

#[derive(Debug, Clone, Copy, PartialEq)]
pub enum Comparison {
    Equal,
    Different,
    Less,
    LessOrEqual,
    More,
    MoreOrEqual,
}

#[derive(Debug, Clone, PartialEq)]
enum Token {
    /// A name or a keyword, in small letters.
    Word(String),
    Number(i64),
    Text(String),
    Sign(&'static str),
    End,
}

const SIGNS: [&str; 13] = ["<=", ">=", "<>", "!=", "<", ">", "=", "(", ")", ",", ".", ";", "*"];

/// Words that can't be the name of a table or a column.
const RESERVED: &[&str] = &[
    "select", "from", "join", "inner", "on", "where", "order", "by", "desc", "asc", "limit", "offset",
    "insert", "into", "values", "create", "table", "index", "and", "or", "not", "is", "null", "true",
    "false",
];

fn syntax<T>(why: String) -> Result<T> {
    Err(SqlError::Syntax(why))
}

fn tokens(sql: &str) -> Result<Vec<Token>> {
    let mut found = Vec::new();
    let mut rest = sql.trim_start();
    while let Some(first) = rest.chars().next() {
        let after_first = &rest[first.len_utf8()..];
        if rest.starts_with("--") {
            rest = rest.split_once('\n').map_or("", |(_, next_line)| next_line);
        } else if first.is_alphabetic() || first == '_' {
            let end = rest.find(|c: char| !c.is_alphanumeric() && c != '_').unwrap_or(rest.len());
            found.push(Token::Word(rest[..end].to_lowercase()));
            rest = &rest[end..];
        } else if first.is_ascii_digit() || (first == '-' && after_first.starts_with(|c: char| c.is_ascii_digit())) {
            let end = after_first.find(|c: char| !c.is_ascii_digit()).map_or(rest.len(), |at| at + 1);
            let Ok(number) = rest[..end].parse() else { return syntax(format!("{} is too big", &rest[..end])) };
            found.push(Token::Number(number));
            rest = &rest[end..];
        } else if first == '\'' {
            let (text, after) = quoted(after_first)?;
            found.push(Token::Text(text));
            rest = after;
        } else if let Some(sign) = SIGNS.iter().find(|sign| rest.starts_with(**sign)) {
            found.push(Token::Sign(sign));
            rest = &rest[sign.len()..];
        } else {
            return syntax(format!("{first:?} is not expected here"));
        }
        rest = rest.trim_start();
    }
    Ok(found)
}

/// The text up to the closing quote. Two quotes in a row stand for one: 'it''s'.
fn quoted(rest: &str) -> Result<(String, &str)> {
    let Some((text, after)) = rest.split_once('\'') else { return syntax("a text has no end".into()) };
    if let Some(more) = after.strip_prefix('\'') {
        let (tail, after) = quoted(more)?;
        return Ok((format!("{text}'{tail}"), after));
    }
    Ok((text.to_string(), after))
}

/// Reads one or more statements, separated by `;`.
pub fn parse(sql: &str) -> Result<Vec<Statement>> {
    let mut parser = Parser { tokens: tokens(sql)?, at: 0 };
    let mut statements = Vec::new();
    loop {
        while parser.sign(";") {}
        if *parser.next() == Token::End {
            return Ok(statements);
        }
        statements.push(parser.statement()?);
        if *parser.next() != Token::End {
            parser.need_sign(";")?;
        }
    }
}

struct Parser {
    tokens: Vec<Token>,
    at: usize,
}

impl Parser {
    fn next(&self) -> &Token {
        self.tokens.get(self.at).unwrap_or(&Token::End)
    }

    /// Moves on if the next token is this one.
    fn take(&mut self, token: Token) -> bool {
        let same = *self.next() == token;
        self.at += usize::from(same);
        same
    }

    fn word(&mut self, word: &str) -> bool {
        self.take(Token::Word(word.to_string()))
    }

    fn sign(&mut self, sign: &'static str) -> bool {
        self.take(Token::Sign(sign))
    }

    fn need_word(&mut self, word: &str) -> Result<()> {
        if self.word(word) { Ok(()) } else { self.expected(&word.to_uppercase()) }
    }

    fn need_sign(&mut self, sign: &'static str) -> Result<()> {
        if self.sign(sign) { Ok(()) } else { self.expected(sign) }
    }

    fn expected<T>(&self, what: &str) -> Result<T> {
        let got = match self.next() {
            Token::Word(word) => word.clone(),
            Token::Number(n) => n.to_string(),
            Token::Text(text) => format!("'{text}'"),
            Token::Sign(sign) => sign.to_string(),
            Token::End => "the end".to_string(),
        };
        syntax(format!("expected {what}, got {got}"))
    }

    fn statement(&mut self) -> Result<Statement> {
        if self.word("select") {
            return self.select().map(Statement::Select);
        }
        if self.word("insert") {
            return self.insert();
        }
        if self.word("create") {
            return if self.word("table") { self.create_table() } else { self.create_index() };
        }
        for (word, statement) in
            [("begin", Statement::Begin), ("commit", Statement::Commit), ("rollback", Statement::Rollback)]
        {
            if self.word(word) {
                return Ok(statement);
            }
        }
        self.expected("a statement")
    }

    fn select(&mut self) -> Result<Select> {
        let columns = if self.sign("*") { Vec::new() } else { self.list(Self::column)? };
        self.need_word("from")?;
        let table = self.name()?;
        let inner = self.word("inner");
        let join = if self.word("join") {
            let table = self.name()?;
            self.need_word("on")?;
            let left = self.column()?;
            self.need_sign("=")?;
            Some(Join { table, on: (left, self.column()?) })
        } else if inner {
            return self.expected("JOIN");
        } else {
            None
        };
        let condition = if self.word("where") { Some(self.condition()?) } else { None };
        let order = if self.word("order") {
            self.need_word("by")?;
            let by = self.column()?;
            let down = self.word("desc");
            if !down {
                self.word("asc");
            }
            Some(Order { by, down })
        } else {
            None
        };
        let limit = if self.word("limit") { Some(self.count()?) } else { None };
        let offset = if self.word("offset") { self.count()? } else { 0 };
        Ok(Select { columns, table, join, condition, order, limit, offset })
    }

    fn insert(&mut self) -> Result<Statement> {
        self.need_word("into")?;
        let table = self.name()?;
        let columns = if *self.next() == Token::Sign("(") { self.in_brackets(Self::name)? } else { Vec::new() };
        self.need_word("values")?;
        let rows = self.list(|parser| parser.in_brackets(Self::value))?;
        Ok(Statement::Insert { table, columns, rows })
    }

    fn create_table(&mut self) -> Result<Statement> {
        let name = self.name()?;
        let columns = self.in_brackets(|parser| {
            let name = parser.name()?;
            let kind = [("int", Kind::Int), ("text", Kind::Text), ("bool", Kind::Bool)]
                .into_iter()
                .find(|(word, _)| parser.word(word));
            match kind {
                Some((_, kind)) => Ok(Column { name, kind }),
                None => parser.expected("INT, TEXT or BOOL"),
            }
        })?;
        Ok(Statement::CreateTable { name, columns })
    }

    /// The name of an index is allowed but not used: a column has at most one.
    fn create_index(&mut self) -> Result<Statement> {
        self.need_word("index")?;
        if !self.word("on") {
            self.name()?;
            self.need_word("on")?;
        }
        let table = self.name()?;
        self.need_sign("(")?;
        let column = self.name()?;
        self.need_sign(")")?;
        Ok(Statement::CreateIndex { table, column })
    }

    /// OR binds weaker than AND, AND weaker than NOT.
    fn condition(&mut self) -> Result<Condition<Name>> {
        let mut left = self.all_of()?;
        while self.word("or") {
            left = Condition::Or(Box::new(left), Box::new(self.all_of()?));
        }
        Ok(left)
    }

    fn all_of(&mut self) -> Result<Condition<Name>> {
        let mut left = self.one()?;
        while self.word("and") {
            left = Condition::And(Box::new(left), Box::new(self.one()?));
        }
        Ok(left)
    }

    fn one(&mut self) -> Result<Condition<Name>> {
        if self.word("not") {
            return Ok(Condition::Not(Box::new(self.one()?)));
        }
        if self.sign("(") {
            let inside = self.condition()?;
            self.need_sign(")")?;
            return Ok(inside);
        }
        let left = self.operand()?;
        if self.word("is") {
            let not = self.word("not");
            self.need_word("null")?;
            let is_null = Condition::IsNull(left);
            return Ok(if not { Condition::Not(Box::new(is_null)) } else { is_null });
        }
        for (sign, comparison) in [
            ("=", Comparison::Equal),
            ("<>", Comparison::Different),
            ("!=", Comparison::Different),
            ("<", Comparison::Less),
            ("<=", Comparison::LessOrEqual),
            (">", Comparison::More),
            (">=", Comparison::MoreOrEqual),
        ] {
            if self.sign(sign) {
                return Ok(Condition::Compare(left, comparison, self.operand()?));
            }
        }
        Ok(Condition::Holds(left))
    }

    fn operand(&mut self) -> Result<Operand<Name>> {
        match self.next() {
            Token::Word(word) if !["null", "true", "false"].contains(&word.as_str()) => {
                self.column().map(Operand::Column)
            }
            _ => self.value().map(Operand::Fixed),
        }
    }

    fn value(&mut self) -> Result<Value> {
        let value = match self.next() {
            Token::Number(n) => Value::Int(*n),
            Token::Text(text) => Value::Text(text.clone()),
            Token::Word(word) if word == "null" => Value::Null,
            Token::Word(word) if word == "true" => Value::Bool(true),
            Token::Word(word) if word == "false" => Value::Bool(false),
            _ => return self.expected("a value"),
        };
        self.at += 1;
        Ok(value)
    }

    fn count(&mut self) -> Result<usize> {
        match self.next() {
            Token::Number(n) if *n >= 0 => {
                let count = *n as usize;
                self.at += 1;
                Ok(count)
            }
            _ => self.expected("a number from 0 up"),
        }
    }

    fn name(&mut self) -> Result<String> {
        match self.next() {
            Token::Word(word) if !RESERVED.contains(&word.as_str()) => {
                let name = word.clone();
                self.at += 1;
                Ok(name)
            }
            _ => self.expected("a name"),
        }
    }

    fn column(&mut self) -> Result<Name> {
        let first = self.name()?;
        if self.sign(".") {
            return Ok(Name { table: Some(first), column: self.name()? });
        }
        Ok(Name { table: None, column: first })
    }

    /// One or more, separated by commas.
    fn list<T>(&mut self, one: impl Fn(&mut Self) -> Result<T>) -> Result<Vec<T>> {
        let mut found = vec![one(self)?];
        while self.sign(",") {
            found.push(one(self)?);
        }
        Ok(found)
    }

    fn in_brackets<T>(&mut self, one: impl Fn(&mut Self) -> Result<T>) -> Result<Vec<T>> {
        self.need_sign("(")?;
        let found = self.list(one)?;
        self.need_sign(")")?;
        Ok(found)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn one(sql: &str) -> Statement {
        parse(sql).unwrap().remove(0)
    }

    fn select(sql: &str) -> Select {
        match one(sql) {
            Statement::Select(select) => select,
            other => panic!("{other:?}"),
        }
    }

    fn name(column: &str) -> Name {
        Name { table: None, column: column.into() }
    }

    #[test]
    fn a_select_with_everything() {
        let select = select(
            "SELECT Name, o.price FROM users INNER JOIN o ON users.id = o.uid \
             WHERE price >= 5 ORDER BY price DESC LIMIT 5 OFFSET 10",
        );
        assert_eq!(select.columns, [name("name"), Name { table: Some("o".into()), column: "price".into() }]);
        assert_eq!(select.table, "users");
        assert_eq!(select.join.unwrap().table, "o");
        assert!(select.condition.is_some());
        assert_eq!(select.order, Some(Order { by: name("price"), down: true }));
        assert_eq!((select.limit, select.offset), (Some(5), 10));
    }

    #[test]
    fn texts_numbers_and_comments() {
        let Statement::Insert { rows, .. } = one("INSERT INTO t VALUES ('it''s', '', -5, NULL, false) -- done") else {
            panic!()
        };
        let text = |t: &str| Value::Text(t.into());
        assert_eq!(rows, [[text("it's"), text(""), Value::Int(-5), Value::Null, Value::Bool(false)]]);
    }

    #[test]
    fn and_binds_stronger_than_or() {
        let with = select("SELECT * FROM t WHERE a = 1 OR b = 2 AND c = 3");
        let brackets = select("SELECT * FROM t WHERE a = 1 OR (b = 2 AND c = 3)");
        assert_eq!(with, brackets);
        assert_ne!(with, select("SELECT * FROM t WHERE (a = 1 OR b = 2) AND c = 3"));
    }

    #[test]
    fn create_table_and_index() {
        let Statement::CreateTable { name, columns } = one("CREATE TABLE p (id INT, name TEXT, sold BOOL)") else {
            panic!()
        };
        assert_eq!((name.as_str(), columns.len()), ("p", 3));
        let index = Statement::CreateIndex { table: "p".into(), column: "id".into() };
        assert_eq!(one("CREATE INDEX by_id ON p (id)"), index);
        assert_eq!(one("CREATE INDEX ON p (id)"), index);
    }

    #[test]
    fn several_statements() {
        assert_eq!(parse("BEGIN; ROLLBACK;").unwrap(), [Statement::Begin, Statement::Rollback]);
        assert_eq!(parse(" ; ").unwrap(), []);
    }

    #[test]
    fn mistakes_are_errors() {
        for sql in [
            "SELECT * FROM t LIMIT -5",
            "SELECT FROM t",
            "SELECT * FROM t WHERE",
            "SELECT * FROM t WHERE a = 1 b",
            "SELECT * FROM t INNER WHERE a = 1",
            "INSERT INTO t VALUES (1",
            "INSERT INTO t VALUES ('no end)",
            "CREATE TABLE t (id FLOAT)",
            "DELETE FROM t",
            "SELECT * FROM t WHERE a = 99999999999999999999",
            "SELECT 5 € FROM t",
        ] {
            assert!(matches!(parse(sql), Err(SqlError::Syntax(_))), "{sql}");
        }
    }
}
