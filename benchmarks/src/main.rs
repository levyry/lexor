mod alloc;
mod generators;
mod rec_engine;

use std::{
    fs::{self, File},
    io::{BufWriter, Write},
    path::Path,
};

use alloc::measure;
use generators::{
    applicative_path_len, build_duplication_chain, closed_debruijn_of_size, debruijn_stats,
    depth_debruijn_strategy, sample_one, shortest_path_to_nf, ski_of_size,
};
use lexor_convert::{kiselyov, naive};
use lexor_core::combinator::Combinator;
use lexor_parser::parse_ski;
use lexor_reducer::{SkiReductionStrat, generate_state_space_bounded};
use proptest::test_runner::TestRunner;
use rec_engine::reduce_normal_form;

fn run_arena(expr: &Combinator, steps: usize, nodes: usize, share: bool) -> (usize, bool, usize) {
    let m = SkiReductionStrat::NormalForm
        .reduce_ast_ref_bounded_with_metrics(expr, Some(steps), Some(nodes), share, 0)
        .unwrap();
    (m.steps, m.terminated, m.arena_nodes)
}

fn verify_recursive_matches_arena() {
    let mut runner = TestRunner::deterministic();
    let mut term_count = 0;

    for i in 0..200 {
        let expr = sample_one(&mut runner, &ski_of_size(1 + (i % 12)));
        let expr_str = expr.to_string();
        let arena_res = SkiReductionStrat::NormalForm.reduce_bounded(&expr_str, Some(300), false);
        let (rec_res, rec_steps, rec_ok) = reduce_normal_form(&expr, 300, 50_000);

        match arena_res {
            Ok(arena_str) => {
                assert!(rec_ok, "Recursive engine exceeded steps on {expr_str}");
                let rec_str = SkiReductionStrat::NormalForm
                    .reduce_bounded(&rec_res.to_string(), Some(1), false)
                    .unwrap();
                assert_eq!(arena_str, rec_str, "Mismatch on {expr_str}");
                let m = SkiReductionStrat::NormalForm
                    .reduce_ast_ref_with_metrics(&expr, Some(300), false, 0)
                    .unwrap();
                assert_eq!(m.steps, rec_steps, "Step mismatch on {expr_str}");
                term_count += 1;
            }
            Err(_) => assert!(!rec_ok, "Arena exceeded steps but rec halted on {expr_str}"),
        }
    }
    println!("[verify] Recursive reducer matches Arena 100% across 200 terms ({term_count} terminating).");
}

fn bench_ski_reduction(out_dir: &Path) {
    let path = out_dir.join("ski_reduction_ast.csv");
    let mut w = BufWriter::new(File::create(&path).unwrap());
    writeln!(w, "size,sample_id,engine,steps,terminated,runtime_ns,peak_bytes,total_bytes,alloc_count,final_nodes").unwrap();

    let sizes = [1usize, 2, 3, 4, 5, 6, 7, 8, 9, 10, 15, 20, 25, 30, 35, 40, 45, 50];
    let mut runner = TestRunner::deterministic();

    for &size in &sizes {
        let strat = ski_of_size(size);
        for id in 0..80 {
            let expr = sample_one(&mut runner, &strat);
            let ((rec_out, rec_steps, rec_term), rec_ns, rec_a) =
                measure(3, || reduce_normal_form(&expr, 500, 50_000));
            let rec_nodes = rec_out.stats().node_count;
            drop(rec_out);

            let runs = [
                ("recursive", ((rec_steps, rec_term, rec_nodes), rec_ns, rec_a)),
                ("arena_unshared", measure(3, || run_arena(&expr, 500, 50_000, false))),
                ("arena_shared", measure(3, || run_arena(&expr, 500, 50_000, true))),
            ];
            for (name, ((steps, term, nodes), ns, a)) in runs {
                writeln!(
                    w,
                    "{size},{id},{name},{steps},{},{ns},{},{},{},{nodes}",
                    u8::from(term), a.peak_bytes, a.total_bytes, a.alloc_count
                )
                .unwrap();
            }
        }
    }
    println!("[bench 1] Wrote {}", path.display());
}

