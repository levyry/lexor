use std::collections::{HashMap, HashSet, VecDeque};

use crate::engineview::EngineView;
use crate::tokenize::{EngineToken, inspect_redex};
use crate::{
    core::{
        arena::Arena,
        engine::Engine,
        node::{Node, NodeComb, NodeKey},
        visitor::Visitor,
    },
    graphred::ReductionError,
};
use lexor_core::literal::Literal;

#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct StateNode {
    pub id: usize,
    pub expression: String,
}

#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct StateEdge {
    pub from: usize,
    pub to: usize,
    pub is_normal_order: bool,
    pub is_applicative_order: bool,
    pub transition_tokens: Vec<EngineToken>,
}

#[derive(Debug, Clone, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct StateSpace {
    pub nodes: Vec<StateNode>,
    pub edges: Vec<StateEdge>,
    pub truncated: bool,
}

pub const DEFAULT_MAX_NODES: usize = 150;
pub const DEFAULT_MAX_DEPTH: usize = 50;

pub struct RedexVisitor<'a> {
    arena: &'a Arena,
    current_path: Vec<NodeKey>,
    redexes: Vec<Vec<NodeKey>>,
}

impl RedexVisitor<'_> {
    fn record_if_redex(&mut self, key: NodeKey) {
        self.current_path.push(key);
        if inspect_redex(self.arena, &self.current_path).is_some() {
            self.redexes.push(self.current_path.clone());
        }
        self.current_path.pop();
    }
}

impl<'a> Visitor<'a> for RedexVisitor<'a> {
    fn arena(&self) -> &'a Arena {
        self.arena
    }

    fn visit_app(&mut self, key: NodeKey, lhs: NodeKey, rhs: NodeKey) {
        self.current_path.push(key);
        self.visit_node(lhs);
        self.current_path.pop();

        let old_path = std::mem::take(&mut self.current_path);
        self.visit_node(rhs);
        self.current_path = old_path;
    }

    fn visit_comb(&mut self, key: NodeKey, _comb: NodeComb) {
        self.record_if_redex(key);
    }

    fn visit_prim(&mut self, key: NodeKey, _prim: &'a Literal) {
        self.record_if_redex(key);
    }
}

fn find_applicative_redex(arena: &Arena, root: NodeKey) -> Option<Vec<NodeKey>> {
    let mut spine = Vec::new();
    let mut args = Vec::new();
    let mut cur = root;

    loop {
        spine.push(cur);
        match arena.get(cur).ok()? {
            Node::App(lhs, rhs) => {
                args.push(*rhs);
                cur = *lhs;
            }
            _ => break,
        }
    }

    args.reverse();

    if let Some(redex) = inspect_redex(arena, &spine) {
        for &arg in args.iter().take(redex.args.len()) {
            if let Some(inner) = find_applicative_redex(arena, arg) {
                return Some(inner);
            }
        }
        return Some(spine);
    }

    for &arg in &args {
        if let Some(inner) = find_applicative_redex(arena, arg) {
            return Some(inner);
        }
    }

    None
}

fn collect_path_edges(next_map: &HashMap<usize, usize>) -> HashSet<(usize, usize)> {
    let mut path_edges = HashSet::new();
    let mut visited = HashSet::from([0usize]);
    let mut cur = 0usize;

    while let Some(&next) = next_map.get(&cur) {
        path_edges.insert((cur, next));
        if !visited.insert(next) {
            break;
        }
        cur = next;
    }
    path_edges
}

pub fn generate_state_space(input: &str) -> Result<StateSpace, ReductionError> {
    generate_state_space_bounded(input, DEFAULT_MAX_NODES, DEFAULT_MAX_DEPTH)
}

