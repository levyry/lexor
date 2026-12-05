mod alloc;
mod rec_engine;

use lexor_parser::parse_ski;
use lexor_reducer::SkiReductionStrat;

use crate::alloc::measure;
use crate::rec_engine::reduce_normal_form;

fn main() {
    for expr in [
        "S I I ((6 * 7) + 15)",
        "K (10 + 20) (99 * 99)",
        "(S(S(KS)K)(S(S(KS)K)I))(S(S(KS)K)I)(S(S(KS)K)I)",
    ] {
        let ast = parse_ski(expr).unwrap();
        let ((rec_nf, rec_steps, _), rec_ns, rec_alloc) =
            measure(15, || reduce_normal_form(&ast, 100_000, 100_000));
        let (arena_m, arena_ns, arena_alloc) = measure(15, || {
            SkiReductionStrat::NormalForm
                .reduce_ast_ref_bounded_with_metrics(&ast, Some(100_000), Some(100_000), false, 0)
                .unwrap()
        });
        assert!(arena_m.terminated);
        assert_eq!(rec_steps, arena_m.steps);
        let _ = rec_nf;
        println!(
            "{expr}: steps={rec_steps} | rec={}us ({} allocs) | arena={}us ({} allocs)",
            rec_ns / 1000,
            rec_alloc.alloc_count,
            arena_ns / 1000,
            arena_alloc.alloc_count
        );
    }
}
