use arrayvec::ArrayVec;
use lexor_core::combinator::Combinator;
use lexor_core::literal::{Literal, OpResult};
use serde::{Deserialize, Serialize};
use thiserror::Error;

use crate::core::{
    arena::Arena,
    node::{Node, NodeComb, NodeKey},
};

const PRESIZE: usize = 10_000;

#[derive(Error, Debug, PartialEq, PartialOrd, Ord, Eq, Hash, Clone, Deserialize, Serialize)]
pub enum EngineError {
    #[error("tried reducing on an empty spine")]
    EmptySpine,
    #[error("tried reducing something that isn't a combinator")]
    BadReduce,
    #[error("{0}")]
    MissingKey(#[from] super::arena::ArenaError),
    #[error("arena node limit exceeded ({0} nodes)")]
    NodeLimitExceeded(usize),
}

type Result<T> = core::result::Result<T, EngineError>;

#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub enum ReductionState {
    #[default]
    Reduced,
    Halted,
}

#[derive(Debug, Clone)]
pub struct Engine {
    pub root: NodeKey,
    pub subtree_root: NodeKey,
    pub spine: Vec<NodeKey>,
    pub dump: Vec<(Vec<NodeKey>, NodeKey, NodeKey)>,
    pub last_evaluated: Option<NodeKey>,
    pub arena: Arena,
    pub share_subtrees: bool,
    pub max_nodes: Option<usize>,
}

impl Engine {
    #[must_use]
    pub fn from_tree(root: Combinator) -> Self {
        Self::from_tree_with_capacity(root, PRESIZE)
    }

    #[must_use]
    pub fn from_tree_with_capacity(root: Combinator, capacity: usize) -> Self {
        Self::from_tree_ref_with_capacity(&root, capacity)
    }

    #[must_use]
    pub fn from_tree_ref_with_capacity(root: &Combinator, capacity: usize) -> Self {
        let mut arena = Arena::presized(capacity);

        let root = arena.flatten_ref(root);

        Self {
            root,
            arena,
            subtree_root: root,
            spine: vec![],
            dump: vec![],
            last_evaluated: None,
            share_subtrees: true,
            max_nodes: None,
        }
    }



    pub(crate) fn unwind(&mut self, current: NodeKey) -> Result<()> {
        let mut current = current;
        loop {
            let resolved = self.arena.resolve(current);
            match self.arena.get_raw(resolved) {
                Ok(Node::App(lhs, _)) => {
                    self.spine.push(resolved);
                    current = *lhs;
                }
                Ok(Node::Comb(_) | Node::Prim(_)) => {
                    self.spine.push(resolved);
                    break;
                }
                Ok(Node::Indirection(_)) => unreachable!("arena.resolve() hides indirections"),
                Err(err) => {
                    return Err(EngineError::MissingKey(err));
                }
            }
        }
        Ok(())
    }

    fn restore_from_dump(&mut self) -> ReductionState {
        if let Some((spine, subtree_root, evaluated_arg)) = self.dump.pop() {
            self.spine = spine;
            self.subtree_root = subtree_root;
            self.last_evaluated = Some(evaluated_arg);
            ReductionState::Reduced
        } else {
            self.last_evaluated = None;
            ReductionState::Halted
        }
    }

