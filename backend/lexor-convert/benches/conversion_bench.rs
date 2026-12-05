#![allow(
    clippy::unwrap_used,
    clippy::expect_used,
    clippy::arithmetic_side_effects,
    clippy::indexing_slicing,
    clippy::as_conversions
)]

use std::hint::black_box;

use criterion::{BenchmarkId, Criterion, criterion_group, criterion_main};
use lexor_convert::{convert_ski_to_lambda, kiselyov, naive};
use lexor_core::{combinator::Combinator, de_bruijn::DeBruijn};
use proptest::{
    prelude::*,
    strategy::ValueTree,
    test_runner::TestRunner,
};

fn ski_of_size(leaves: usize) -> BoxedStrategy<Combinator> {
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

fn closed_debruijn_of_size(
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

    let remaining = target_nodes - 1;
    let app_strat = (1..remaining)
        .prop_flat_map(move |left| {
            (
                closed_debruijn_of_size(left, cur_depth, max_depth),
                closed_debruijn_of_size(remaining - left, cur_depth, max_depth),
            )
        })
        .prop_map(|(l, r)| DeBruijn::App(Box::new(l), Box::new(r)));

    if cur_depth < max_depth {
        let abs_strat = closed_debruijn_of_size(remaining, cur_depth + 1, max_depth)
            .prop_map(|b| DeBruijn::Abs(Box::new(b)));
        prop_oneof![1 => abs_strat, 3 => app_strat].boxed()
    } else {
        app_strat.boxed()
    }
}

fn sample_batch<S: Strategy>(runner: &mut TestRunner, strat: &S, count: usize) -> Vec<S::Value> {
    (0..count)
        .map(|_| strat.new_tree(runner).unwrap().current())
        .collect()
}

fn bench_ski_to_lambda(c: &mut Criterion) {
    let mut group = c.benchmark_group("random_ski_to_lambda");
    let sizes = [5usize, 10, 20, 30, 50];
    let mut runner = TestRunner::deterministic();

    for &size in &sizes {
        let strat = ski_of_size(size);
        let inputs: Vec<String> = sample_batch(&mut runner, &strat, 25)
            .into_iter()
            .map(|c| c.to_string())
            .collect();

        group.bench_with_input(BenchmarkId::from_parameter(size), &inputs, |b, batch| {
            b.iter(|| {
                for expr in batch {
                    let _ = black_box(convert_ski_to_lambda(black_box(expr)));
                }
            });
        });
    }
    group.finish();
}

fn bench_lambda_to_ski(c: &mut Criterion) {
    let mut group = c.benchmark_group("random_lambda_to_ski");
    let sizes = [5usize, 10, 15, 20, 30];
    let mut runner = TestRunner::deterministic();

    for &size in &sizes {
        let strat = closed_debruijn_of_size(size, 0, 5);
        let inputs = sample_batch(&mut runner, &strat, 25);

        group.bench_with_input(BenchmarkId::new("kiselyov", size), &inputs, |b, batch| {
            b.iter(|| {
                for term in batch {
                    let _ = black_box(kiselyov::compile(black_box(term)));
                }
            });
        });

        group.bench_with_input(BenchmarkId::new("naive", size), &inputs, |b, batch| {
            b.iter(|| {
                for term in batch {
                    let _ = black_box(naive::compile(black_box(term)));
                }
            });
        });
    }
    group.finish();
}

criterion_group!(benches, bench_ski_to_lambda, bench_lambda_to_ski);
criterion_main!(benches);