fn bench_arena_sharing(out_dir: &Path) {
    let path = out_dir.join("arena_sharing_vs_depth.csv");
    let mut w = BufWriter::new(File::create(&path).unwrap());
    writeln!(w, "depth,engine,steps,terminated,runtime_ns,peak_bytes,total_bytes,alloc_count,arena_nodes").unwrap();

    println!("\n=== SHARING STRESS SWEEP: dup^d(1 + 1), dup = S (+) I ===");
    for depth in 1usize..=12 {
        let expr = build_duplication_chain(depth);
        let expected = (1i64 << (depth + 1)).to_string();
        assert_eq!(
            SkiReductionStrat::NormalForm
                .reduce_bounded(&expr.to_string(), Some(50_000), true)
                .unwrap(),
            expected
        );

        let shared = measure(5, || run_arena(&expr, 50_000, 150_000, true));
        let unshared = measure(5, || run_arena(&expr, 50_000, 150_000, false));
        let ((rec_out, rec_steps, rec_term), rec_ns, rec_a) =
            measure(5, || reduce_normal_form(&expr, 50_000, 150_000));
        let rec = ((rec_steps, rec_term, rec_out.stats().node_count), rec_ns, rec_a);
        drop(rec_out);

        for (name, ((steps, term, nodes), ns, a)) in [
            ("arena_shared", shared),
            ("arena_unshared", unshared),
            ("recursive", rec),
        ] {
            assert!(term);
            writeln!(
                w,
                "{depth},{name},{steps},1,{ns},{},{},{},{nodes}",
                a.peak_bytes, a.total_bytes, a.alloc_count
            )
            .unwrap();
        }
        println!(
            "  d={depth:>2} (2^{:>2}={:>5}) | shared: {:>3} steps, {:>6.1} us | unshared: {:>5} steps, {:>7.1} us | rec: {:>5} steps, {:>7.1} us",
            depth + 1, expected,
            shared.0.0, shared.1 as f64 / 1e3,
            unshared.0.0, unshared.1 as f64 / 1e3,
            rec.0.0, rec.1 as f64 / 1e3,
        );
    }
    println!("[bench 2] Wrote {}", path.display());
}

fn bench_lambda_to_ski(out_dir: &Path) {
    let mut runner = TestRunner::deterministic();

    let path_size = out_dir.join("lambda_to_ski_by_size.csv");
    let mut w = BufWriter::new(File::create(&path_size).unwrap());
    writeln!(w, "target_size,lambda_nodes,lambda_depth,sample_id,algorithm,ski_leaves,ski_nodes,ski_depth,exceeded_limit,runtime_ns,peak_bytes,total_bytes,alloc_count").unwrap();

    for target_size in [3usize, 5, 8, 10, 15, 20, 25, 30, 35, 40, 45, 50] {
        let strat = closed_debruijn_of_size(target_size, 0, 5);
        for id in 0..60 {
            let db = sample_one(&mut runner, &strat);
            let (lam_nodes, lam_depth) = debruijn_stats(&db);

            let (k_out, k_ns, ka) = measure(3, || kiselyov::compile(&db).unwrap());
            let k_st = k_out.stats();
            drop(k_out);
            writeln!(
                w,
                "{target_size},{lam_nodes},{lam_depth},{id},kiselyov,{},{},{},0,{k_ns},{},{},{}",
                k_st.leaf_count, k_st.node_count, k_st.tree_depth,
                ka.peak_bytes, ka.total_bytes, ka.alloc_count
            )
            .unwrap();

            let (n_out, n_ns, na) = measure(3, || naive::compile(&db));
            let (nl, nn, nd, ex) = n_out
                .ok()
                .map_or((0, 0, 0, 1u8), |c| {
                    let s = c.stats();
                    (s.leaf_count, s.node_count, s.tree_depth, 0)
                });
            writeln!(
                w,
                "{target_size},{lam_nodes},{lam_depth},{id},naive,{nl},{nn},{nd},{ex},{n_ns},{},{},{}",
                na.peak_bytes, na.total_bytes, na.alloc_count
            )
            .unwrap();
        }
    }
    println!("[bench 3A] Wrote {}", path_size.display());

    let path_depth = out_dir.join("lambda_to_ski_by_depth.csv");
    let mut wd = BufWriter::new(File::create(&path_depth).unwrap());
    writeln!(wd, "depth,lambda_nodes,sample_id,algorithm,ski_leaves,ski_nodes,exceeded_limit,runtime_ns,peak_bytes,total_bytes").unwrap();

    for depth in 1usize..=8 {
        let strat = depth_debruijn_strategy(depth, 5);
        for id in 0..50 {
            let db = sample_one(&mut runner, &strat);
            let (lam_nodes, _) = debruijn_stats(&db);

            let (k_out, k_ns, ka) = measure(1, || kiselyov::compile(&db).unwrap());
            let k_st = k_out.stats();
            drop(k_out);
            writeln!(
                wd,
                "{depth},{lam_nodes},{id},kiselyov,{},{},0,{k_ns},{},{}",
                k_st.leaf_count, k_st.node_count, ka.peak_bytes, ka.total_bytes
            )
            .unwrap();

            let (n_out, n_ns, na) = measure(1, || naive::compile(&db));
            let (nl, nn, ex) = n_out
                .ok()
                .map_or((0, 0, 1u8), |c| {
                    let s = c.stats();
                    (s.leaf_count, s.node_count, 0)
                });
            writeln!(
                wd,
                "{depth},{lam_nodes},{id},naive,{nl},{nn},{ex},{n_ns},{},{}",
                na.peak_bytes, na.total_bytes
            )
            .unwrap();
        }
    }
    println!("[bench 3B] Wrote {}", path_depth.display());
}

