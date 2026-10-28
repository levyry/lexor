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

    use lexor_reducer::SkiReductionStrat;

    use super::{MAX_NAIVE_NODES, compile_with_limit};
    use crate::{
        ConversionError, compile_lambda_kiselyov, compile_lambda_naive,
        convert_lambda_to_ski_kiselyov, convert_lambda_to_ski_naive,
    };

    #[test]
    fn basic_rules_and_oleg_running_example() {
        assert_eq!(convert_lambda_to_ski_naive(r"\x.x").unwrap(), "I");
        assert_eq!(convert_lambda_to_ski_naive(r"\x.\y.y").unwrap(), "KI");
        assert_eq!(convert_lambda_to_ski_naive(r"\x.\y.x").unwrap(), "S(KK)I");

        assert_eq!(
            convert_lambda_to_ski_naive(r"\x.\y.y x").unwrap(),
            "S(S(KS)(KI))(S(KK)I)"
        );

        assert_eq!(convert_lambda_to_ski_naive(r"\x.\x.x").unwrap(), "KI");
        assert_eq!(
            convert_lambda_to_ski_naive(r"\x.(\x.x) x").unwrap(),
            "S(KI)I"
        );
    }

    #[test]
    fn exponential_size_contrast_with_kiselyov() {
        let kiselyov_comb = compile_lambda_kiselyov(r"\x.\y.\z.x z (y z)").unwrap();
        let naive_comb = compile_lambda_naive(r"\x.\y.\z.x z (y z)").unwrap();

        assert_eq!(kiselyov_comb.stats().leaf_count, 1);
        assert!(naive_comb.stats().leaf_count > 50);
        assert_eq!(naive_comb.stats().b_count, 0);
        assert_eq!(naive_comb.stats().c_count, 0);
    }

    #[test]
    fn semantic_equivalence_with_kiselyov_on_reductions() {
        let cases = [
            (r"(\x. x + x) 5", "10"),
            (r"(\x.\y. y x) 7 (\n. n * 6)", "42"),
            (r"(\x.\y.\z. x z (y z)) (\a.\b. a + b) (\a. a * 2) 10", "30"),
            (r"(\a.\b.\c. c b a) 2 10 (\x.\y. x - y)", "8"),
        ];

        for (expr, expected) in cases {
            let kiselyov_ski = convert_lambda_to_ski_kiselyov(expr).unwrap();
            let naive_ski = convert_lambda_to_ski_naive(expr).unwrap();

            assert_eq!(
                SkiReductionStrat::NormalForm.reduce(&kiselyov_ski).unwrap(),
                expected
            );
            assert_eq!(
                SkiReductionStrat::NormalForm.reduce(&naive_ski).unwrap(),
                expected
            );
        }
    }

    #[test]
    fn enforces_node_limit_on_deep_abstractions() {
        let deep = r"\a.\b.\c.\d.\e.\f.\g.\h.\i.\j.\k.\l.\m. a b";
        let err = convert_lambda_to_ski_naive(deep).unwrap_err();
        assert_eq!(
            err,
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