pub fn generate_state_space_bounded(
    input: &str,
    max_nodes: usize,
    max_depth: usize,
) -> Result<StateSpace, ReductionError> {
    let root = lexor_parser::parse_ski(input)?;
    let initial_engine = Engine::from_tree(root);

    let mut states = Vec::new();
    let mut edges = Vec::new();
    let mut edge_set = HashSet::new();
    let mut state_map: HashMap<String, usize> = HashMap::new();
    let mut normal_next: HashMap<usize, usize> = HashMap::new();
    let mut app_next: HashMap<usize, usize> = HashMap::new();
    let mut queue = VecDeque::new();
    let mut truncated = false;

    let initial_expr = format!("{}", EngineView::from_engine(&initial_engine));
    states.push(StateNode {
        id: 0,
        expression: initial_expr.clone(),
    });
    state_map.insert(initial_expr, 0);
    queue.push_back((0, initial_engine, 0));

    while let Some((state_id, engine, depth)) = queue.pop_front() {
        if depth >= max_depth {
            truncated = true;
            continue;
        }

        let mut visitor = RedexVisitor {
            arena: &engine.arena,
            current_path: Vec::new(),
            redexes: Vec::new(),
        };
        visitor.visit_node(engine.root);

        let applicative_spine = find_applicative_redex(&engine.arena, engine.root);

        for (idx, spine) in visitor.redexes.into_iter().enumerate() {
            let is_app_choice = applicative_spine.as_ref() == Some(&spine);

            let mut next_engine = engine.clone();
            next_engine.spine = spine.clone();
            let _ = next_engine.reduce()?;
            next_engine.spine.clear();

            let next_expr = format!("{}", EngineView::from_engine(&next_engine));

            let next_id = if let Some(&id) = state_map.get(&next_expr) {
                id
            } else {
                if states.len() >= max_nodes {
                    truncated = true;
                    continue;
                }

                let id = states.len();
                states.push(StateNode {
                    id,
                    expression: next_expr.clone(),
                });
                state_map.insert(next_expr, id);
                queue.push_back((id, next_engine, depth.saturating_add(1)));
                id
            };

            if idx == 0 {
                normal_next.insert(state_id, next_id);
            }
            if is_app_choice {
                app_next.insert(state_id, next_id);
            }

            if edge_set.insert((state_id, next_id)) {
                let mut transition_engine = engine.clone();
                transition_engine.spine = spine;
                let transition_tokens = EngineView::from_engine(&transition_engine).tokenize();

                edges.push(StateEdge {
                    from: state_id,
                    to: next_id,
                    is_normal_order: false,
                    is_applicative_order: false,
                    transition_tokens,
                });
            }
        }
    }

    let normal_edges = collect_path_edges(&normal_next);
    let app_edges = collect_path_edges(&app_next);
    for edge in &mut edges {
        edge.is_normal_order = normal_edges.contains(&(edge.from, edge.to));
        edge.is_applicative_order = app_edges.contains(&(edge.from, edge.to));
    }

    Ok(StateSpace {
        nodes: states,
        edges,
        truncated,
    })
}

#[cfg(test)]
mod tests {
    #![expect(clippy::unwrap_used)]
    use super::*;

    #[test]
    fn state_space_marks_normal_and_applicative_paths() {
        // S K I 1 -> K 1 (I 1) (shared), then normal: -> 1; applicative: -> K 1 1 -> 1
        let space = generate_state_space("S K I 1").unwrap();
        assert_eq!(space.nodes.len(), 4);
        assert_eq!(space.edges.len(), 4);
        assert!(!space.truncated);

        let norm_count = space.edges.iter().filter(|e| e.is_normal_order).count();
        let app_count = space.edges.iter().filter(|e| e.is_applicative_order).count();
        let both_count = space
            .edges
            .iter()
            .filter(|e| e.is_normal_order && e.is_applicative_order)
            .count();

        assert_eq!(norm_count, 2);
        assert_eq!(app_count, 3);
        assert_eq!(both_count, 1);
    }

    #[test]
    fn state_space_truncates_at_node_limit() {
        let space = generate_state_space_bounded("+ (+ 1 2) (+ 3 4)", 3, 50).unwrap();
        assert_eq!(space.nodes.len(), 3);
        assert!(space.truncated);
    }
}
