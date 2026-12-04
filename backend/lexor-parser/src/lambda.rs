use std::str::Chars;

use crate::{ArithOp, Lambda, Literal, ParsingError, Result};

pub fn parse(input: &str) -> Result<Lambda> {
    let mut parser = LambdaParser::new(input);
    let ast = parser.parse_expr()?;
    parser.skip_whitespace();
    if let Some(c) = parser.peek() {
        return Err(ParsingError::UnexpectedChar(c));
    }
    Ok(ast)
}

struct LambdaParser<'a> {
    chars: Chars<'a>,
}

impl<'a> LambdaParser<'a> {
    fn new(input: &'a str) -> Self {
        Self {
            chars: input.chars(),
        }
    }

    fn peek(&self) -> Option<char> {
        self.chars.clone().next()
    }

    fn peek_operator(&self) -> Option<(ArithOp, usize)> {
        ArithOp::from_prefix(self.chars.as_str())
    }

    fn skip_whitespace(&mut self) {
        while let Some(c) = self.peek() {
            if c.is_whitespace() {
                self.chars.next();
            } else {
                break;
            }
        }
    }

    fn parse_expr(&mut self) -> Result<Lambda> {
        self.skip_whitespace();
        if let Some(c) = self.peek()
            && (c == '\\' || c == 'λ')
        {
            return self.parse_abs();
        }
        self.parse_binary_expr(0)
    }

    fn parse_binary_expr(&mut self, min_prec: u8) -> Result<Lambda> {
        let mut lhs = self.parse_app()?;

        loop {
            self.skip_whitespace();
            let Some((op, len)) = self.peek_operator() else { break; };

            let prec = op.precedence();
            if prec < min_prec {
                break;
            }

            for _ in 0..len {
                self.chars.next();
            }

            let next_min_prec = if op.is_right_associative() {
                prec
            } else {
                prec.saturating_add(1)
            };

            let rhs = self.parse_binary_expr(next_min_prec)?;
            lhs = Lambda::App(
                Box::new(Lambda::App(
                    Box::new(Lambda::Primitive(Literal::Op(op))),
                    Box::new(lhs),
                )),
                Box::new(rhs),
            );
        }

        Ok(lhs)
    }

    fn parse_abs(&mut self) -> Result<Lambda> {
        self.chars.next(); // Consume '\' or 'λ'
        self.skip_whitespace();

        let var = self.consume_ident()?;

        self.skip_whitespace();
        let dot = self.chars.next().ok_or(ParsingError::UnexpectedEOF)?;
        if dot != '.' {
            return Err(ParsingError::ExpectedChar('.', dot));
        }

        let body = self.parse_expr()?;
        Ok(Lambda::Abs(var, Box::new(body)))
    }

    fn parse_app(&mut self) -> Result<Lambda> {
        let mut lhs = self.parse_atom(true)?;

        loop {
            self.skip_whitespace();
            if let Some(c) = self.peek() {
                if self.peek_operator().is_some() {
                    break;
                }
                if c.is_alphabetic() || c.is_ascii_digit() || c == '(' {
                    let rhs = self.parse_atom(false)?;
                    lhs = Lambda::App(Box::new(lhs), Box::new(rhs));
                    continue;
                }
            }
            break;
        }
        Ok(lhs)
    }

    fn parse_atom(&mut self, allow_op: bool) -> Result<Lambda> {
        self.skip_whitespace();
        let c = self.peek().ok_or(ParsingError::UnexpectedEOF)?;

        match c {
            '(' => {
                self.chars.next(); // Consume '('
                let expr = self.parse_expr()?;
                self.skip_whitespace();
                let closing = self.chars.next().ok_or(ParsingError::UnexpectedEOF)?;
                if closing != ')' {
                    return Err(ParsingError::ExpectedChar(')', closing));
                }
                Ok(expr)
            }
            d if d.is_ascii_digit() => {
                let n = self.consume_number()?;
                Ok(Lambda::Primitive(Literal::Num(n)))
            }
            _ if allow_op && self.peek_operator().is_some() => {
                let op = self.consume_operator()?;
                Ok(Lambda::Primitive(Literal::Op(op)))
            }
            alpha if alpha.is_alphabetic() => Ok(Lambda::Var(self.consume_ident()?)),
            _ => Err(ParsingError::UnexpectedChar(c)),
        }
    }

    fn consume_ident(&mut self) -> Result<String> {
        let mut id = String::new();
        while let Some(c) = self.peek() {
            if c.is_alphabetic() || c.is_ascii_digit() || c == '_' {
                id.push(c);
                self.chars.next();
            } else {
                break;
            }
        }
        if id.is_empty() {
            Err(ParsingError::InvalidSyntax)
        } else {
            Ok(id)
        }
    }

    fn consume_number(&mut self) -> Result<i64> {
        let mut num = String::new();
        while let Some(c) = self.peek() {
            if c.is_ascii_digit() {
                num.push(c);
                self.chars.next();
            } else {
                break;
            }
        }
        num.parse::<i64>().map_err(|_| ParsingError::InvalidSyntax)
    }

    fn consume_operator(&mut self) -> Result<ArithOp> {
        if let Some((op, len)) = self.peek_operator() {
            for _ in 0..len {
                self.chars.next();
            }
            Ok(op)
        } else {
            let c = self.chars.next().ok_or(ParsingError::UnexpectedEOF)?;
            Err(ParsingError::UnexpectedChar(c))
        }
    }
}

#[cfg(test)]
mod lambda_tests {
    use super::*;

    macro_rules! app {
        ($lhs:expr, $rhs:expr) => {
            Lambda::App(Box::new($lhs), Box::new($rhs))
        };
    }
    fn var(s: &str) -> Lambda {
        Lambda::Var(s.to_owned())
    }
    fn abs(arg: &str, body: Lambda) -> Lambda {
        Lambda::Abs(arg.to_owned(), Box::new(body))
    }
    fn num(n: i64) -> Lambda {
        Lambda::Primitive(Literal::Num(n))
    }
    fn op(o: ArithOp) -> Lambda {
        Lambda::Primitive(Literal::Op(o))
    }

    #[test]
    fn lambda_abstraction_and_infix_precedence() {
        assert_eq!(
            parse("λfoo_1. foo_1 + 1 == 0"),
            Ok(abs(
                "foo_1",
                app!(
                    app!(
                        op(ArithOp::Eq),
                        app!(app!(op(ArithOp::Add), var("foo_1")), num(1))
                    ),
                    num(0)
                )
            ))
        );
        assert_eq!(parse("(\\x.x) y"), Ok(app!(abs("x", var("x")), var("y"))));
    }

    #[test]
    fn lambda_rejects_malformed_syntax() {
        assert_eq!(parse(""), Err(ParsingError::UnexpectedEOF));
        assert_eq!(parse("\\x x"), Err(ParsingError::ExpectedChar('.', 'x')));
        assert_eq!(parse("\\.x"), Err(ParsingError::InvalidSyntax));
        assert_eq!(parse("(x y"), Err(ParsingError::UnexpectedEOF));
        assert_eq!(parse("(x y]"), Err(ParsingError::ExpectedChar(')', ']')));
        assert_eq!(parse("\\x. x = 0"), Err(ParsingError::UnexpectedChar('=')));
    }
}
