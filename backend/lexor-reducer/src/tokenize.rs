use core::fmt;

use arrayvec::ArrayVec;
use lexor_core::literal::{ArithOp, Literal};

use crate::core::{
    arena::Arena,
    node::{Node, NodeComb, NodeKey},
    visitor::{self, Visitor},
};

pub type ArgIndex = usize;

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum RedexKind {
    Comb(NodeComb),
    Op(ArithOp),
}

impl fmt::Display for RedexKind {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match *self {
            Self::Comb(comb) => write!(f, "{comb}"),
            Self::Op(op) => write!(f, "{op}"),
        }
    }
}

pub(crate) struct ActiveRedex {
    pub kind: RedexKind,
    pub parent: NodeKey,
    pub args: ArrayVec<NodeKey, 3>,
}

pub(crate) fn inspect_redex(arena: &Arena, spine: &[NodeKey]) -> Option<ActiveRedex> {
    let &head_key = spine.last()?;
    let head_idx = spine.len().checked_sub(1)?;
    match arena.get(head_key).ok()? {
        Node::Comb(comb) if head_idx >= comb.arity() => {
            let parent = arena.resolve(*spine.get(head_idx.checked_sub(1)?)?);
            let mut args = ArrayVec::new();
            for &app_key in spine.get(head_idx.checked_sub(comb.arity())?..head_idx)?.iter().rev() {
                args.push(arena.resolve(arena.get_arg(app_key).ok()?));
            }
            Some(ActiveRedex {
                kind: RedexKind::Comb(*comb),
                parent,
                args,
            })
        }
        Node::Prim(Literal::Op(op)) if head_idx >= op.arity() => {
            let arg_apps = spine.get(head_idx.checked_sub(op.arity())?..head_idx)?;
            let arg0 = arena.resolve(arena.get_arg(*arg_apps.get(1)?).ok()?);
            let arg1 = arena.resolve(arena.get_arg(*arg_apps.first()?).ok()?);
            let (Ok(Node::Prim(Literal::Num(n0))), Ok(Node::Prim(Literal::Num(n1)))) =
                (arena.get(arg0), arena.get(arg1))
            else {
                return None;
            };
            op.apply(*n0, *n1)?;
            let mut args = ArrayVec::new();
            args.push(arg0);
            args.push(arg1);
            Some(ActiveRedex {
                kind: RedexKind::Op(*op),
                parent: arena.resolve(*arg_apps.get(1)?),
                args,
            })
        }
        _ => None,
    }
}

#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct EngineToken {
    pub text: String,
    pub role: NodeRole,
    pub key: Option<NodeKey>,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum NodeRole {
    Normal,
    RedexHead(RedexKind),
    RedexArg(RedexKind, ArgIndex),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
pub(crate) struct TraverseState {
    pub current_role: NodeRole,
    pub is_rhs_of_app: bool,
    pub is_redex_head: bool,
}

pub(crate) struct TokenizeVisitor<'a> {
    pub arena: &'a Arena,
    pub state: TraverseState,
    pub redex_parent: Option<NodeKey>,
    pub redex_args: &'a [NodeKey],
    pub active_redex: Option<RedexKind>,
    pub tokens: &'a mut Vec<EngineToken>,
    pub root: NodeKey,
}

impl<'a> TokenizeVisitor<'_> {
    fn push(&mut self, text: &str, role: NodeRole, key: Option<NodeKey>) {
        self.tokens.push(EngineToken {
            text: text.to_owned(),
            role,
            key,
        });
    }
}

impl<'a> Visitor<'a> for TokenizeVisitor<'a> {
    fn arena(&self) -> &'a Arena {
        self.arena
    }

    fn visit_node(&mut self, key: NodeKey) {
        let old_state = self.state;
        let resolved_key = self.arena().resolve(key);

        if self.state.current_role == NodeRole::Normal
            && let Some(arg_idx) = self.redex_args.iter().position(|&k| k == resolved_key)
            && let Some(redex) = self.active_redex
        {
            self.state.current_role = NodeRole::RedexArg(redex, arg_idx.saturating_add(1));
        }

        if let Err(err) = self.arena().get(key) {
            self.push(err.to_string().as_str(), NodeRole::Normal, Some(key));
        } else {
            visitor::walk_node(self, key);
        }

        self.state = old_state;
    }

    fn visit_app(&mut self, key: NodeKey, lhs: NodeKey, rhs: NodeKey) {
        let resolved_lhs = self.arena().resolve(lhs);
        if let Ok(Node::App(op_key, left_key)) = self.arena().get(resolved_lhs)
            && let Ok(Node::Prim(Literal::Op(op))) = self.arena().get(*op_key)
        {
            let need_parens = key != self.root;
            let is_active_op = Some(resolved_lhs) == self.redex_parent
                && self.active_redex == Some(RedexKind::Op(*op));

            if need_parens {
                self.push("(", self.state.current_role, Some(key));
            }

            let old_state = self.state;
            self.state.is_rhs_of_app = false;
            self.visit_node(*left_key);

            self.push(" ", self.state.current_role, None);
            let op_role = if is_active_op {
                NodeRole::RedexHead(RedexKind::Op(*op))
            } else {
                self.state.current_role
            };
            self.push(op.to_string().as_str(), op_role, Some(*op_key));
            self.push(" ", self.state.current_role, None);

            self.visit_node(rhs);

            self.state = old_state;

            if need_parens {
                self.push(")", self.state.current_role, Some(key));
            }
        } else {
            if self.state.is_rhs_of_app {
                self.push("(", self.state.current_role, Some(key));
            }

            let is_lhs_head = Some(self.arena().resolve(key)) == self.redex_parent;

            let old_state = self.state;
            self.state.is_rhs_of_app = false;
            self.state.is_redex_head = is_lhs_head;
            self.visit_node(lhs);

            self.state = old_state;
            self.state.is_rhs_of_app = true;
            self.visit_node(rhs);

            self.state = old_state;
            if self.state.is_rhs_of_app {
                self.push(")", self.state.current_role, Some(key));
            }
        }
    }

    fn visit_comb(&mut self, key: NodeKey, comb: NodeComb) {
        let role = if self.state.is_redex_head {
            self.active_redex.map_or(
                NodeRole::RedexHead(RedexKind::Comb(comb)),
                NodeRole::RedexHead,
            )
        } else {
            self.state.current_role
        };
        self.push(comb.to_string().as_str(), role, Some(key));
    }

    fn visit_prim(&mut self, key: NodeKey, prim: &'a Literal) {
        let role = if self.state.is_redex_head
            && let Literal::Op(op) = prim
        {
            self.active_redex
                .map_or(NodeRole::RedexHead(RedexKind::Op(*op)), NodeRole::RedexHead)
        } else {
            self.state.current_role
        };
        if matches!(prim, Literal::Num(_))
            && self
                .tokens
                .last()
                .is_some_and(|t| t.text.ends_with(|c: char| c.is_ascii_digit()))
        {
            self.push(" ", NodeRole::Normal, None);
        }
        if matches!(prim, Literal::Op(_)) {
            self.push(&format!("({prim})"), role, Some(key));
        } else {
            self.push(prim.to_string().as_str(), role, Some(key));
        }
    }
}
