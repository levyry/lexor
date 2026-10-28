/*!
Crate for converting between different representations of SKI and Lambda terms.
*/

#![allow(clippy::missing_errors_doc)]

use lexor_core::{combinator::Combinator, de_bruijn::DeBruijn, lambda::Lambda};
use lexor_parser::{ParsingError, parse_lambda, parse_ski};
use thiserror::Error;

pub mod kiselyov;
pub mod naive;

#[derive(Debug, Error, Clone, PartialEq, Eq)]
pub enum ConversionError {
    #[error("Syntax error: {0}")]
    Parse(#[from] ParsingError),
    #[error("Unbound free variable '{0}': lambda expression must be closed")]
    FreeVariable(String),
    #[error("Open De Bruijn term: unbound index remains at top level")]
    OpenTerm,
    #[error("Exceeded {limit} AST nodes (exponential blowup)")]
    OutputTooLarge { limit: usize },
    #[error("Naming error: {0}")]
    Naming(String),
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord, Hash)]
pub enum LambdaToSkiAlgorithm {
    Kiselyov,
    Naive,
}

pub fn convert_ski_to_lambda(input: &str) -> Result<String, String> {
    let ast = parse_ski(input).map_err(|err| format!("Syntax error: {err}"))?;

    let raw_lambda: Lambda = ast.into();

    // For prettier names (each variable gets its own name) we convert to
    // DeBruijn and back to regular lambdas.
    let db: DeBruijn = raw_lambda.into();
    let clean_lambda: Lambda = db.try_into()?;

    Ok(clean_lambda.to_string())
}

pub fn compile_lambda_to_ski(
    input: &str,
    algorithm: LambdaToSkiAlgorithm,
) -> Result<Combinator, ConversionError> {
    let lambda = parse_lambda(input)?;
    let debruijn: DeBruijn = lambda.into();
    match algorithm {
        LambdaToSkiAlgorithm::Kiselyov => kiselyov::compile(&debruijn),
        LambdaToSkiAlgorithm::Naive => naive::compile(&debruijn),
    }
}

pub fn compile_lambda_kiselyov(input: &str) -> Result<Combinator, ConversionError> {
    compile_lambda_to_ski(input, LambdaToSkiAlgorithm::Kiselyov)
}

pub fn compile_lambda_naive(input: &str) -> Result<Combinator, ConversionError> {
    compile_lambda_to_ski(input, LambdaToSkiAlgorithm::Naive)
}

pub fn convert_lambda_to_ski_kiselyov(input: &str) -> Result<String, ConversionError> {
    compile_lambda_kiselyov(input).map(|comb| comb.to_string())
}

pub fn convert_lambda_to_ski_naive(input: &str) -> Result<String, ConversionError> {
    compile_lambda_naive(input).map(|comb| comb.to_string())
}
