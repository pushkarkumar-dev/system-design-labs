//! From text to a pattern. The language is a small part of Cypher:
//!
//! ```text
//! MATCH (a:Person {name: "Alice"}) RETURN a
//! MATCH (a:Person)-[:KNOWS*1..3]->(b:Person) WHERE a.name = $name RETURN DISTINCT b.name
//! ```
//!
//! One node, or two nodes with edges between them. Edges are followed only in their
//! own direction. `*1..3` means 1 to 3 edges in a row, `*2` exactly 2, `*` any number.
//! Conditions are always `=`, joined by AND. `$name` stands for a parameter.
//! What the parser doesn't understand is an error and never left out.

use crate::{Edge, Node, Properties, Result, Value};

#[derive(Debug, Clone, PartialEq)]
pub struct Query {
    pub start: NodePattern,
    /// The edges and the node at their end, if the pattern has them.
    pub hops: Option<Hops>,
    pub columns: Vec<Column>,
    /// Leave out rows that are there already.
    pub distinct: bool,
}

/// `(a:Person {name: "Alice"})`. The conditions of WHERE are put in here too.
#[derive(Debug, Clone, Default, PartialEq)]
pub struct NodePattern {
    pub name: String,
    pub label: Option<String>,
    pub wanted: Vec<(String, Value)>,
}

/// `-[:KNOWS*1..3]->(b)`
#[derive(Debug, Clone, PartialEq)]
pub struct Hops {
    pub kind: Option<String>,
    pub min: usize,
    pub max: usize,
    pub end: NodePattern,
}

#[derive(Debug, Clone, PartialEq)]
pub struct Column {
    /// What the column is called: `b.name`
    pub title: String,
    /// Whether it is about the node at the end.
    pub of_end: bool,
    /// `None`: the whole node.
    pub property: Option<String>,
}

impl Hops {
    /// Whether these hops may use the edge. The end is checked separately.
    pub fn fit(&self, edge: &Edge) -> bool {
        self.kind.as_ref().is_none_or(|kind| *kind == edge.kind)
    }
}

impl NodePattern {
    pub fn fits(&self, node: &Node) -> bool {
        let label = self.label.as_ref().is_none_or(|label| node.labels.contains(label));
        label && self.wanted.iter().all(|(name, value)| node.properties.get(name) == Some(value))
    }
}

pub fn parse(text: &str, parameters: &Properties) -> Result<Query> {
    let mut parser = Parser { tokens: tokens(text, parameters)?, at: 0 };
    let query = parser.query()?;
    match parser.tokens.get(parser.at) {
        None => Ok(query),
        Some(token) => Err(format!("did not expect {token} after the end")),
    }
}

