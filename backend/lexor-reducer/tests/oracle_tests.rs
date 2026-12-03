#![allow(
    clippy::unwrap_used,
    clippy::expect_used,
    clippy::panic,
    clippy::arithmetic_side_effects,
    clippy::pedantic,
    clippy::nursery
)]

use lexor_reducer::SkiReductionStrat;
use proptest::prelude::*;
use proptest::test_runner::{Config, TestRunner};
use std::io::{self, Read, Write};
use std::net::TcpStream;
use std::process::Command;
use std::time::{Duration, SystemTime};

#[derive(Clone, Debug)]
enum SkiAst {
    S,
    K,
    I,
    App(Box<SkiAst>, Box<SkiAst>),
}

impl std::fmt::Display for SkiAst {
    fn fmt(&self, f: &mut std::fmt::Formatter<'_>) -> std::fmt::Result {
        match self {
            SkiAst::S => write!(f, "S"),
            SkiAst::K => write!(f, "K"),
            SkiAst::I => write!(f, "I"),
            SkiAst::App(left, right) => {
                write!(f, "{}", left)?;
                match **right {
                    SkiAst::App(_, _) => write!(f, "({})", right),
                    _ => write!(f, "{}", right),
                }
            }
        }
    }
}

fn ski_strategy() -> impl Strategy<Value = SkiAst> {
    let leaf = prop_oneof![Just(SkiAst::S), Just(SkiAst::K), Just(SkiAst::I)];

    leaf.prop_recursive(7, 80, 2, |inner| {
        (inner.clone(), inner).prop_map(|(l, r)| SkiAst::App(Box::new(l), Box::new(r)))
    })
}

fn ask_oracle(expr: &str) -> Result<Option<String>, io::Error> {
    let mut stream = TcpStream::connect("127.0.0.1:1500")?;
    stream.set_read_timeout(Some(Duration::from_millis(5500)))?;
    stream.set_write_timeout(Some(Duration::from_millis(5100)))?;

    writeln!(stream, "{}", expr)?;

    let mut result = String::new();
    stream.read_to_string(&mut result)?;

    let line = result
        .lines()
        .rfind(|l| !l.trim().is_empty())
        .unwrap_or("")
        .trim();

    if let Some(ok) = line.strip_prefix("OK:") {
        Ok(Some(ok.trim().to_owned()))
    } else {
        Ok(None)
    }
}

struct OracleGuard;

impl OracleGuard {
    fn new() -> Self {
        let timestamp = SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .unwrap()
            .as_millis();
        let temp_dir = std::env::temp_dir().join(format!("ski_oracle_{}", timestamp));
        std::fs::create_dir_all(&temp_dir).expect("Failed to create temp build dir");

        std::fs::write(temp_dir.join("Dockerfile"), include_str!("Dockerfile")).unwrap();
        std::fs::write(temp_dir.join("server.sh"), include_str!("server.sh")).unwrap();

        let build_status = Command::new("docker")
            .args(["build", "--quiet", "-t", "ski-oracle", temp_dir.to_str().unwrap()])
            .status()
            .expect("Failed to execute docker build");
        let _ = std::fs::remove_dir_all(&temp_dir);
        assert!(build_status.success(), "Docker build failed");

        let _ = Command::new("docker")
            .args(["rm", "--quiet", "-f", "ski-oracle-run"])
            .output();

        let run_status = Command::new("docker")
            .args([
                "run",
                "--quiet",
                "-d",
                "--rm",
                "--name",
                "ski-oracle-run",
                "-p",
                "1500:1500",
                "ski-oracle",
            ])
            .status()
            .expect("Failed to execute docker run");
        assert!(run_status.success(), "Docker run failed to start container");

        for _ in 0..50 {
            if TcpStream::connect("127.0.0.1:1500").is_ok() {
                return OracleGuard;
            }
            std::thread::sleep(Duration::from_millis(100));
        }

        panic!("Oracle container failed to open port 1500 within 5 seconds");
    }
}

impl Drop for OracleGuard {
    fn drop(&mut self) {
        let _ = Command::new("docker")
            .args(["rm", "--quiet", "-f", "ski-oracle-run"])
            .output();
    }
}

#[test]
#[ignore = "Requires Docker. Run with `cargo test -p lexor-reducer --test oracle_tests -- --ignored`"]
fn oracle_agrees_with_normal_form() {
    let _guard = OracleGuard::new();

    let mut runner = TestRunner::new(Config::with_cases(100));

    let result = runner.run(&ski_strategy(), |ast| {
        let expr_str = ast.to_string();

        let oracle_res = ask_oracle(&expr_str);
        prop_assume!(
            matches!(oracle_res, Ok(Some(_))),
            "Oracle did not reach normal form within limits"
        );

        let oracle_str = oracle_res.unwrap().unwrap();
        let rust_res = SkiReductionStrat::NormalForm.reduce_bounded(&expr_str, Some(100_000), true);
        prop_assert_eq!(rust_res.unwrap(), oracle_str);

        Ok(())
    });

    result.unwrap();
}
