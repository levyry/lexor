use crate::{
    graph::{ApiGraphNodeKind, NodeData},
    request::ReductionRequest,
    response::{
        ApiStateEdge, ApiStateNode, ApiStateSpace, CompiledSkiVariant, GraphStep,
        LambdaToSkiResponse, ReductionResponse, ReductionStep, SkiToLambdaResponse,
    },
    visual::RenderToken,
};
use lexor_convert::ConversionError;
use lexor_core::{Literal, combinator::Combinator, de_bruijn::DeBruijn};
use lexor_reducer::{EngineGraphNodeKind, EngineView};
use serde::{Deserialize, Serialize};
use wasm_bindgen::prelude::wasm_bindgen;

pub mod graph;
pub mod request;
pub mod response;
pub mod source_id;
pub mod visual;

pub use lexor_reducer::SkiReductionStrat;
pub use source_id::SourceID;

#[derive(Debug, Serialize, Deserialize, Clone, PartialEq, Eq, PartialOrd, Ord, Hash)]
#[serde(tag = "type")]
pub enum WorkerTask {
    Reduction(ReductionRequest),
    SkiToLambda {
        source_id: SourceID,
        input: String,
    },
    LambdaToSki {
        source_id: SourceID,
        input: String,
    },
    DesugarChurch {
        source_id: SourceID,
        input: String,
    },
    StateSpace {
        source_id: SourceID,
        input: String,
        #[serde(default)]
        max_nodes: Option<usize>,
        #[serde(default)]
        max_depth: Option<usize>,
    },
}

#[derive(Debug, Serialize, Deserialize, Clone, PartialEq, Eq, PartialOrd, Ord, Hash)]
#[serde(tag = "type")]
pub enum WorkerResult {
    Reduction(ReductionResponse),
    SkiToLambda(SkiToLambdaResponse),
    LambdaToSki(LambdaToSkiResponse),
    DesugarChurch {
        source_id: SourceID,
        result: String,
    },
    StateSpace {
        source_id: SourceID,
        result: Result<ApiStateSpace, String>,
    },
}

#[must_use]
pub fn reduce_expression(req: &ReductionRequest) -> ReductionResponse {
    if req.input.trim().is_empty() {
        return ReductionResponse {
            source_id: req.source_id,
            result: None,
            steps: req.wants_steps.then_some(vec![]),
            graph_nodes: req.wants_graph.then_some(vec![]),
            error: None,
        };
    }

    let effective_input = if req.desugar_church {
        lexor_parser::parse_ski(&req.input).map_or_else(
            |_| req.input.clone(),
            |ast| ast.desugar_church().to_string(),
        )
    } else {
        req.input.clone()
    };

    if !req.wants_steps && !req.wants_graph {
        return match req.strategy.reduce_bounded(
            &effective_input,
            req.max_steps,
            req.share_subtrees,
        ) {
            Ok(final_expr) => ReductionResponse {
                source_id: req.source_id,
                result: Some(final_expr),
                steps: None,
                graph_nodes: None,
                error: None,
            },
            Err(err) => ReductionResponse {
                source_id: req.source_id,
                result: None,
                steps: None,
                graph_nodes: None,
                error: Some(err.to_string()),
            },
        };
    }

    let mut steps: Vec<ReductionStep> = vec![];
    let mut graph: Vec<GraphStep> = vec![];

    let result = req.strategy.reduce_with_bounded(
        &effective_input,
        req.max_steps,
        req.share_subtrees,
        |view: EngineView| {
                if req.wants_steps {
                    let step_tokens = view
                        .tokenize()
                        .into_iter()
                        .map(|t| RenderToken {
                            text: t.text,
                            style: t.role.into(),
                            node_key: t.key,
                        })
                        .collect();

                    steps.push(step_tokens);
                }

                if req.wants_graph {
                    let api_graph: Vec<NodeData> = view
                        .extract_graph()
                        .into_iter()
                        .map(|node| NodeData {
                            id: node.id,
                            kind: match node.kind {
                                EngineGraphNodeKind::App => ApiGraphNodeKind::App,
                                EngineGraphNodeKind::Comb(c) => ApiGraphNodeKind::Comb(c.into()),
                                EngineGraphNodeKind::Prim(Literal::Num(n)) => {
                                    ApiGraphNodeKind::Num(n)
                                }
                                EngineGraphNodeKind::Prim(Literal::Op(op)) => {
                                    ApiGraphNodeKind::Op(op.to_string())
                                }
                            },
                            children: node.children,
                        })
                        .collect();

                    graph.push(api_graph);
                }
            });

    match result {
        Ok(final_expr) => ReductionResponse {
            source_id: req.source_id,
            result: Some(final_expr),
            steps: req.wants_steps.then_some(steps),
            graph_nodes: req.wants_graph.then_some(graph),
            error: None,
        },
        Err(err) => ReductionResponse {
            source_id: req.source_id,
            result: None,
            steps: None,
            graph_nodes: None,
            error: Some(err.to_string()),
        },
    }
}