#[derive(Debug, Clone, PartialEq)]
enum Token {
    Word(String),
    Value(Value),
    Sign(&'static str),
}

/// The longer ones first, so that `..` is not read as two points.
const SIGNS: [&str; 13] = ["-->", "]->", "-[", "..", "(", ")", "{", "}", ",", ":", "=", ".", "*"];

fn tokens(text: &str, parameters: &Properties) -> Result<Vec<Token>> {
    let mut tokens = Vec::new();
    let mut rest = text.trim_start();
    while let Some(first) = rest.chars().next() {
        let (token, length) = if let Some(sign) = SIGNS.iter().find(|sign| rest.starts_with(**sign)) {
            (Token::Sign(sign), sign.len())
        } else if first == '"' || first == '\'' {
            let (text, length) = quoted(rest, first)?;
            (Token::Value(Value::Text(text)), length)
        } else if first.is_ascii_digit() || first == '-' {
            let (number, length) = number(rest)?;
            (Token::Value(number), length)
        } else if first == '$' {
            let name = word(&rest[1..]);
            let value = parameters.get(name).ok_or(format!("the parameter ${name} is missing"))?;
            (Token::Value(value.clone()), 1 + name.len())
        } else if !word(rest).is_empty() {
            (Token::Word(word(rest).to_string()), word(rest).len())
        } else {
            return Err(format!("did not expect {first:?}"));
        };
        tokens.push(token);
        rest = rest[length..].trim_start();
    }
    Ok(tokens)
}

/// The letters, digits and `_` at the start of the text.
fn word(text: &str) -> &str {
    let end = text.find(|c: char| !c.is_alphanumeric() && c != '_');
    &text[..end.unwrap_or(text.len())]
}

/// A text in quotes and its length with them. After `\` a quote is a normal letter.
fn quoted(text: &str, quote: char) -> Result<(String, usize)> {
    let mut found = String::new();
    let mut letters = text.char_indices().skip(1);
    while let Some((at, letter)) = letters.next() {
        match letter {
            '\\' => found.extend(letters.next().map(|(_, letter)| letter)),
            _ if letter == quote => return Ok((found, at + 1)),
            _ => found.push(letter),
        }
    }
    Err(format!("the text {found:?} has no quote at its end"))
}

/// `12`, `-3` or `0.5`. In `1..3` the number is only the 1.
fn number(text: &str) -> Result<(Value, usize)> {
    let digits = |from: usize| text[from..].bytes().take_while(u8::is_ascii_digit).count();
    let mut end = usize::from(text.starts_with('-'));
    end += digits(end);
    let whole = text[..end].parse().map(Value::Int).map_err(|_| format!("{:?} is not a number", &text[..end]));
    if !text[end..].starts_with('.') || digits(end + 1) == 0 {
        return Ok((whole?, end));
    }
    end += 1 + digits(end + 1);
    let number = text[..end].parse().map(Value::Float).map_err(|_| format!("{:?} is not a number", &text[..end]));
    Ok((number?, end))
}

struct Parser {
    tokens: Vec<Token>,
    at: usize,
}

impl Parser {
    fn query(&mut self) -> Result<Query> {
        self.need_word("MATCH")?;
        let mut start = self.node()?;
        let mut hops = None;
        if self.eat("-->") {
            hops = Some(Hops { kind: None, min: 1, max: 1, end: self.node()? });
        } else if self.eat("-[") {
            hops = Some(self.hops()?);
        }
        let end = hops.as_mut().map(|hops| &mut hops.end);
        if end.as_ref().is_some_and(|end| !end.name.is_empty() && end.name == start.name) {
            return Err(format!("two nodes are called {}", start.name));
        }
        let mut nodes: Vec<&mut NodePattern> = [Some(&mut start), end].into_iter().flatten().collect();

        if self.eat_word("WHERE") {
            loop {
                let node = self.known_name(&nodes)?;
                self.need(".")?;
                let property = self.name()?;
                self.need("=")?;
                nodes[node].wanted.push((property, self.value()?));
                if !self.eat_word("AND") {
                    break;
                }
            }
        }
        self.need_word("RETURN")?;
        let distinct = self.eat_word("DISTINCT");
        let mut columns = Vec::new();
        loop {
            let node = self.known_name(&nodes)?;
            let property = if self.eat(".") { Some(self.name()?) } else { None };
            let name = &nodes[node].name;
            let title = property.as_ref().map_or(name.clone(), |property| format!("{name}.{property}"));
            columns.push(Column { title, of_end: node == 1, property });
            if !self.eat(",") {
                break;
            }
        }
        Ok(Query { start, hops, columns, distinct })
    }

    /// `(a:Person {name: "Alice"})`, where every part can be missing.
    fn node(&mut self) -> Result<NodePattern> {
        self.need("(")?;
        let mut node = NodePattern::default();
        if let Some(Token::Word(_)) = self.tokens.get(self.at) {
            node.name = self.name()?;
        }
        if self.eat(":") {
            node.label = Some(self.name()?);
        }
        if self.eat("{") {
            loop {
                let property = self.name()?;
                self.need(":")?;
                node.wanted.push((property, self.value()?));
                if !self.eat(",") {
                    break;
                }
            }
            self.need("}")?;
        }
        self.need(")")?;
        Ok(node)
    }

