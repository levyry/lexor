use std::collections::VecDeque;

use lexor_core::{
    combinator::Combinator,
    de_bruijn::DeBruijn,
    literal::{ArithOp, Literal},
};
use proptest::{prelude::*, strategy::ValueTree, test_runner::TestRunner};

pub fn ski_of_size(leaves: usize) -> BoxedStrategy<Combinator> {
    if leaves <= 1 {
        prop_oneof![
            Just(Combinator::S),
            Just(Combinator::K),
            Just(Combinator::I),
            Just(Combinator::B),
            Just(Combinator::C),
        ]
        .boxed()
    } else {
        (1..leaves)
            .prop_flat_map(move |left| (ski_of_size(left), ski_of_size(leaves - left)))
            .prop_map(|(l, r)| l & r)
            .boxed()
    }
}

pub fn closed_debruijn_of_size(
    target_nodes: usize,
    cur_depth: usize,
    max_depth: usize,
) -> BoxedStrategy<DeBruijn> {
    if cur_depth == 0 {
        return closed_debruijn_of_size(target_nodes.saturating_sub(1), 1, max_depth)
            .prop_map(|body| DeBruijn::Abs(Box::new(body)))
            .boxed();
    }
    if target_nodes <= 1 {
        return (0..cur_depth).prop_map(DeBruijn::BVar).boxed();
    }
    if target_nodes == 2 {
        return if cur_depth < max_depth {
            (0..=cur_depth)
                .prop_map(|idx| DeBruijn::Abs(Box::new(DeBruijn::BVar(idx))))
                .boxed()
        } else {
            (0..cur_depth, 0..cur_depth)
                .prop_map(|(a, b)| {
                    DeBruijn::App(Box::new(DeBruijn::BVar(a)), Box::new(DeBruijn::BVar(b)))
                })
                .boxed()
        };
    }

    let rem = target_nodes - 1;
    let app = (1..rem)
        .prop_flat_map(move |left| {
            (
                closed_debruijn_of_size(left, cur_depth, max_depth),
                closed_debruijn_of_size(rem - left, cur_depth, max_depth),
            )
        })
        .prop_map(|(l, r)| DeBruijn::App(Box::new(l), Box::new(r)));

    if cur_depth < max_depth {
        let abs = closed_debruijn_of_size(rem, cur_depth + 1, max_depth)
            .prop_map(|b| DeBruijn::Abs(Box::new(b)));
        prop_oneof![1 => abs, 3 => app].boxed()
    } else {
        app.boxed()
    }
}

pub fn depth_debruijn_strategy(depth: usize, body_leaves: usize) -> BoxedStrategy<DeBruijn> {
    fn body(leaves: usize, depth: usize) -> BoxedStrategy<DeBruijn> {
        if leaves <= 1 {
            (0..depth).prop_map(DeBruijn::BVar).boxed()
        } else {
            (1..leaves)
                .prop_flat_map(move |left| (body(left, depth), body(leaves - left, depth)))
                .prop_map(|(l, r)| DeBruijn::App(Box::new(l), Box::new(r)))
                .boxed()
        }
    }

    body(body_leaves, depth)
        .prop_map(move |mut t| {
            for _ in 0..depth {
                t = DeBruijn::Abs(Box::new(t));
            }
            t
        })
        .boxed()
}

pub fn sample_one<S: Strategy>(runner: &mut TestRunner, strat: &S) -> S::Value {
    strat.new_tree(runner).unwrap().current()
}

pub fn debruijn_stats(d: &DeBruijn) -> (usize, usize) {
    match d {
        DeBruijn::BVar(_) | DeBruijn::FVar(_) | DeBruijn::Primitive(_) => (1, 0),
        DeBruijn::Abs(b) => {
            let (n, dp) = debruijn_stats(b);
            (1 + n, 1 + dp)
        }
        DeBruijn::App(a, b) => {
            let (na, da) = debruijn_stats(a);
            let (nb, db) = debruijn_stats(b);
            (1 + na + nb, da.max(db))
        }
    }
}

pub fn build_duplication_chain(depth: usize) -> Combinator {
    let one = || Combinator::Primitive(Literal::Num(1));
    let add = || Combinator::Primitive(Literal::Op(ArithOp::Add));
    let mut term = (add() & one()) & one();
    for _ in 0..depth {
        term = ((Combinator::S & add()) & Combinator::I) & term;
    }
    term
}

pub fn shortest_path_to_nf(ss: &lexor_reducer::StateSpace) -> Option<usize> {
    let mut adj = vec![Vec::new(); ss.nodes.len()];
    for e in &ss.edges {
        adj[e.from].push(e.to);
    }
    let mut seen = vec![false; ss.nodes.len()];
    let mut q = VecDeque::from([(0usize, 0usize)]);
    seen[0] = true;
    while let Some((u, d)) = q.pop_front() {
        if adj[u].is_empty() {
            return Some(d);
        }
        for &v in &adj[u] {
            if !seen[v] {
                seen[v] = true;
                q.push_back((v, d + 1));
            }
        }
    }
    None
}

pub fn applicative_path_len(ss: &lexor_reducer::StateSpace) -> Option<usize> {
    let mut out_deg = vec![0usize; ss.nodes.len()];
    for e in &ss.edges {
        out_deg[e.from] += 1;
    }
    let mut seen = vec![false; ss.nodes.len()];
    let mut cur = 0usize;
    let mut steps = 0usize;
    while !seen[cur] {
        seen[cur] = true;
        if out_deg[cur] == 0 {
            return Some(steps);
        }
        let next = ss.edges.iter().find(|e| e.from == cur && e.is_applicative_order)?;
        cur = next.to;
        steps += 1;
    }
    None
}
