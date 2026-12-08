use lexor_core::combinator::CombinatorStats;
use serde::{Deserialize, Serialize};

use crate::{SourceID, graph::NodeData, visual::RenderToken};

pub type ReductionStep = Vec<RenderToken>;
pub type GraphStep = Vec<NodeData>;

#[derive(Debug, Serialize, Deserialize, Clone, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct ReductionResponse {
    pub source_id: SourceID,
    pub result: Option<String>,
    pub steps: Option<Vec<ReductionStep>>,
    pub graph_nodes: Option<Vec<GraphStep>>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct SkiToLambdaResponse {
    pub source_id: SourceID,
    pub lambda: Option<String>,
    pub stats: Option<CombinatorStats>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct CompiledSkiVariant {
    pub ski: Option<String>,
    pub stats: Option<CombinatorStats>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct LambdaToSkiResponse {
    pub source_id: SourceID,
    pub kiselyov: Option<CompiledSkiVariant>,
    pub naive: Option<CompiledSkiVariant>,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct ApiStateNode {
    pub id: usize,
    pub expression: String,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct ApiStateEdge {
    pub from: usize,
    pub to: usize,
    pub is_normal_order: bool,
    pub is_applicative_order: bool,
    pub transition_tokens: Vec<RenderToken>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct ApiStateSpace {
    pub nodes: Vec<ApiStateNode>,
    pub edges: Vec<ApiStateEdge>,
    pub truncated: bool,
}