    /// `:KNOWS*1..3]->(b)`, where the kind and the numbers can be missing.
    fn hops(&mut self) -> Result<Hops> {
        if let Some(Token::Word(_)) = self.tokens.get(self.at) {
            self.name()?; // The edge has a name, but nothing can be asked about it.
        }
        let kind = if self.eat(":") { Some(self.name()?) } else { None };
        let (mut min, mut max) = (1, 1);
        if self.eat("*") {
            let from = self.count()?;
            let range = self.eat("..");
            let to = if range { self.count()? } else { from };
            min = from.unwrap_or(1);
            max = to.unwrap_or(usize::MAX);
            if min > max {
                return Err(format!("*{min}..{max} has the numbers in the wrong order"));
            }
        }
        self.need("]->")?;
        Ok(Hops { kind, min, max, end: self.node()? })
    }

    /// A number of edges, if there is one here.
    fn count(&mut self) -> Result<Option<usize>> {
        let Some(Token::Value(Value::Int(count))) = self.tokens.get(self.at) else { return Ok(None) };
        self.at += 1;
        usize::try_from(*count).map(Some).map_err(|_| format!("{count} is not a number of edges"))
    }

    /// The name of a node in the pattern. Returns 0 for the start and 1 for the end.
    fn known_name(&mut self, nodes: &[&mut NodePattern]) -> Result<usize> {
        let name = self.name()?;
        nodes.iter().position(|node| node.name == name).ok_or(format!("no node is called {name}"))
    }

    fn name(&mut self) -> Result<String> {
        match self.next()? {
            Token::Word(name) => Ok(name),
            token => Err(format!("expected a name, but got {token}")),
        }
    }

    fn value(&mut self) -> Result<Value> {
        match self.next()? {
            Token::Value(value) => Ok(value),
            Token::Word(word) if word == "true" || word == "false" => Ok(Value::Bool(word == "true")),
            token => Err(format!("expected a value, but got {token}")),
        }
    }

    fn need(&mut self, sign: &'static str) -> Result<()> {
        match self.next()? {
            Token::Sign(found) if found == sign => Ok(()),
            token => Err(format!("expected {sign} but got {token}")),
        }
    }

    fn need_word(&mut self, word: &str) -> Result<()> {
        if self.eat_word(word) {
            return Ok(());
        }
        Err(format!("expected {word} but got {}", self.next()?))
    }

    fn eat(&mut self, sign: &'static str) -> bool {
        let found = self.tokens.get(self.at) == Some(&Token::Sign(sign));
        self.at += usize::from(found);
        found
    }

    /// Words like MATCH can be written with small letters too.
    fn eat_word(&mut self, word: &str) -> bool {
        let found = matches!(self.tokens.get(self.at), Some(Token::Word(w)) if w.eq_ignore_ascii_case(word));
        self.at += usize::from(found);
        found
    }

