use core::fmt;

use lexor_core::literal::ArithOp;
use lexor_reducer::{
    NodeRole, RedexKind,
    core::node::{NodeComb, NodeKey},
};
use serde::{Deserialize, Deserializer, Serialize, Serializer};

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
pub enum VisualComb {
    S,
    K,
    I,
    B,
    C,
}

impl fmt::Display for VisualComb {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        f.write_str(match *self {
            Self::S => "S",
            Self::K => "K",
            Self::I => "I",
            Self::B => "B",
            Self::C => "C",
        })
    }
}

impl From<NodeComb> for VisualComb {
    fn from(value: NodeComb) -> Self {
        match value {
            NodeComb::S => Self::S,
            NodeComb::K => Self::K,
            NodeComb::I => Self::I,
            NodeComb::B => Self::B,
            NodeComb::C => Self::C,
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct VisualRedex(pub RedexKind);

impl fmt::Display for VisualRedex {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}", self.0)
    }
}

impl From<RedexKind> for VisualRedex {
    fn from(value: RedexKind) -> Self {
        Self(value)
    }
}

impl Serialize for VisualRedex {
    fn serialize<S: Serializer>(&self, serializer: S) -> Result<S::Ok, S::Error> {
        serializer.collect_str(&self.0)
    }
}

impl<'de> Deserialize<'de> for VisualRedex {
    fn deserialize<D: Deserializer<'de>>(deserializer: D) -> Result<Self, D::Error> {
        let s = <&str>::deserialize(deserializer)?;
        let kind = match s {
            "S" => RedexKind::Comb(NodeComb::S),
            "K" => RedexKind::Comb(NodeComb::K),
            "I" => RedexKind::Comb(NodeComb::I),
            "B" => RedexKind::Comb(NodeComb::B),
            "C" => RedexKind::Comb(NodeComb::C),
            "+" => RedexKind::Op(ArithOp::Add),
            "-" => RedexKind::Op(ArithOp::Sub),
            "*" => RedexKind::Op(ArithOp::Mul),
            "/" => RedexKind::Op(ArithOp::Div),
            "^" => RedexKind::Op(ArithOp::Pow),
            "==" => RedexKind::Op(ArithOp::Eq),
            "<" => RedexKind::Op(ArithOp::Lt),
            ">" => RedexKind::Op(ArithOp::Gt),
            other => return Err(serde::de::Error::custom(format!("unknown redex: {other}"))),
        };
        Ok(Self(kind))
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
pub enum TokenStyle {
    Normal,
    RedexHead(VisualRedex),
    RedexBody(VisualRedex, usize),
}

impl From<NodeRole> for TokenStyle {
    fn from(value: NodeRole) -> Self {
        match value {
            NodeRole::Normal => Self::Normal,
            NodeRole::RedexHead(kind) => Self::RedexHead(kind.into()),
            NodeRole::RedexArg(kind, idx) => Self::RedexBody(kind.into(), idx),
        }
    }
}

#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
pub struct RenderToken {
    pub text: String,
    pub style: TokenStyle,
    pub node_key: Option<NodeKey>,
}
