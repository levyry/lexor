/*!
Crate for converting between different representations of SKI and Lambda terms.
*/

#![allow(clippy::missing_errors_doc)]

use lexor_core::{combinator::Combinator, de_bruijn::DeBruijn, lambda::Lambda};
use lexor_parser::{ParsingError, parse_lambda, parse_ski};
use thiserror::Error;

pub mod kiselyov;

#[derive(Debug, Error, Clone, PartialEq, Eq)]
pub enum ConversionError {
    #[error("Syntax error: {0}")]
    Parse(#[from] ParsingError),
    #[error("Unbound free variable '{0}': lambda expression must be closed")]
    FreeVariable(String),
    #[error("Open De Bruijn term: unbound index remains at top level")]
    OpenTerm,
    #[error("Naming error: {0}")]
    Naming(String),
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

pub fn compile_lambda_kiselyov(input: &str) -> Result<Combinator, ConversionError> {
    let lambda = parse_lambda(input)?;
    let debruijn: DeBruijn = lambda.into();
    kiselyov::compile(&debruijn)
}

pub fn convert_lambda_to_ski_kiselyov(input: &str) -> Result<String, ConversionError> {
    compile_lambda_kiselyov(input).map(|comb| comb.to_string())
}
