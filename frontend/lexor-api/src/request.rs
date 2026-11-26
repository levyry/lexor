use lexor_reducer::SkiReductionStrat;
use serde::{Deserialize, Serialize};

use crate::SourceID;

const fn default_true() -> bool {
    true
}

#[allow(clippy::struct_excessive_bools)]
#[derive(Debug, Serialize, Deserialize, Clone, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct ReductionRequest {
    pub source_id: SourceID,
    pub strategy: SkiReductionStrat,
    pub wants_steps: bool,
    pub wants_graph: bool,
    #[serde(default)]
    pub desugar_church: bool,
    #[serde(default = "default_true")]
    pub share_subtrees: bool,
    #[serde(default)]
    pub max_steps: Option<usize>,
    pub input: String,
}