    // SAFETY: Since we took `arg_count` amount of elements from the spine,
    //         `args` has the correct amount of elements in each match arm
    //         such that we never index out of bounds.
    #[allow(clippy::indexing_slicing, clippy::too_many_lines)]
    pub(crate) fn reduce(&mut self) -> Result<ReductionState> {
        let redex_key = self.spine.pop().ok_or(EngineError::EmptySpine)?;

        let head_node = *self.arena.get(redex_key).map_err(EngineError::MissingKey)?;

        match head_node {
            Node::Comb(redex) => {
                let arg_count = redex.arity();
                let spine_len = self.spine.len();

                if spine_len < arg_count {
                    self.spine.push(redex_key);
                    let state = self.restore_from_dump();
                    return Ok(state);
                }

                let drain_index = spine_len.saturating_sub(arg_count);
                let roots: ArrayVec<NodeKey, 3> =
                    self.spine.drain(drain_index..spine_len).collect();

                let mut args = ArrayVec::<NodeKey, 3>::new();
                for &key in roots.iter().rev() {
                    args.push(self.arena.get_arg(key)?);
                }

                let result = match redex {
                    NodeComb::I | NodeComb::K => Node::Indirection(args[0]),
                    NodeComb::S => {
                        let z_rhs = if self.share_subtrees {
                            args[2]
                        } else {
                            self.arena.deep_clone_bounded(args[2], self.max_nodes)?
                        };
                        if let Some(limit) = self.max_nodes
                            && self.arena.len() >= limit
                        {
                            return Err(EngineError::NodeLimitExceeded(limit));
                        }
                        let xz = self.arena.insert(Node::App(args[0], args[2]));
                        let yz = self.arena.insert(Node::App(args[1], z_rhs));
                        Node::App(xz, yz)
                    }
                    NodeComb::B => {
                        let yz = self.arena.insert(Node::App(args[1], args[2]));
                        Node::App(args[0], yz)
                    }
                    NodeComb::C => {
                        let xz = self.arena.insert(Node::App(args[0], args[2]));
                        Node::App(xz, args[1])
                    }
                };

                self.arena.replace(roots[0], result);
                self.last_evaluated = None;
                Ok(ReductionState::Reduced)
            }
            Node::Prim(Literal::Op(op)) => {
                let arg_count = op.arity();
                let spine_len = self.spine.len();

                if spine_len < arg_count {
                    self.spine.push(redex_key);
                    let state = self.restore_from_dump();
                    return Ok(state);
                }

                let app1_index = spine_len.saturating_sub(1);
                let app0_index = spine_len.saturating_sub(2);
                let app1_key = self.spine[app1_index];
                let app0_key = self.spine[app0_index];
                let arg0_key = self.arena.get_arg(app1_key)?;
                let arg1_key = self.arena.get_arg(app0_key)?;



                let num0 = match self.arena.get(arg0_key) {
                    Ok(Node::Prim(Literal::Num(n))) => Some(*n),
                    _ => None,
                };

                let num1 = match self.arena.get(arg1_key) {
                    Ok(Node::Prim(Literal::Num(n))) => Some(*n),
                    _ => None,
                };

                let just_evaluated = self.last_evaluated.take();

                if num0.is_none() {
                    if just_evaluated == Some(arg0_key) {
                        self.spine.push(redex_key);
                        return Ok(self.restore_from_dump());
                    }
                    let saved_spine = std::mem::take(&mut self.spine);
                    let saved_root = self.subtree_root;
                    self.dump.push((saved_spine, saved_root, arg0_key));
                    self.subtree_root = arg0_key;
                    return Ok(ReductionState::Reduced);
                }

                if num1.is_none() {
                    if just_evaluated == Some(arg1_key) {
                        self.spine.push(redex_key);
                        return Ok(self.restore_from_dump());
                    }
                    let saved_spine = std::mem::take(&mut self.spine);
                    let saved_root = self.subtree_root;
                    self.dump.push((saved_spine, saved_root, arg1_key));
                    self.subtree_root = arg1_key;
                    return Ok(ReductionState::Reduced);
                }

                if let (Some(n0), Some(n1)) = (num0, num1)
                    && let Some(res) = op.apply(n0, n1)
                {
                    let drain_index = spine_len.saturating_sub(arg_count);
                    let roots: ArrayVec<NodeKey, 3> =
                        self.spine.drain(drain_index..spine_len).collect();
                    let result_node = match res {
                        OpResult::Num(n) => Node::Prim(Literal::Num(n)),
                        OpResult::Bool(true) => Node::Comb(NodeComb::K),
                        OpResult::Bool(false) => {
                            let k = self.arena.insert(Node::Comb(NodeComb::K));
                            let i = self.arena.insert(Node::Comb(NodeComb::I));
                            Node::App(k, i)
                        }
                    };
                    self.arena.replace(roots[0], result_node);
                    return Ok(ReductionState::Reduced);
                }

                self.spine.push(redex_key);
                Ok(self.restore_from_dump())
            }
            _ => {
                self.spine.push(redex_key);
                Ok(self.restore_from_dump())
            }
        }
    }
}
