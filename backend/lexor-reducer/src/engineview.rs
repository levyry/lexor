use lexor_core::literal::Literal;
use slotmap::Key;

use crate::core::{
    engine::Engine,
    node::{Node, NodeComb},
    visitor::Visitor,
};

use core::fmt::{self, Display};
use std::collections::HashSet;

use crate::tokenize::{EngineToken, NodeRole, TokenizeVisitor, TraverseState, inspect_redex};

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum EngineGraphNodeKind {
    App,
    Comb(NodeComb),
    Prim(Literal),
}

#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct EngineGraphNode {
    pub id: u64,
    pub kind: EngineGraphNodeKind,
    pub children: Vec<u64>,
}

#[derive(Debug, Clone, Copy)]
pub struct EngineView<'a>(&'a Engine);

impl<'a> EngineView<'a> {
    #[must_use]
    pub(crate) const fn from_engine(engine: &'a Engine) -> Self {
        Self(engine)
    }

    #[must_use]
    pub const fn stack_depth(self) -> usize {
        self.0.spine.len()
    }

    #[must_use]
    pub fn extract_graph(&self) -> Vec<EngineGraphNode> {
        let mut graph = Vec::new();
        let mut visited = HashSet::new();
        let mut work_stack = vec![self.0.root];

        while let Some(current) = work_stack.pop() {
            let resolved_key = self.0.arena.resolve(current);

            if !visited.insert(resolved_key) {
                continue;
            }

            if let Ok(node) = self.0.arena.get(resolved_key) {
                let id = resolved_key.data().as_ffi();

                match node {
                    Node::Comb(comb) => {
                        graph.push(EngineGraphNode {
                            id,
                            kind: EngineGraphNodeKind::Comb(*comb),
                            children: vec![],
                        });
                    }
                    Node::Prim(prim) => {
                        graph.push(EngineGraphNode {
                            id,
                            kind: EngineGraphNodeKind::Prim(*prim),
                            children: vec![],
                        });
                    }
                    Node::App(lhs, rhs) => {
                        let resolved_lhs = self.0.arena.resolve(*lhs);
                        let resolved_rhs = self.0.arena.resolve(*rhs);
                        let id_lhs = resolved_lhs.data().as_ffi();
                        let id_rhs = resolved_rhs.data().as_ffi();

                        graph.push(EngineGraphNode {
                            id,
                            kind: EngineGraphNodeKind::App,
                            children: vec![id_lhs, id_rhs],
                        });

                        work_stack.push(resolved_rhs);
                        work_stack.push(resolved_lhs);
                    }
                    Node::Indirection(_) => unreachable!("arena.get() hides indirections"),
                }
            }
        }

        graph
    }

    #[must_use]
    pub fn tokenize(&self) -> Vec<EngineToken> {
        let arena = &self.0.arena;
        let active = inspect_redex(arena, &self.0.spine);

        let mut tokens = Vec::new();
        let mut tokenizer = TokenizeVisitor {
            arena,
            state: TraverseState {
                current_role: NodeRole::Normal,
                is_rhs_of_app: false,
                is_redex_head: false,
            },
            redex_parent: active.as_ref().map(|r| r.parent),
            redex_args: active.as_ref().map_or(&[], |r| r.args.as_slice()),
            active_redex: active.as_ref().map(|r| r.kind),
            tokens: &mut tokens,
            root: self.0.root,
        };

        tokenizer.visit_node(self.0.root);
        tokens
    }
}

impl Display for EngineView<'_> {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        for token in self.tokenize() {
            write!(f, "{}", token.text)?;
        }
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    #![expect(clippy::unwrap_used)]
    use super::*;
    use crate::tokenize::RedexKind;
    use lexor_core::literal::ArithOp;
    use lexor_parser::parse_ski;

    #[test]
    fn numeric_redex_roles_under_dump() {
        let root = parse_ski("(6 * 7) + (20 - 5)").unwrap();
        let mut engine = Engine::from_tree(root);
        engine.unwind(engine.root).unwrap();
        engine.reduce().unwrap();
        engine.unwind(engine.subtree_root).unwrap();

        let tokens = EngineView::from_engine(&engine).tokenize();
        let role = |t: &str| tokens.iter().find(|tok| tok.text == t).unwrap().role;

        assert_eq!(role("*"), NodeRole::RedexHead(RedexKind::Op(ArithOp::Mul)));
        assert_eq!(role("6"), NodeRole::RedexArg(RedexKind::Op(ArithOp::Mul), 1));
        assert_eq!(role("7"), NodeRole::RedexArg(RedexKind::Op(ArithOp::Mul), 2));
        assert_eq!(role("+"), NodeRole::Normal);
    }

    #[test]
    fn infix_and_parentheses_formatting() {
        for (input, expected) in [
            ("+ 1 (* 2 3)", "1 + (2 * 3)"),
            ("+ (+ 1 2) 3", "(1 + 2) + 3"),
            ("S (K I + 2)", "S(KI + 2)"),
        ] {
            let engine = Engine::from_tree(parse_ski(input).unwrap());
            assert_eq!(format!("{}", EngineView::from_engine(&engine)), expected);
        }
    }
}
