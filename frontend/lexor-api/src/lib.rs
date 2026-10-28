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

    let mut steps: Vec<ReductionStep> = vec![];
    let mut graph: Vec<GraphStep> = vec![];

    let result = req
        .strategy
        .compute_with(&effective_input, |view: EngineView| {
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
                let engine_graph = view.extract_graph();

                let api_graph: Vec<NodeData> = engine_graph
                    .into_iter()
                    .map(|node| {
                        let kind = match node.kind {
                            EngineGraphNodeKind::App => ApiGraphNodeKind::App,
                            EngineGraphNodeKind::Comb(node_comb) => {
                                ApiGraphNodeKind::Comb(node_comb.into())
                            }
                            EngineGraphNodeKind::Prim(Literal::Num(n)) => ApiGraphNodeKind::Num(n),
                            EngineGraphNodeKind::Prim(Literal::Op(op)) => {
                                ApiGraphNodeKind::Op(op.to_string())
                            }
                        };

                        NodeData {
                            id: node.id,
                            kind,
                            children: node.children,
                        }
                    })
                    .collect();

                graph.push(api_graph);
            }
        });

    match result {
        Ok(()) => ReductionResponse {
            source_id: req.source_id,
            steps: req.wants_steps.then_some(steps),
            graph_nodes: req.wants_graph.then_some(graph),
            error: None,
        },
        Err(err) => ReductionResponse {
            source_id: req.source_id,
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

    use crate::{SourceID, WorkerResult, process_worker_job};

    #[test]
    fn worker_lambda_to_ski_and_ski_to_lambda_roundtrip() {
        let req = r#"{"type":"LambdaToSki","source_id":1,"input":"\\x.\\y.y x"}"#;
        let out_json = process_worker_job(req);
        let parsed: WorkerResult = serde_json::from_str(&out_json).unwrap();

        let WorkerResult::LambdaToSki(resp) = parsed else {
            panic!("unexpected worker result");
        };
        assert_eq!(resp.source_id, SourceID(1));
        assert!(resp.error.is_none());

        let kis = resp.kiselyov.unwrap();
        assert_eq!(kis.ski.as_deref(), Some("CI"));
        assert_eq!(kis.stats.unwrap().leaf_count, 2);

        let naive = resp.naive.unwrap();
        assert_eq!(naive.ski.as_deref(), Some("S(S(KS)(KI))(S(KK)I)"));
        assert_eq!(naive.stats.unwrap().leaf_count, 10);

        // Now decompile "CI" via SkiToLambda
        let ski_req = r#"{"type":"SkiToLambda","source_id":1,"input":"CI"}"#;
        let ski_json = process_worker_job(ski_req);
        let ski_parsed: WorkerResult = serde_json::from_str(&ski_json).unwrap();
        let WorkerResult::SkiToLambda(ski_resp) = ski_parsed else {
            panic!("unexpected worker result");
        };
        assert!(ski_resp.error.is_none());
        assert_eq!(ski_resp.stats.unwrap().c_count, 1);
        assert_eq!(
            ski_resp.lambda.as_deref(),
            Some(r"(\a.\b.\c.a c b) (\d.d)")
        );
    }
}
