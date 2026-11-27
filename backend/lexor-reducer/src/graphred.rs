use core::{
    fmt::{self, Debug},
    hash::Hash,
};

use lexor_core::literal::Literal;
use lexor_parser::parse_ski;
use serde::{Deserialize, Serialize};
use thiserror::Error;

use crate::{
    core::{
        engine::{Engine, ReductionState},
        node::Node,
    },
    engineview::EngineView,
};

#[derive(Error, Debug, PartialEq, PartialOrd, Ord, Eq, Hash, Clone, Deserialize, Serialize)]
pub enum ReductionError {
    #[error("Arena error: {0}")]
    Arena(#[from] crate::core::arena::ArenaError),
    #[error("Engine error: {0}")]
    Engine(#[from] crate::core::engine::EngineError),
    #[error("Parsing error: {0}")]
    Parsing(#[from] lexor_parser::ParsingError),
    #[error("Step limit exceeded ({0} steps)")]
    StepLimitExceeded(usize),
}

type Result<T> = core::result::Result<T, ReductionError>;

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash, Serialize, Deserialize)]
pub enum ReductionStrategy {
    NormalForm,
    WeakHeadNormalForm,
}

impl ReductionStrategy {
    pub(crate) fn perform(
        self,
        engine: &mut Engine,
        max_steps: Option<usize>,
        steps_taken: &mut usize,
        callback: &mut Option<impl FnMut(EngineView)>,
    ) -> Result<()> {
        match self {
            Self::NormalForm => {
                let mut work_stack = Vec::with_capacity(20);
                work_stack.push(engine.subtree_root);

                while let Some(next_root) = work_stack.pop() {
                    engine.subtree_root = next_root;
                    engine.spine.clear();

                    Self::WeakHeadNormalForm.perform(engine, max_steps, steps_taken, callback)?;

                    let _head = engine.spine.pop();
                    for &app_node in &engine.spine {
                        if let Ok(Node::App(_lhs, rhs)) = engine.arena.get(app_node) {
                            work_stack.push(*rhs);
                        }
                    }
                }
            }
            Self::WeakHeadNormalForm => {
                let mut prev_reduction = ReductionState::Reduced;

                while prev_reduction == ReductionState::Reduced {
                    let current = if let Some(&end) = engine.spine.last() {
                        match engine.arena.get(end)? {
                            Node::App(lhs, _) => *lhs,
                            _ => end,
                        }
                    } else {
                        engine.subtree_root
                    };

                    engine.unwind(current)?;

                    let is_reducible = if let Some(&head_key) = engine.spine.last() {
                        match engine.arena.get(head_key) {
                            Ok(Node::Comb(comb)) => engine.spine.len() > comb.arity(),
                            Ok(Node::Prim(Literal::Op(op)))
                                if engine.spine.len() > op.arity() =>
                            {
                                let sp_len = engine.spine.len();
                                let inner_key = engine.spine.get(sp_len.saturating_sub(2)).copied();
                                let outer_key = engine.spine.get(sp_len.saturating_sub(3)).copied();
                                let is_num = |k| {
                                    matches!(engine.arena.get(k), Ok(Node::Prim(Literal::Num(_))))
                                };
                                let arg0_ok = inner_key.and_then(|k| engine.arena.get_arg(k).ok()).is_some_and(is_num);
                                let arg1_ok = outer_key.and_then(|k| engine.arena.get_arg(k).ok()).is_some_and(is_num);
                                arg0_ok && arg1_ok
                            }
                            _ => false,
                        }
                    } else {
                        false
                    };

                    if is_reducible {
                        if let Some(limit) = max_steps
                            && *steps_taken >= limit
                        {
                            return Err(ReductionError::StepLimitExceeded(limit));
                        }
                        *steps_taken = steps_taken.saturating_add(1);
                        if let Some(f) = callback {
                            f(EngineView::from_engine(engine));
                        }
                    }

                    prev_reduction = engine.reduce()?;
                }
            }
        }

        Ok(())
    }

    pub fn reduce(&self, input: &str) -> Result<String> {
        self.reduce_bounded(input, None, true)
    }

    pub fn reduce_bounded(
        &self,
        input: &str,
        max_steps: Option<usize>,
        share_subtrees: bool,
    ) -> Result<String> {
        let root = parse_ski(input)?;

        let mut engine = Engine::from_tree(root);
        engine.share_subtrees = share_subtrees;
        let mut steps_taken = 0;

        self.perform(&mut engine, max_steps, &mut steps_taken, &mut None::<fn(EngineView)>)?;

        Ok(format!("{}", EngineView::from_engine(&engine)))
    }

    pub fn reduce_with(&self, input: &str, callback: impl FnMut(EngineView)) -> Result<String> {
        self.reduce_with_bounded(input, None, true, callback)
    }

    pub fn reduce_with_bounded(
        &self,
        input: &str,
        max_steps: Option<usize>,
        share_subtrees: bool,
        mut callback: impl FnMut(EngineView),
    ) -> Result<String> {
        let root = parse_ski(input)?;

        let mut engine = Engine::from_tree(root);
        engine.share_subtrees = share_subtrees;
        let mut steps_taken = 0;

        self.perform(&mut engine, max_steps, &mut steps_taken, &mut Some(&mut callback))?;

        engine.spine.clear();
        callback(EngineView::from_engine(&engine));

        Ok(format!("{}", EngineView::from_engine(&engine)))
    }

    pub fn compute_with(&self, input: &str, callback: impl FnMut(EngineView)) -> Result<()> {
        self.compute_with_bounded(input, None, true, callback)
    }

    pub fn compute_with_bounded(
        &self,
        input: &str,
        max_steps: Option<usize>,
        share_subtrees: bool,
        mut callback: impl FnMut(EngineView),
    ) -> Result<()> {
        let root = parse_ski(input)?;

        let mut engine = Engine::from_tree(root);
        engine.share_subtrees = share_subtrees;
        let mut steps_taken = 0;

        self.perform(&mut engine, max_steps, &mut steps_taken, &mut Some(&mut callback))?;

        engine.spine.clear();
        callback(EngineView::from_engine(&engine));

        Ok(())
    }
}

impl fmt::Display for ReductionStrategy {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        f.write_str(match self {
            Self::NormalForm => "Normal form",
            Self::WeakHeadNormalForm => "Weak head normal form",
        })
    }
}
