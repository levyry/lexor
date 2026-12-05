#![allow(
    clippy::unwrap_used,
    clippy::expect_used,
    clippy::arithmetic_side_effects,
    clippy::indexing_slicing,
    clippy::as_conversions
)]

use std::hint::black_box;

use criterion::{BenchmarkId, Criterion, criterion_group, criterion_main};
use lexor_core::combinator::Combinator;
use lexor_reducer::SkiReductionStrat;
use proptest::{
    prelude::*,
    strategy::ValueTree,
    test_runner::TestRunner,
};

fn ski_leaf() -> impl Strategy<Value = Combinator> {
    prop_oneof![
        Just(Combinator::S),
        Just(Combinator::K),
        Just(Combinator::I),
        Just(Combinator::B),
        Just(Combinator::C),
    ]
}

fn ski_of_size(leaves: usize) -> BoxedStrategy<Combinator> {
    if leaves <= 1 {
        ski_leaf().boxed()
    } else {
        (1..leaves)
            .prop_flat_map(move |left| (ski_of_size(left), ski_of_size(leaves - left)))
            .prop_map(|(l, r)| l & r)
            .boxed()
    }
}

fn large_ski_strategy() -> impl Strategy<Value = Combinator> {
    ski_leaf().prop_recursive(10, 150, 4, |inner| {
        (inner.clone(), inner).prop_map(|(l, r)| l & r)
    })
}

fn sample_batch<S: Strategy>(runner: &mut TestRunner, strat: &S, count: usize) -> Vec<S::Value> {
    (0..count)
        .map(|_| strat.new_tree(runner).unwrap().current())
        .collect()
}

fn bench_random_ski_reduction(c: &mut Criterion) {
    let mut group = c.benchmark_group("random_ski_reduction");
    let sizes = [5usize, 10, 20, 30, 50];
    let samples_per_size = 25;
    let max_steps = Some(500);
    let max_nodes = Some(50_000);
    let mut runner = TestRunner::deterministic();

    for &size in &sizes {
        let strat = ski_of_size(size);
        let inputs = sample_batch(&mut runner, &strat, samples_per_size);

        group.bench_with_input(BenchmarkId::new("shared", size), &inputs, |b, batch| {
            b.iter(|| {
                for expr in batch {
                    let res = SkiReductionStrat::NormalForm.reduce_ast_ref_bounded_with_metrics(
                        black_box(expr),
                        max_steps,
                        max_nodes,
                        true,
                        size * 4,
                    );
                    let _ = black_box(res);
                }
            });
        });

        group.bench_with_input(BenchmarkId::new("unshared", size), &inputs, |b, batch| {
            b.iter(|| {
                for expr in batch {
                    let res = SkiReductionStrat::NormalForm.reduce_ast_ref_bounded_with_metrics(
                        black_box(expr),
                        max_steps,
                        max_nodes,
                        false,
                        size * 4,
                    );
                    let _ = black_box(res);
                }
            });
        });
    }

    let large_inputs = sample_batch(&mut runner, &large_ski_strategy(), 40);
    group.bench_with_input(
        BenchmarkId::new("shared", "prop_recursive_large"),
        &large_inputs,
        |b, batch| {
            b.iter(|| {
                for expr in batch {
                    let res = SkiReductionStrat::NormalForm.reduce_ast_ref_bounded_with_metrics(
                        black_box(expr),
                        max_steps,
                        max_nodes,
                        true,
                        256,
                    );
                    let _ = black_box(res);
                }
            });
        },
    );

    group.finish();
}

criterion_group!(benches, bench_random_ski_reduction);
criterion_main!(benches);
