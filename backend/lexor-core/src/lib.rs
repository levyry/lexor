pub mod de_bruijn;
pub mod literal;
mod name_generator;

pub use literal::{ArithOp, Literal, OpResult};

pub mod lambda {
    use crate::{
        combinator::Combinator, de_bruijn::DeBruijn, literal::Literal,
        name_generator::NameGenerator,
    };
    use core::fmt;
    use serde::{Deserialize, Serialize};

    #[derive(Clone, Debug, PartialEq, Eq, Serialize, Deserialize)]
    pub enum Lambda {
        Var(String),
        Abs(String, Box<Self>),
        App(Box<Self>, Box<Self>),
        Primitive(Literal),
    }

    impl fmt::Display for Lambda {
        fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
            match self {
                Self::Var(name) => write!(f, "{name}"),
                Self::Abs(name, lambda_expr) => write!(f, "\\{name}.{lambda_expr}"),
                Self::App(lhs, rhs) => {
                    if let Self::App(op_box, left) = &**lhs
                        && let Self::Primitive(Literal::Op(op)) = &**op_box
                    {
                        write!(f, "(")?;
                        if matches!(**left, Self::Abs(_, _)) {
                            write!(f, "({left})")?;
                        } else {
                            write!(f, "{left}")?;
                        }
                        write!(f, " {op} ")?;
                        if matches!(**rhs, Self::Abs(_, _)) {
                            write!(f, "({rhs})")?;
                        } else {
                            write!(f, "{rhs}")?;
                        }
                        write!(f, ")")
                    } else {
                        if matches!(**lhs, Self::Abs(_, _)) {
                            write!(f, "({lhs})")?;
                        } else {
                            write!(f, "{lhs}")?;
                        }
                        write!(f, " ")?;
                        let rhs_is_infix = matches!(
                            &**rhs,
                            Self::App(op_box, _) if matches!(**op_box, Self::Primitive(Literal::Op(_)))
                        );
                        if matches!(**rhs, Self::Abs(_, _) | Self::App(_, _)) && !rhs_is_infix {
                            write!(f, "({rhs})")
                        } else {
                            write!(f, "{rhs}")
                        }
                    }
                }
                Self::Primitive(Literal::Num(n)) => write!(f, "{n}"),
                Self::Primitive(Literal::Op(op)) => write!(f, "({op})"),
            }
        }
    }

    impl TryFrom<DeBruijn> for Lambda {
        type Error = String;
        fn try_from(value: DeBruijn) -> Result<Self, Self::Error> {
            fn convert(
                db: DeBruijn,
                scope: &mut Vec<String>,
                alphabet: &mut impl Iterator<Item = String>,
            ) -> Result<Lambda, String> {
                match db {
                    DeBruijn::BVar(index) => {
                        let name = scope
                            .iter()
                            .rev()
                            .nth(index)
                            .ok_or_else(|| "De Bruijn index out of bounds".to_owned())?
                            .clone();
                        Ok(Lambda::Var(name))
                    }
                    DeBruijn::FVar(name) => Ok(Lambda::Var(name)),
                    DeBruijn::Abs(body) => {
                        let name = alphabet.next().ok_or("Ran out of names")?;
                        scope.push(name.clone());
                        let body_lambda_expr = convert(*body, scope, alphabet)?;
                        scope.pop();
                        Ok(Lambda::Abs(name, Box::new(body_lambda_expr)))
                    }
                    DeBruijn::App(lhs, rhs) => Ok(Lambda::App(
                        Box::new(convert(*lhs, scope, alphabet)?),
                        Box::new(convert(*rhs, scope, alphabet)?),
                    )),
                    DeBruijn::Primitive(p) => Ok(Lambda::Primitive(p)),
                }
            }
            convert(value, &mut Vec::new(), &mut NameGenerator::new())
        }
    }

    impl From<Combinator> for Lambda {
        fn from(value: Combinator) -> Self {
                    macro_rules! var {
                ($name:ident) => {
                    Lambda::Var(String::from(stringify!($name)))
                };
            }
            macro_rules! abs {
                ($arg:ident, $body:expr) => {
                    Lambda::Abs(String::from(stringify!($arg)), Box::new($body))
                };
            }
            macro_rules! app {
                ($lhs:expr, $rhs:expr) => {
                    Lambda::App(Box::new($lhs), Box::new($rhs))
                };
            }

            match value {
                Combinator::S => abs!(
                    x,
                    abs!(
                        y,
                        abs!(z, app!(app!(var!(x), var!(z)), app!(var!(y), var!(z))))
                    )
                ),
                Combinator::K => abs!(x, abs!(y, var!(x))),
                Combinator::I => abs!(x, var!(x)),
                Combinator::B => abs!(x, abs!(y, abs!(z, app!(var!(x), app!(var!(y), var!(z)))))),
                Combinator::C => abs!(x, abs!(y, abs!(z, app!(app!(var!(x), var!(z)), var!(y))))),
                Combinator::App(lhs, rhs) => app!((*lhs).into(), (*rhs).into()),
                Combinator::Primitive(p) => Self::Primitive(p),
            }
        }
    }
}

