use serde::{Deserialize, Serialize};

use crate::lambda::Lambda;
use crate::literal::Literal;

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub enum DeBruijn {
    BVar(usize),
    FVar(String),
    Abs(Box<Self>),
    App(Box<Self>, Box<Self>),
    Primitive(Literal),
}

impl DeBruijn {
    #[must_use]
    pub fn first_free_var(&self) -> Option<&str> {
        match self {
            Self::BVar(_) | Self::Primitive(_) => None,
            Self::FVar(name) => Some(name.as_str()),
            Self::Abs(body) => body.first_free_var(),
            Self::App(lhs, rhs) => lhs.first_free_var().or_else(|| rhs.first_free_var()),
        }
    }
}

impl From<Lambda> for DeBruijn {
    fn from(expr: Lambda) -> Self {
        fn convert(expr: Lambda, scope: &mut Vec<String>) -> DeBruijn {
            match expr {
                Lambda::Var(name) => scope
                    .iter()
                    .rev()
                    .position(|n| n == &name)
                    .map_or(DeBruijn::FVar(name), DeBruijn::BVar),
                Lambda::Abs(arg, body) => {
                    scope.push(arg);
                    let body_de_bruijn = convert(*body, scope);
                    scope.pop();
                    DeBruijn::Abs(Box::new(body_de_bruijn))
                }
                Lambda::App(lhs, rhs) => DeBruijn::App(
                    Box::new(convert(*lhs, scope)),
                    Box::new(convert(*rhs, scope)),
                ),
                Lambda::Primitive(p) => DeBruijn::Primitive(p),
            }
        }
        convert(expr, &mut Vec::new())
    }
}
