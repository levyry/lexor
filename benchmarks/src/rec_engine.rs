use lexor_core::{
    combinator::Combinator,
    literal::{Literal, OpResult},
};

struct Budget {
    steps: usize,
    created: usize,
    max_steps: usize,
    max_nodes: usize,
}

fn try_clone(term: &Combinator, b: &mut Budget) -> Option<Combinator> {
    if b.created >= b.max_nodes {
        return None;
    }
    b.created += 1;
    match term {
        Combinator::App(lhs, rhs) => Some(try_clone(lhs, b)? & try_clone(rhs, b)?),
        leaf => Some(leaf.clone()),
    }
}

fn rebuild(mut head: Combinator, mut args: Vec<Combinator>) -> Combinator {
    while let Some(arg) = args.pop() {
        head = head & arg;
    }
    head
}

fn eval_whnf(mut term: Combinator, b: &mut Budget) -> (Combinator, bool) {
    let mut args = Vec::new();
    loop {
        while let Combinator::App(lhs, rhs) = term {
            args.push(*rhs);
            term = *lhs;
        }

        match term {
            Combinator::I if !args.is_empty() => {
                if b.steps >= b.max_steps {
                    return (rebuild(term, args), false);
                }
                b.steps += 1;
                term = args.pop().unwrap();
            }
            Combinator::K if args.len() >= 2 => {
                if b.steps >= b.max_steps {
                    return (rebuild(term, args), false);
                }
                b.steps += 1;
                term = args.pop().unwrap();
                args.pop();
            }
            Combinator::S if args.len() >= 3 => {
                if b.steps >= b.max_steps || b.created >= b.max_nodes {
                    return (rebuild(term, args), false);
                }
                let (x, y, z) = (args.pop().unwrap(), args.pop().unwrap(), args.pop().unwrap());
                let Some(z2) = try_clone(&z, b) else {
                    args.extend([z, y, x]);
                    return (rebuild(term, args), false);
                };
                b.steps += 1;
                b.created += 2;
                args.extend([y & z2, z]);
                term = x;
            }
            Combinator::B if args.len() >= 3 => {
                if b.steps >= b.max_steps || b.created >= b.max_nodes {
                    return (rebuild(term, args), false);
                }
                b.steps += 1;
                b.created += 1;
                let (x, y, z) = (args.pop().unwrap(), args.pop().unwrap(), args.pop().unwrap());
                args.push(y & z);
                term = x;
            }
            Combinator::C if args.len() >= 3 => {
                if b.steps >= b.max_steps {
                    return (rebuild(term, args), false);
                }
                b.steps += 1;
                let (x, y, z) = (args.pop().unwrap(), args.pop().unwrap(), args.pop().unwrap());
                args.extend([y, z]);
                term = x;
            }
            Combinator::Primitive(Literal::Op(op)) if args.len() >= 2 => {
                let (a, rhs) = (args.pop().unwrap(), args.pop().unwrap());
                let (a_val, ok_a) = eval_whnf(a, b);
                if !ok_a {
                    args.extend([rhs, a_val]);
                    return (rebuild(term, args), false);
                }
                let Combinator::Primitive(Literal::Num(n0)) = a_val else {
                    args.extend([rhs, a_val]);
                    return (rebuild(term, args), true);
                };

                let (b_val, ok_b) = eval_whnf(rhs, b);
                if !ok_b {
                    args.extend([b_val, a_val]);
                    return (rebuild(term, args), false);
                }
                let Combinator::Primitive(Literal::Num(n1)) = b_val else {
                    args.extend([b_val, a_val]);
                    return (rebuild(term, args), true);
                };

                let Some(res) = op.apply(n0, n1) else {
                    args.extend([b_val, a_val]);
                    return (rebuild(term, args), true);
                };
                if b.steps >= b.max_steps {
                    args.extend([b_val, a_val]);
                    return (rebuild(term, args), false);
                }
                b.steps += 1;
                term = match res {
                    OpResult::Num(n) => Combinator::Primitive(Literal::Num(n)),
                    OpResult::Bool(true) => Combinator::K,
                    OpResult::Bool(false) => {
                        b.created += 1;
                        Combinator::K & Combinator::I
                    }
                };
            }
            _ => return (rebuild(term, args), true),
        }
    }
}

fn eval_nf(term: Combinator, b: &mut Budget) -> (Combinator, bool) {
    let (mut head, ok) = eval_whnf(term, b);
    if !ok {
        return (head, false);
    }
    let mut args = Vec::new();
    while let Combinator::App(lhs, rhs) = head {
        args.push(*rhs);
        head = *lhs;
    }
    while let Some(arg) = args.pop() {
        let (norm, arg_ok) = eval_nf(arg, b);
        head = head & norm;
        if !arg_ok {
            return (rebuild(head, args), false);
        }
    }
    (head, true)
}

pub fn reduce_normal_form(
    expr: &Combinator,
    max_steps: usize,
    max_nodes: usize,
) -> (Combinator, usize, bool) {
    let mut b = Budget {
        steps: 0,
        created: 0,
        max_steps,
        max_nodes,
    };
    let Some(owned) = try_clone(expr, &mut b) else {
        return (Combinator::I, 0, false);
    };
    let (res, ok) = eval_nf(owned, &mut b);
    (res, b.steps, ok)
}