fn bench_thesis_tables(out_dir: &Path) {
    let path = out_dir.join("thesis_tables.csv");
    let mut w = BufWriter::new(File::create(&path).unwrap());
    writeln!(w, "category,name,mode,steps,terminated,runtime_us,peak_bytes,total_bytes,alloc_count,extra").unwrap();

    let sharing_cases = [
        ("S I I ((6 * 7) + 15)", "S I I ((6 * 7) + 15)"),
        ("Church 2^3", "(S(S(KS)K)(S(S(KS)K)(S(S(KS)K)I)))(S(S(KS)K)I)"),
        (
            "Church 6!",
            "(S(S(KS)K)(S(K(S(S(KS)K)(S(S(KS)K)(S(S(KS)K)(S(S(KS)K)(S(S(KS)K)I))))))(S(S(KS)K)(S(S(KS)K)(S(S(KS)K)(S(S(KS)K)(S(S(KS)K)(S(S(KS)K)I))))))))(S(K(S(S(KS)K)I))(S(S(KS)K)(S(S(KS)K)(S(S(KS)K)(S(S(KS)K)(S(S(KS)K)I))))))",
        ),
        ("Ackermann A(2,2)", "(S(S(KS)K)(S(S(KS)K)I))(S(S(KS)K)I)(S(S(KS)K)I)"),
    ];

    println!("\n=== THESIS TABLE 4.1 (Sharing vs Unshared vs Recursive) ===");
    for (name, expr_str) in sharing_cases {
        let ast = parse_ski(expr_str).unwrap();
        let ((rec_out, rec_steps, rec_term), rec_ns, rec_a) =
            measure(51, || reduce_normal_form(&ast, 200_000, 150_000));
        let rec_nodes = rec_out.stats().node_count;
        drop(rec_out);
        let runs = [
            ("arena_shared", "arena_nodes", measure(51, || run_arena(&ast, 200_000, 150_000, true))),
            ("arena_unshared", "arena_nodes", measure(51, || run_arena(&ast, 200_000, 150_000, false))),
            ("recursive", "final_nodes", ((rec_steps, rec_term, rec_nodes), rec_ns, rec_a)),
        ];
        for (mode, label, ((steps, term, nodes), ns, a)) in runs {
            writeln!(
                w,
                "sharing,\"{name}\",{mode},{steps},{},{:.2},{},{},{},{label}={nodes}",
                u8::from(term), ns as f64 / 1e3, a.peak_bytes, a.total_bytes, a.alloc_count
            )
            .unwrap();
        }
    }

    println!("\n=== THESIS TABLE 4.2 (WHNF vs NF vs Applicative vs Shortest Path vs State Space) ===");
    for expr_str in [
        "K (10 + 20) (99 * 99)",
        "K I ((S I I)(S I I))",
        "I S (K I (I K)) (S K I K)",
    ] {
        let ast = parse_ski(expr_str).unwrap();
        let m_whnf = SkiReductionStrat::WeakHeadNormalForm
            .reduce_ast_ref_with_metrics(&ast, Some(5_000), true, 0)
            .unwrap();
        let m_nf = SkiReductionStrat::NormalForm
            .reduce_ast_ref_with_metrics(&ast, Some(5_000), true, 0)
            .unwrap();
        let ss = generate_state_space_bounded(expr_str, 500, 50).unwrap();
        let extra = format!(
            "whnf={};nf={};app={:?};shortest={:?};ss_nodes={};ss_edges={};truncated={}",
            m_whnf.steps,
            m_nf.steps,
            applicative_path_len(&ss),
            shortest_path_to_nf(&ss),
            ss.nodes.len(),
            ss.edges.len(),
            ss.truncated
        );
        writeln!(w, "strategy,\"{expr_str}\",summary,{},1,0,0,0,0,\"{extra}\"", m_nf.steps).unwrap();
        println!("  {expr_str:<32} | {extra}");
    }
    println!("[bench 4] Wrote {}", path.display());
}

fn main() {
    let out_dir = Path::new("data");
    fs::create_dir_all(out_dir).unwrap();

    verify_recursive_matches_arena();
    bench_ski_reduction(out_dir);
    bench_arena_sharing(out_dir);
    bench_lambda_to_ski(out_dir);
    bench_thesis_tables(out_dir);
}