#[must_use]
pub fn convert_ski_to_lambda_response(source_id: SourceID, input: &str) -> SkiToLambdaResponse {
    if input.trim().is_empty() {
        return SkiToLambdaResponse {
            source_id,
            lambda: None,
            stats: None,
            error: None,
        };
    }

    match lexor_convert::convert_ski_to_lambda_with_stats(input) {
        Ok((lambda, stats)) => SkiToLambdaResponse {
            source_id,
            lambda: Some(lambda),
            stats: Some(stats),
            error: None,
        },
        Err(err) => SkiToLambdaResponse {
            source_id,
            lambda: None,
            stats: None,
            error: Some(err.to_string()),
        },
    }
}

fn build_compiled_variant(res: Result<Combinator, ConversionError>) -> CompiledSkiVariant {
    match res {
        Ok(comb) => {
            let stats = comb.stats();
            CompiledSkiVariant {
                ski: Some(comb.to_string()),
                stats: Some(stats),
                error: None,
            }
        }
        Err(err) => CompiledSkiVariant {
            ski: None,
            stats: None,
            error: Some(err.to_string()),
        },
    }
}

#[must_use]
pub fn convert_lambda_to_ski_response(source_id: SourceID, input: &str) -> LambdaToSkiResponse {
    if input.trim().is_empty() {
        return LambdaToSkiResponse {
            source_id,
            kiselyov: None,
            naive: None,
            error: None,
        };
    }

    let lambda = match lexor_parser::parse_lambda(input) {
        Ok(ast) => ast,
        Err(err) => {
            return LambdaToSkiResponse {
                source_id,
                kiselyov: None,
                naive: None,
                error: Some(ConversionError::Parse(err).to_string()),
            };
        }
    };

    let debruijn: DeBruijn = lambda.into();
    if let Some(free) = debruijn.first_free_var() {
        return LambdaToSkiResponse {
            source_id,
            kiselyov: None,
            naive: None,
            error: Some(ConversionError::FreeVariable(free.to_owned()).to_string()),
        };
    }

    let kiselyov = build_compiled_variant(lexor_convert::kiselyov::compile(&debruijn));
    let naive = build_compiled_variant(lexor_convert::naive::compile(&debruijn));

    LambdaToSkiResponse {
        source_id,
        kiselyov: Some(kiselyov),
        naive: Some(naive),
        error: None,
    }
}

#[allow(clippy::missing_errors_doc)]
#[must_use]
#[wasm_bindgen]
pub fn desugar_ski_church(input: &str) -> String {
    lexor_parser::parse_ski(input)
        .map_or_else(|_| input.to_owned(), |ast| ast.desugar_church().to_string())
}

