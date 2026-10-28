use lexor_core::{combinator::Combinator, de_bruijn::DeBruijn};

use crate::ConversionError;

#[derive(Debug, Clone, PartialEq, Eq)]
enum Term {
    Closed(Combinator),
    Var,
    Need(Box<Self>),
    Weak(Box<Self>),
}

pub fn compile(deb: &DeBruijn) -> Result<Combinator, ConversionError> {
    match eval(deb)? {
        Term::Closed(comb) => Ok(comb),
        Term::Var | Term::Need(_) | Term::Weak(_) => Err(ConversionError::OpenTerm),
    }
}

fn eval(deb: &DeBruijn) -> Result<Term, ConversionError> {
    match deb {
        DeBruijn::BVar(idx) => {
            let mut term = Term::Var;
            for _ in 0..*idx {
                term = Term::Weak(Box::new(term));
            }
            Ok(term)
        }
        DeBruijn::FVar(name) => Err(ConversionError::FreeVariable(name.clone())),
        DeBruijn::Primitive(lit) => Ok(Term::Closed(Combinator::Primitive(*lit))),
        DeBruijn::Abs(body) => Ok(lam(eval(body)?)),
        DeBruijn::App(lhs, rhs) => Ok(app(eval(lhs)?, eval(rhs)?)),
    }
}

fn lam(body: Term) -> Term {
    match body {
        Term::Var => Term::Closed(Combinator::I),
        Term::Closed(d) => Term::Closed(Combinator::K & d),
        Term::Need(e) => *e,
        Term::Weak(e) => app(Term::Closed(Combinator::K), *e),
    }
}

#[expect(
    clippy::eq_op,
    reason = "BitAnd (&) denotes combinator application, so C & C constructs the term CC"
)]
// Based on https://okmij.org/ftp/tagless-final/skconv.ml
fn app(lhs: Term, rhs: Term) -> Term {
    match (lhs, rhs) {
        (Term::Weak(e1), Term::Weak(e2)) => Term::Weak(Box::new(app(*e1, *e2))),
        (Term::Weak(e), cl @ Term::Closed(_)) => Term::Weak(Box::new(app(*e, cl))),
        (cl @ Term::Closed(_), Term::Weak(e)) => Term::Weak(Box::new(app(cl, *e))),
        (Term::Weak(e), Term::Var) => Term::Need(e),
        (Term::Var, Term::Weak(e)) => Term::Need(Box::new(app(
            Term::Closed(Combinator::C & Combinator::I),
            *e,
        ))),
        (Term::Weak(e1), Term::Need(e2)) => {
            Term::Need(Box::new(app(app(Term::Closed(Combinator::B), *e1), *e2)))
        }
        (Term::Need(e1), Term::Weak(e2)) => {
            Term::Need(Box::new(app(app(Term::Closed(Combinator::C), *e1), *e2)))
        }
        (Term::Need(e1), Term::Need(e2)) => {
            Term::Need(Box::new(app(app(Term::Closed(Combinator::S), *e1), *e2)))
        }
        (Term::Need(e), Term::Var) => Term::Need(Box::new(app(
            app(Term::Closed(Combinator::S), *e),
            Term::Closed(Combinator::I),
        ))),
        (Term::Var, Term::Need(e)) => Term::Need(Box::new(app(
            Term::Closed(Combinator::S & Combinator::I),
            *e,
        ))),
        (Term::Closed(d), Term::Need(e)) => {
            Term::Need(Box::new(app(Term::Closed(Combinator::B & d), *e)))
        }
        (Term::Closed(d), Term::Var) => Term::Need(Box::new(Term::Closed(d))),
        (Term::Var, Term::Closed(d)) => {
            Term::Need(Box::new(Term::Closed(Combinator::C & Combinator::I & d)))
        }
        (Term::Var, Term::Var) => Term::Need(Box::new(Term::Closed(
            Combinator::S & Combinator::I & Combinator::I,
        ))),
        (Term::Need(e), Term::Closed(d)) => Term::Need(Box::new(app(
            Term::Closed(Combinator::C & Combinator::C & d),
            *e,
        ))),
        (Term::Closed(d1), Term::Closed(d2)) => Term::Closed(d1 & d2),
    }
}

#[cfg(test)]
mod tests {
    #![expect(clippy::unwrap_used)]

    use lexor_parser::parse_ski;
    use lexor_reducer::SkiReductionStrat;

    use crate::{ConversionError, convert_lambda_to_ski_kiselyov, convert_ski_to_lambda};

    #[test]
    fn paper_table_1_examples() {
        assert_eq!(convert_lambda_to_ski_kiselyov(r"\x.x").unwrap(), "I");
        assert_eq!(convert_lambda_to_ski_kiselyov(r"\x.\y.y").unwrap(), "KI");
        assert_eq!(convert_lambda_to_ski_kiselyov(r"\x.\y.x").unwrap(), "K");
        assert_eq!(convert_lambda_to_ski_kiselyov(r"\x.\y.x y").unwrap(), "I");
        assert_eq!(convert_lambda_to_ski_kiselyov(r"\x.\y.y x").unwrap(), "CI");
        assert_eq!(
            convert_lambda_to_ski_kiselyov(r"\x.\y.\z.z x").unwrap(),
            "BK(CI)"
        );
        assert_eq!(
            convert_lambda_to_ski_kiselyov(r"\x.\y.\z.(\w.w) x").unwrap(),
            "BK(BKI)"
        );
        assert_eq!(
            convert_lambda_to_ski_kiselyov(r"\x.\y.\z.x z (y z)").unwrap(),
            "S"
        );

        assert_eq!(
            convert_lambda_to_ski_kiselyov(r"\a.\b.\c.c b a").unwrap(),
            "C(BC(CI))"
        );
        assert_eq!(
            convert_lambda_to_ski_kiselyov(r"\a.\b.\c.\d.d c b a").unwrap(),
            "C(BC(B(BC)(C(BC(CI)))))"
        );
    }

    #[test]
    fn combinator_basis_fixed_points() {
        for comb in ["S", "K", "I", "B", "C", "SKK", "S(KS)K"] {
            let as_lambda = convert_ski_to_lambda(comb).unwrap();
            let back_to_ski = convert_lambda_to_ski_kiselyov(&as_lambda).unwrap();
            assert_eq!(back_to_ski, comb);
        }
    }

    #[test]
    fn untyped_self_application() {
        assert_eq!(convert_lambda_to_ski_kiselyov(r"\x.x x").unwrap(), "SII");
        assert_eq!(
            convert_lambda_to_ski_kiselyov(r"\y.(\x.x x) (\x.x x)").unwrap(),
            "K(SII(SII))"
        );
    }

    #[test]
    fn arithmetic_and_primitives_reduce_correctly() {
        let double_five = convert_lambda_to_ski_kiselyov(r"(\x. x + x) 5").unwrap();
        assert_eq!(double_five, "S(+)I5");
        assert!(parse_ski(&double_five).is_ok());
        assert_eq!(
            SkiReductionStrat::NormalForm.reduce(&double_five).unwrap(),
            "10"
        );

        let sum_sq = convert_lambda_to_ski_kiselyov(r"(\x.\y. x * x + y * y) 3 4").unwrap();
        assert_eq!(SkiReductionStrat::NormalForm.reduce(&sum_sq).unwrap(), "25");
    }

    #[test]
    fn rejects_open_terms() {
        let err = convert_lambda_to_ski_kiselyov(r"\x. x y").unwrap_err();
        assert_eq!(err, ConversionError::FreeVariable(String::from("y")));
    }
}