pub mod combinator {
    use core::fmt;
    use std::ops::BitAnd;

    use serde::{Deserialize, Serialize};

    use crate::literal::Literal;

    #[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
    pub enum Combinator {
        S,
        K,
        I,
        B,
        C,
        App(Box<Self>, Box<Self>),
        Primitive(Literal),
    }

    impl BitAnd for Combinator {
        type Output = Self;
        fn bitand(self, rhs: Self) -> Self::Output {
            Self::App(Box::new(self), Box::new(rhs))
        }
    }

    #[derive(
        Debug, Clone, Copy, Default, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize,
    )]
    pub struct CombinatorStats {
        pub node_count: usize,
        pub leaf_count: usize,
        pub tree_depth: usize,
        pub s_count: usize,
        pub k_count: usize,
        pub i_count: usize,
        pub b_count: usize,
        pub c_count: usize,
        pub prim_count: usize,
    }

    const fn ends_with_num(comb: &Combinator) -> bool {
        match comb {
            Combinator::Primitive(Literal::Num(_)) => true,
            Combinator::App(lhs, rhs) => {
                if let Combinator::App(op_box, _) = &**lhs
                    && matches!(**op_box, Combinator::Primitive(Literal::Op(_)))
                {
                    false
                } else {
                    matches!(**rhs, Combinator::Primitive(Literal::Num(_)))
                }
            }
            Combinator::S
            | Combinator::K
            | Combinator::I
            | Combinator::B
            | Combinator::C
            | Combinator::Primitive(Literal::Op(_)) => false,
        }
    }

    impl fmt::Display for Combinator {
        fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
            match self {
                Self::S => write!(f, "S"),
                Self::K => write!(f, "K"),
                Self::I => write!(f, "I"),
                Self::B => write!(f, "B"),
                Self::C => write!(f, "C"),
                Self::App(lhs, rhs) => {
                    if let Self::App(op_box, left) = &**lhs
                        && let Self::Primitive(Literal::Op(op)) = &**op_box
                    {
                        write!(f, "({left} {op} {rhs})")
                    } else {
                        let rhs_is_infix = matches!(
                            &**rhs,
                            Self::App(op_box, _) if matches!(**op_box, Self::Primitive(Literal::Op(_)))
                        );
                        if matches!(**rhs, Self::App(_, _)) && !rhs_is_infix {
                            write!(f, "{lhs}({rhs})")
                        } else if ends_with_num(lhs)
                            && matches!(**rhs, Self::Primitive(Literal::Num(_)))
                        {
                            write!(f, "{lhs} {rhs}")
                        } else {
                            write!(f, "{lhs}{rhs}")
                        }
                    }
                }
                Self::Primitive(Literal::Num(n)) => write!(f, "{n}"),
                Self::Primitive(Literal::Op(op)) => write!(f, "({op})"),
            }
        }
    }

    impl Combinator {
        #[must_use]
        pub fn stats(&self) -> CombinatorStats {
            let mut stats = CombinatorStats::default();
            let mut stack = vec![(self, 1_usize)];

            while let Some((node, depth)) = stack.pop() {
                stats.node_count = stats.node_count.saturating_add(1);
                stats.tree_depth = stats.tree_depth.max(depth);

                match node {
                    Self::S => {
                        stats.leaf_count = stats.leaf_count.saturating_add(1);
                        stats.s_count = stats.s_count.saturating_add(1);
                    }
                    Self::K => {
                        stats.leaf_count = stats.leaf_count.saturating_add(1);
                        stats.k_count = stats.k_count.saturating_add(1);
                    }
                    Self::I => {
                        stats.leaf_count = stats.leaf_count.saturating_add(1);
                        stats.i_count = stats.i_count.saturating_add(1);
                    }
                    Self::B => {
                        stats.leaf_count = stats.leaf_count.saturating_add(1);
                        stats.b_count = stats.b_count.saturating_add(1);
                    }
                    Self::C => {
                        stats.leaf_count = stats.leaf_count.saturating_add(1);
                        stats.c_count = stats.c_count.saturating_add(1);
                    }
                    Self::Primitive(_) => {
                        stats.leaf_count = stats.leaf_count.saturating_add(1);
                        stats.prim_count = stats.prim_count.saturating_add(1);
                    }
                    Self::App(lhs, rhs) => {
                        let next_depth = depth.saturating_add(1);
                        stack.push((rhs, next_depth));
                        stack.push((lhs, next_depth));
                    }
                }
            }

            stats
        }

        #[must_use]
        pub fn church(n: u64) -> Self {
            match n {
                0 => Self::K & Self::I,
                1 => Self::I,
                _ => {
                    let succ =
                        |term: Self| (Self::S & (Self::S & (Self::K & Self::S) & Self::K)) & term;
                    let mut curr = Self::I;
                    for _ in 1..n {
                        curr = succ(curr);
                    }
                    curr
                }
            }
        }

        #[must_use]
        pub fn desugar_church(self) -> Self {
            use crate::literal::ArithOp;

            let succ = || Self::S & ((Self::S & (Self::K & Self::S)) & Self::K);
            // ADD = \m.\n. m SUCC n = C I SUCC
            let add = || (Self::C & Self::I) & succ();
            // MUL = \m.\n. m (ADD n) 0 = C (B C (C B ADD)) (K I)
            let mul = || {
                (Self::C & ((Self::B & Self::C) & ((Self::C & Self::B) & add())))
                    & (Self::K & Self::I)
            };
            // POW = \m.\n. n (MUL m) 1 = C (B C (B (C I) MUL)) I
            let pow = || {
                (Self::C & ((Self::B & Self::C) & ((Self::B & (Self::C & Self::I)) & mul())))
                    & Self::I
            };

            match self {
                Self::Primitive(Literal::Num(n)) if n >= 0 => {
                    u64::try_from(n).ok().map_or(self, Self::church)
                }
                Self::Primitive(Literal::Op(ArithOp::Add)) => add(),
                Self::Primitive(Literal::Op(ArithOp::Mul)) => mul(),
                Self::Primitive(Literal::Op(ArithOp::Pow)) => pow(),
                Self::App(lhs, rhs) => Self::App(
                    Box::new(lhs.desugar_church()),
                    Box::new(rhs.desugar_church()),
                ),
                other => other,
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use crate::{ArithOp, Literal, combinator::Combinator};

    #[test]
    fn combinator_display_disambiguates_ops_and_adjacent_nums() {
        let partial_op =
            (Combinator::S & Combinator::Primitive(Literal::Op(ArithOp::Add))) & Combinator::I;
        assert_eq!(partial_op.to_string(), "S(+)I");

        let two_nums = (Combinator::K & Combinator::Primitive(Literal::Num(1)))
            & Combinator::Primitive(Literal::Num(2));
        assert_eq!(two_nums.to_string(), "K1 2");
    }
}
