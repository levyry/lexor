use lexor_reducer::SkiReductionStrat;
use serde::{Deserialize, Serialize};

use crate::SourceID;

#[derive(Debug, Serialize, Deserialize, Clone, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub struct ReductionRequest {
    pub source_id: SourceID,
    pub strategy: SkiReductionStrat,
    pub wants_steps: bool,
    pub wants_graph: bool,
    #[serde(default)]
    pub desugar_church: bool,
    pub input: String,
}