    fn next(&mut self) -> Result<Token> {
        let token = self.tokens.get(self.at).cloned().ok_or("the query ends too early")?;
        self.at += 1;
        Ok(token)
    }
}

impl std::fmt::Display for Token {
    fn fmt(&self, f: &mut std::fmt::Formatter) -> std::fmt::Result {
        match self {
            Token::Word(word) => f.write_str(word),
            Token::Value(value) => f.write_str(&value.key()),
            Token::Sign(sign) => f.write_str(sign),
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn query(text: &str) -> Query {
        parse(text, &Properties::new()).unwrap_or_else(|error| panic!("{text}: {error}"))
    }

    fn error(text: &str) -> String {
        parse(text, &Properties::new()).unwrap_err()
    }

    fn hops(text: &str) -> (usize, usize) {
        let hops = query(&format!("MATCH (a)-[:KNOWS{text}]->(b) RETURN b")).hops.unwrap();
        (hops.min, hops.max)
    }

    #[test]
    fn a_node_with_label_and_property() {
        let query = query(r#"MATCH (n:Person {name: "Alice", age: 30}) RETURN n"#);
        assert_eq!(query.start.name, "n");
        assert_eq!(query.start.label.as_deref(), Some("Person"));
        assert_eq!(query.start.wanted, [("name".into(), "Alice".into()), ("age".into(), 30.into())]);
        assert_eq!(query.hops, None);
        assert_eq!(query.columns, [Column { title: "n".into(), of_end: false, property: None }]);
    }

    #[test]
    fn where_is_the_same_as_a_property_in_the_pattern() {
        let short = query(r#"MATCH (n:Person {name: "Alice", age: 30}) RETURN n"#);
        assert_eq!(query(r#"match (n:Person) where n.name = "Alice" and n.age = 30 return n"#), short);
    }

    #[test]
    fn two_nodes_and_the_columns() {
        let query = query("MATCH (n:Person)-[r:KNOWS]->(m:Movie) WHERE m.year = 1999 RETURN DISTINCT n, m.title");
        let hops = query.hops.unwrap();
        assert_eq!((hops.kind.as_deref(), hops.min, hops.max), (Some("KNOWS"), 1, 1));
        assert_eq!(hops.end.label.as_deref(), Some("Movie"));
        assert_eq!(hops.end.wanted, [("year".into(), 1999.into())]);
        assert!(query.distinct);
        let titles: Vec<_> = query.columns.iter().map(|c| (c.title.as_str(), c.of_end)).collect();
        assert_eq!(titles, [("n", false), ("m.title", true)]);
    }

    /// `*1..3` was an error in the old version.
    #[test]
    fn the_number_of_hops() {
        assert_eq!(hops(""), (1, 1));
        assert_eq!(hops("*1..3"), (1, 3));
        assert_eq!(hops("*2"), (2, 2));
        assert_eq!(hops("*..3"), (1, 3));
        assert_eq!(hops("*2.."), (2, usize::MAX));
        assert_eq!(hops("*"), (1, usize::MAX));
        assert_eq!(hops("*0..1"), (0, 1));
        assert_eq!(query("MATCH (a)-->(b) RETURN b").hops.unwrap().kind, None);
    }

    #[test]
    fn values() {
        let query = query(r#"MATCH (n {a: -3, b: 0.5, c: true, d: 'it\'s', e: "é ü"}) RETURN n"#);
        let values: Vec<Value> = query.start.wanted.into_iter().map(|(_, value)| value).collect();
        assert_eq!(values, [(-3).into(), 0.5.into(), Value::Bool(true), "it's".into(), "é ü".into()]);
    }

    /// A parameter is always one value, whatever is in it.
    #[test]
    fn a_parameter_is_never_read_as_part_of_the_query() {
        let trick = r#"x"}) RETURN n"#;
        let text = "MATCH (n {name: $name}) RETURN n";
        let query = parse(text, &crate::properties([("name", trick)])).unwrap();
        assert_eq!(query.start.wanted, [("name".into(), trick.into())]);
        assert_eq!(error(text), "the parameter $name is missing");
    }

    #[test]
    fn mistakes_are_errors() {
        assert_eq!(error("MATCH (n:Person RETURN n"), "expected ) but got RETURN");
        assert_eq!(error("MATCH (n:Person) RETURN m"), "no node is called m");
        assert_eq!(error("MATCH (n:Person) WHERE m.name = 1 RETURN n"), "no node is called m");
        assert_eq!(error("MATCH (n:Person) WHERE n.age > 30 RETURN n"), "did not expect '>'");
        assert_eq!(error("MATCH (n)-[:KNOWS]->(n) RETURN n"), "two nodes are called n");
        assert_eq!(error("MATCH (n) RETURN n LIMIT 3"), "did not expect LIMIT after the end");
        assert_eq!(error("MATCH (n)-[:KNOWS*3..1]->(m) RETURN n"), "*3..1 has the numbers in the wrong order");
        assert_eq!(error("MATCH (n)"), "the query ends too early");
        assert!(error(r#"MATCH (n {name: "Alice}) RETURN n"#).contains("no quote"));
        assert!(parse("", &Properties::new()).is_err());
    }
}