#[must_use]
#[wasm_bindgen]
pub fn process_worker_job(request_json: &str) -> String {
    let task_result: Result<WorkerTask, serde_json::Error> = serde_json::from_str(request_json);

    let worker_result = match task_result {
        Ok(WorkerTask::Reduction(req)) => WorkerResult::Reduction(reduce_expression(&req)),
        Ok(WorkerTask::SkiToLambda { source_id, input }) => {
            WorkerResult::SkiToLambda(convert_ski_to_lambda_response(source_id, &input))
        }
        Ok(WorkerTask::LambdaToSki { source_id, input }) => {
            WorkerResult::LambdaToSki(convert_lambda_to_ski_response(source_id, &input))
        }
        Ok(WorkerTask::DesugarChurch { source_id, input }) => WorkerResult::DesugarChurch {
            source_id,
            result: desugar_ski_church(&input),
        },
        Ok(WorkerTask::StateSpace {
            source_id,
            input,
            max_nodes,
            max_depth,
        }) => {
            let max_n = max_nodes.unwrap_or(lexor_reducer::DEFAULT_MAX_NODES);
            let max_d = max_depth.unwrap_or(lexor_reducer::DEFAULT_MAX_DEPTH);
            let result = lexor_reducer::generate_state_space_bounded(&input, max_n, max_d)
                .map_err(|e| e.to_string())
                .map(|space| ApiStateSpace {
                    nodes: space
                        .nodes
                        .into_iter()
                        .map(|n| ApiStateNode {
                            id: n.id,
                            expression: n.expression,
                        })
                        .collect(),
                    edges: space
                        .edges
                        .into_iter()
                        .map(|e| ApiStateEdge {
                            from: e.from,
                            to: e.to,
                            is_normal_order: e.is_normal_order,
                            is_applicative_order: e.is_applicative_order,
                            transition_tokens: e
                                .transition_tokens
                                .into_iter()
                                .map(|t| RenderToken {
                                    text: t.text,
                                    style: t.role.into(),
                                    node_key: t.key,
                                })
                                .collect(),
                        })
                        .collect(),
                    truncated: space.truncated,
                });

            WorkerResult::StateSpace { source_id, result }
        }
        Err(e) => {
            return format!(r#"{{"error": "Failed to parse worker task: {e}"}}"#);
        }
    };

    serde_json::to_string(&worker_result)
        .unwrap_or_else(|_| String::from(r#"{"error": "Serialization failed"}"#))
}

#[cfg(test)]
mod tests {
    #![expect(clippy::unwrap_used, clippy::panic)]

    use crate::{WorkerResult, process_worker_job};

    #[test]
    fn worker_enforces_max_steps_on_divergence() {
        let req = r#"{"type":"Reduction","source_id":1,"strategy":"NormalForm","wants_steps":false,"wants_graph":false,"max_steps":50,"input":"SII(SII)"}"#;
        let WorkerResult::Reduction(resp) =
            serde_json::from_str(&process_worker_job(req)).unwrap()
        else {
            panic!("unexpected worker result");
        };
        assert_eq!(resp.result, None);
        assert_eq!(resp.error.as_deref(), Some("Step limit exceeded (50 steps)"));
    }

    #[test]
    fn worker_sharing_toggle_and_numeric_highlighting() {
        use crate::visual::{TokenStyle, VisualRedex};
        use lexor_core::literal::ArithOp;
        use lexor_reducer::RedexKind;

        let shared_req = r#"{"type":"Reduction","source_id":1,"strategy":"NormalForm","wants_steps":true,"wants_graph":true,"share_subtrees":true,"input":"SII(1 + 2)"}"#;
        let unshared_req = r#"{"type":"Reduction","source_id":1,"strategy":"NormalForm","wants_steps":true,"wants_graph":true,"share_subtrees":false,"input":"SII(1 + 2)"}"#;

        let WorkerResult::Reduction(shared) =
            serde_json::from_str(&process_worker_job(shared_req)).unwrap()
        else {
            panic!("unexpected worker result");
        };
        let WorkerResult::Reduction(unshared) =
            serde_json::from_str(&process_worker_job(unshared_req)).unwrap()
        else {
            panic!("unexpected worker result");
        };

        assert_eq!(shared.result.as_deref(), Some("3 3"));
        assert_eq!(unshared.result.as_deref(), Some("3 3"));
        assert!(shared.steps.unwrap().len() < unshared.steps.unwrap().len());
        assert!(
            unshared.graph_nodes.unwrap().get(1).unwrap().len()
                > shared.graph_nodes.unwrap().get(1).unwrap().len()
        );

        let num_req = r#"{"type":"Reduction","source_id":1,"strategy":"WeakHeadNormalForm","wants_steps":true,"wants_graph":false,"input":"(6 * 7) + 1"}"#;
        let WorkerResult::Reduction(num_resp) =
            serde_json::from_str(&process_worker_job(num_req)).unwrap()
        else {
            panic!("unexpected worker result");
        };
        let first_step = num_resp.steps.unwrap().into_iter().next().unwrap();
        let style_of = |txt: &str| first_step.iter().find(|t| t.text == txt).unwrap().style;

        let mul = VisualRedex(RedexKind::Op(ArithOp::Mul));
        assert_eq!(style_of("*"), TokenStyle::RedexHead(mul));
        assert_eq!(style_of("6"), TokenStyle::RedexBody(mul, 1));
        assert_eq!(style_of("7"), TokenStyle::RedexBody(mul, 2));
        assert_eq!(style_of("+"), TokenStyle::Normal);
    }
}
