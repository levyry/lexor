use lexor_core::{Literal, combinator::Combinator, de_bruijn::DeBruijn};

use crate::ConversionError;

pub const MAX_NAIVE_NODES: usize = 100_000;

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Atom {
    S,
    K,
    I,
    Prim(Literal),
}

impl Atom {
    const fn into_combinator(self) -> Combinator {
        match self {
            Self::S => Combinator::S,
            Self::K => Combinator::K,
            Self::I => Combinator::I,
            Self::Prim(lit) => Combinator::Primitive(lit),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq)]
enum BracketTerm {
    BVar(usize),
    Atom(Atom),
    App(Box<Self>, Box<Self>),
}

type SizedTerm = (BracketTerm, usize);

pub fn compile(deb: &DeBruijn) -> Result<Combinator, ConversionError> {
    compile_with_limit(deb, MAX_NAIVE_NODES)
}

pub fn compile_with_limit(deb: &DeBruijn, limit: usize) -> Result<Combinator, ConversionError> {
    let (term, _) = compile_expr(deb, limit)?;
    into_combinator(term)
}

const fn leaf(term: BracketTerm) -> SizedTerm {
    (term, 1)
}

fn mk_app(lhs: SizedTerm, rhs: SizedTerm, limit: usize) -> Result<SizedTerm, ConversionError> {
    let size = lhs.1.saturating_add(rhs.1).saturating_add(1);
    if size > limit {
        return Err(ConversionError::OutputTooLarge { limit });
    }
    Ok((BracketTerm::App(Box::new(lhs.0), Box::new(rhs.0)), size))
}

fn compile_expr(deb: &DeBruijn, limit: usize) -> Result<SizedTerm, ConversionError> {
    if limit == 0 {
        return Err(ConversionError::OutputTooLarge { limit });
    }

    match deb {
        DeBruijn::BVar(idx) => Ok(leaf(BracketTerm::BVar(*idx))),
        DeBruijn::FVar(name) => Err(ConversionError::FreeVariable(name.clone())),
        DeBruijn::Primitive(lit) => Ok(leaf(BracketTerm::Atom(Atom::Prim(*lit)))),
        DeBruijn::App(lhs, rhs) => {
            let l = compile_expr(lhs, limit)?;
            let r = compile_expr(rhs, limit)?;
            mk_app(l, r, limit)
        }
        DeBruijn::Abs(body) => {
            let compiled_body = compile_expr(body, limit)?;
            abstract_var(compiled_body.0, limit)
        }
    }
}

fn abstract_var(term: BracketTerm, limit: usize) -> Result<SizedTerm, ConversionError> {
    match term {
        BracketTerm::BVar(0) => Ok(leaf(BracketTerm::Atom(Atom::I))),
        BracketTerm::BVar(idx) => mk_app(
            leaf(BracketTerm::Atom(Atom::K)),
            leaf(BracketTerm::BVar(idx.saturating_sub(1))),
            limit,
        ),
        BracketTerm::Atom(atom) => mk_app(
            leaf(BracketTerm::Atom(Atom::K)),
            leaf(BracketTerm::Atom(atom)),
            limit,
        ),
        BracketTerm::App(lhs, rhs) => {
            let abs_lhs = abstract_var(*lhs, limit)?;
            let abs_rhs = abstract_var(*rhs, limit)?;
            let s_lhs = mk_app(leaf(BracketTerm::Atom(Atom::S)), abs_lhs, limit)?;
            mk_app(s_lhs, abs_rhs, limit)
        }
    }
}

fn into_combinator(term: BracketTerm) -> Result<Combinator, ConversionError> {
    match term {
        BracketTerm::BVar(_) => Err(ConversionError::OpenTerm),
        BracketTerm::Atom(atom) => Ok(atom.into_combinator()),
        BracketTerm::App(lhs, rhs) => Ok(into_combinator(*lhs)? & into_combinator(*rhs)?),
    }
}

#[cfg(test)]
mod tests {
    #![expect(clippy::unwrap_used)]

    use super::{MAX_NAIVE_NODES, compile_with_limit};
    use crate::{ConversionError, convert_lambda_to_ski_kiselyov, convert_lambda_to_ski_naive};

    #[test]
    fn enforces_node_limit_on_deep_abstractions() {
        let deep = r"\a.\b.\c.\d.\e.\f.\g.\h.\i.\j.\k.\l.\m. a b";
        assert_eq!(
            convert_lambda_to_ski_naive(deep).unwrap_err(),
            ConversionError::OutputTooLarge {
                limit: MAX_NAIVE_NODES
            }
        );
        assert!(convert_lambda_to_ski_kiselyov(deep).is_ok());

        let parsed: lexor_core::de_bruijn::DeBruijn =
            lexor_parser::parse_lambda(r"\x.\y.y x").unwrap().into();
        assert_eq!(
            compile_with_limit(&parsed, 5),
            Err(ConversionError::OutputTooLarge { limit: 5 })
        );
    }
}
