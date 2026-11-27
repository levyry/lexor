export interface BirdDef {
    symbol: string;
    name: string;
    rule: string;
    skibc: string;
}

export const BIRD_DEFS: Record<string, BirdDef> = {
    S: { symbol: 'S', name: 'Starling', rule: 'S x y z = x z (y z)', skibc: 'S' },
    K: { symbol: 'K', name: 'Kestrel', rule: 'K x y = x', skibc: 'K' },
    I: { symbol: 'I', name: 'Identity', rule: 'I x = x', skibc: 'I' },
    B: { symbol: 'B', name: 'Bluebird', rule: 'B x y z = x (y z)', skibc: 'B' },
    C: { symbol: 'C', name: 'Cardinal', rule: 'C x y z = x z y', skibc: 'C' },
    M: { symbol: 'M', name: 'Mockingbird', rule: 'M x = x x', skibc: '(SII)' },
    T: { symbol: 'T', name: 'Thrush', rule: 'T x y = y x', skibc: '(CI)' },
    W: { symbol: 'W', name: 'Warbler', rule: 'W x y = x y y', skibc: '(CSI)' },
    L: { symbol: 'L', name: 'Lark', rule: 'L x y = x (y y)', skibc: '(CB(SII))' },
    R: { symbol: 'R', name: 'Robin', rule: 'R x y z = y z x', skibc: '(BB(CI))' },
    F: { symbol: 'F', name: 'Finch', rule: 'F x y z = z y x', skibc: '(BC(BB(CI)))' },
    V: { symbol: 'V', name: 'Vireo', rule: 'V x y z = z x y', skibc: '(BC(CI))' },
    Q: { symbol: 'Q', name: 'Queer', rule: 'Q x y z = y (x z)', skibc: '(CB)' },
    D: { symbol: 'D', name: 'Dove', rule: 'D x y z w = x y (z w)', skibc: '(BB)' },
    G: { symbol: 'G', name: 'Goldfinch', rule: 'G x y z w = x w (y z)', skibc: '(BBC)' },
    O: { symbol: 'O', name: 'Owl', rule: 'O x y = y (x y)', skibc: '(SI)' },
    U: { symbol: 'U', name: 'Turing', rule: 'U x y = y (x x y)', skibc: '(B(SI)(SII))' },
};

export interface ProblemTestCase {
    label: string;
    args: string;
    expected: string;
}

export interface EduProblem {
    id: string;
    number: number;
    track: string;
    title: string;
    rule: string;
    description: string;
    allowedBirds: string[];
    allowedOps?: string[];
    allowNumbers?: boolean;
    unlocks?: string;
    referenceSolution: string;
    testCases: ProblemTestCase[];
}

export const EDU_TRACKS = [
    'Core Basis',
    'Composition & Permutation',
    'Duplication',
    'Fixed Points',
    'Booleans & Church Numerals',
    'Arithmetic',
] as const;

export const EDU_PROBLEMS: EduProblem[] = [
    // --- Core Basis ---
    {
        id: 'identity',
        number: 1,
        track: EDU_TRACKS[0],
        title: 'Identity (I)',
        rule: 'I x = x',
        description:
            'Using only S and K, construct an identity combinator that returns its argument unchanged.',
        allowedBirds: ['S', 'K'],
        unlocks: 'I',
        referenceSolution: 'SKK',
        testCases: [
            { label: 'expr 1', args: '1', expected: '1' },
            { label: 'expr (1 2)', args: '(1 2)', expected: '1 2' },
        ],
    },
    {
        id: 'kite',
        number: 2,
        track: EDU_TRACKS[0],
        title: 'Kite (K*)',
        rule: 'K* x y = y',
        description:
            'Construct a two-argument selector that discards its first argument and returns its second argument.',
        allowedBirds: ['S', 'K', 'I'],
        referenceSolution: 'KI',
        testCases: [
            { label: 'expr 1 2', args: '1 2', expected: '2' },
            { label: 'expr (1 2) (3 4)', args: '(1 2) (3 4)', expected: '3 4' },
        ],
    },
    {
        id: 'bluebird',
        number: 3,
        track: EDU_TRACKS[0],
        title: 'Bluebird (B)',
        rule: 'B x y z = x (y z)',
        description:
            'Construct the composition combinator B, which applies y to z and passes the result to x.',
        allowedBirds: ['S', 'K', 'I'],
        unlocks: 'B',
        referenceSolution: 'S(KS)K',
        testCases: [
            { label: 'expr 1 2 3', args: '1 2 3', expected: '1(2 3)' },
            { label: 'expr (1 2) 3 4', args: '(1 2) 3 4', expected: '1 2(3 4)' },
        ],
    },
    {
        id: 'cardinal',
        number: 4,
        track: EDU_TRACKS[0],
        title: 'Cardinal (C)',
        rule: 'C x y z = x z y',
        description:
            'Construct the flip combinator C, which swaps the second and third arguments passed to x.',
        allowedBirds: ['S', 'K', 'I', 'B'],
        unlocks: 'C',
        referenceSolution: 'S(BBS)(KK)',
        testCases: [
            { label: 'expr 1 2 3', args: '1 2 3', expected: '1 3 2' },
            { label: 'expr 1 (2 3) 4', args: '1 (2 3) 4', expected: '1 4(2 3)' },
        ],
    },

    // --- Composition & Permutation ---
    {
        id: 'dove',
        number: 5,
        track: EDU_TRACKS[1],
        title: 'Dove (D)',
        rule: 'D x y z w = x y (z w)',
        description:
            'Using only B, construct a four-argument combinator that applies (x y) to (z w).',
        allowedBirds: ['B'],
        referenceSolution: 'BB',
        testCases: [
            { label: 'expr 1 2 3 4', args: '1 2 3 4', expected: '1 2(3 4)' },
            { label: 'expr 5 (6 7) 8 9', args: '5 (6 7) 8 9', expected: '5(6 7)(8 9)' },
        ],
    },
    {
        id: 'blackbird',
        number: 6,
        track: EDU_TRACKS[1],
        title: 'Blackbird (B1)',
        rule: 'B1 x y z w = x (y z w)',
        description:
            'Using only B, compose a unary function x with a two-argument function y.',
        allowedBirds: ['B'],
        referenceSolution: 'BBB',
        testCases: [
            { label: 'expr 1 2 3 4', args: '1 2 3 4', expected: '1(2 3 4)' },
        ],
    },
    {
        id: 'becard',
        number: 7,
        track: EDU_TRACKS[1],
        title: 'Becard (B3)',
        rule: 'B3 x y z w = x (y (z w))',
        description:
            'Using only B, compose three unary functions x, y, and z in sequence.',
        allowedBirds: ['B'],
        referenceSolution: 'B(BB)B',
        testCases: [
            { label: 'expr 1 2 3 4', args: '1 2 3 4', expected: '1(2(3 4))' },
        ],
    },
    {
        id: 'thrush',
        number: 8,
        track: EDU_TRACKS[1],
        title: 'Thrush (T)',
        rule: 'T x y = y x',
        description:
            'Using C and I, construct the reverse-application combinator T.',
        allowedBirds: ['C', 'I'],
        referenceSolution: 'CI',
        testCases: [
            { label: 'expr 1 2', args: '1 2', expected: '2 1' },
            { label: 'expr (1 2) 3', args: '(1 2) 3', expected: '3(1 2)' },
        ],
    },
    {
        id: 'robin',
        number: 9,
        track: EDU_TRACKS[1],
        title: 'Robin (R)',
        rule: 'R x y z = y z x',
        description:
            'Using only B and T, construct a combinator that cyclically rotates three arguments to the left.',
        allowedBirds: ['B', 'T'],
        referenceSolution: 'BBT',
        testCases: [
            { label: 'expr 1 2 3', args: '1 2 3', expected: '2 3 1' },
            { label: 'expr (1 2) 3 4', args: '(1 2) 3 4', expected: '3 4(1 2)' },
        ],
    },
    {
        id: 'finch',
        number: 10,
        track: EDU_TRACKS[1],
        title: 'Finch (F)',
        rule: 'F x y z = z y x',
        description:
            'Using B, C, and T, construct a combinator that reverses the order of three arguments.',
        allowedBirds: ['B', 'C', 'T'],
        referenceSolution: 'BC(BBT)',
        testCases: [
            { label: 'expr 1 2 3', args: '1 2 3', expected: '3 2 1' },
            { label: 'expr 1 (2 3) 4', args: '1 (2 3) 4', expected: '4(2 3)1' },
        ],
    },
    {
        id: 'vireo',
        number: 11,
        track: EDU_TRACKS[1],
        title: 'Vireo (V)',
        rule: 'V x y z = z x y',
        description:
            'Using B, C, and T, construct the pairing combinator V, which stores x and y and passes them to z.',
        allowedBirds: ['B', 'C', 'T'],
        referenceSolution: 'BCT',
        testCases: [
            { label: 'expr 1 2 3', args: '1 2 3', expected: '3 1 2' },
            { label: 'expr (1 2) 3 4', args: '(1 2) 3 4', expected: '4(1 2)3' },
        ],
    },
    {
        id: 'queer',
        number: 12,
        track: EDU_TRACKS[1],
        title: 'Queer (Q)',
        rule: 'Q x y z = y (x z)',
        description:
            'Using B and C, construct forward-composition Q, applying x first and passing the result to y.',
        allowedBirds: ['B', 'C'],
        referenceSolution: 'CB',
        testCases: [
            { label: 'expr 1 2 3', args: '1 2 3', expected: '2(1 3)' },
        ],
    },

    // --- Duplication ---
    {
        id: 'mockingbird',
        number: 13,
        track: EDU_TRACKS[2],
        title: 'Mockingbird (M)',
        rule: 'M x = x x',
        description:
            'Using S, K, and I, construct the self-application combinator M.',
        allowedBirds: ['S', 'K', 'I'],
        referenceSolution: 'SII',
        testCases: [
            { label: 'expr 1', args: '1', expected: '1 1' },
            { label: 'expr (1 2)', args: '(1 2)', expected: '1 2(1 2)' },
        ],
    },
    {
        id: 'double_mockingbird',
        number: 14,
        track: EDU_TRACKS[2],
        title: 'Double Mockingbird (M2)',
        rule: 'M2 x y = x y (x y)',
        description:
            'Using B and M, construct a combinator that applies (x y) to itself.',
        allowedBirds: ['B', 'M'],
        referenceSolution: 'BM',
        testCases: [
            { label: 'expr 1 2', args: '1 2', expected: '1 2(1 2)' },
        ],
    },
    {
        id: 'lark',
        number: 15,
        track: EDU_TRACKS[2],
        title: 'Lark (L)',
        rule: 'L x y = x (y y)',
        description:
            'Using B, C, and M, construct a combinator that applies x to the self-application (y y).',
        allowedBirds: ['B', 'C', 'M'],
        referenceSolution: 'CBM',
        testCases: [
            { label: 'expr 1 2', args: '1 2', expected: '1(2 2)' },
            { label: 'expr 1 (2 3)', args: '1 (2 3)', expected: '1(2 3(2 3))' },
        ],
    },
    {
        id: 'warbler',
        number: 16,
        track: EDU_TRACKS[2],
        title: 'Warbler (W)',
        rule: 'W x y = x y y',
        description:
            'Using B, C, R, and M, construct the elementary duplicator W, which passes y twice to x.',
        allowedBirds: ['B', 'C', 'R', 'M'],
        referenceSolution: 'C(BMR)',
        testCases: [
            { label: 'expr 1 2', args: '1 2', expected: '1 2 2' },
            { label: 'expr 1 (2 3)', args: '1 (2 3)', expected: '1(2 3)(2 3)' },
        ],
    },
    {
        id: 'starling_from_bcw',
        number: 17,
        track: EDU_TRACKS[2],
        title: 'Starling from B, C, W',
        rule: 'S x y z = x z (y z)',
        description:
            'Synthesize the Starling combinator S using only B, C, and W.',
        allowedBirds: ['B', 'C', 'W'],
        referenceSolution: 'B(BW)(BBC)',
        testCases: [
            { label: 'expr 1 2 3', args: '1 2 3', expected: '1 3(2 3)' },
            { label: 'expr (1 2) 3 4', args: '(1 2) 3 4', expected: '1 2 4(3 4)' },
        ],
    },

    // --- Fixed Points ---
    {
        id: 'owl',
        number: 18,
        track: EDU_TRACKS[3],
        title: 'Owl (O)',
        rule: 'O x y = y (x y)',
        description:
            'Using S and I, construct the combinator O satisfying O x y = y (x y).',
        allowedBirds: ['S', 'I'],
        referenceSolution: 'SI',
        testCases: [
            { label: 'expr 1 2', args: '1 2', expected: '2(1 2)' },
            { label: 'expr (1 2) 3', args: '(1 2) 3', expected: '3(1 2 3)' },
        ],
    },
    {
        id: 'turing_bird',
        number: 19,
        track: EDU_TRACKS[3],
        title: 'Turing Combinator (U)',
        rule: 'U x y = y (x x y)',
        description:
            'Using L, O, B, or M, construct Turing\'s combinator U such that U x y = y (x x y).',
        allowedBirds: ['L', 'O', 'B', 'M'],
        referenceSolution: 'LO',
        testCases: [
            { label: 'expr 1 2', args: '1 2', expected: '2(1 1 2)' },
        ],
    },
    {
        id: 'sage_bird',
        number: 20,
        track: EDU_TRACKS[3],
        title: 'Fixed-Point Combinator (Θ)',
        rule: 'Θ f = f (Θ f)',
        description:
            'Using B, M, L, or U, construct a fixed-point combinator Θ satisfying Θ f = f (Θ f).',
        allowedBirds: ['B', 'M', 'L', 'U'],
        referenceSolution: 'BML',
        testCases: [
            { label: 'expr (K 7)', args: '(K 7)', expected: '7' },
            { label: '2-step recursion', args: '(B(S(CI9))(BK(CIK))) (KI)', expected: '9' },
        ],
    },

    // --- Booleans & Church Numerals ---
    {
        id: 'bool_not',
        number: 21,
        track: EDU_TRACKS[4],
        title: 'Boolean Negation (NOT)',
        rule: 'NOT K = KI,  NOT (KI) = K',
        description:
            'With True encoded as K and False encoded as KI, construct NOT so that NOT b x y swaps the two branches.',
        allowedBirds: ['S', 'K', 'I', 'B', 'C'],
        referenceSolution: 'C',
        testCases: [
            { label: 'NOT True 1 2', args: 'K 1 2', expected: '2' },
            { label: 'NOT False 1 2', args: '(KI) 1 2', expected: '1' },
        ],
    },
    {
        id: 'bool_and',
        number: 22,
        track: EDU_TRACKS[4],
        title: 'Boolean Conjunction (AND)',
        rule: 'AND p q = p q (KI)',
        description:
            'Construct AND on Church booleans (True = K, False = KI) so it returns True only when both p and q are True.',
        allowedBirds: ['S', 'K', 'I', 'B', 'C'],
        referenceSolution: 'BB(CI)(KI)',
        testCases: [
            { label: 'AND True True 1 2', args: 'K K 1 2', expected: '1' },
            { label: 'AND True False 1 2', args: 'K (KI) 1 2', expected: '2' },
            { label: 'AND False True 1 2', args: '(KI) K 1 2', expected: '2' },
            { label: 'AND False False 1 2', args: '(KI) (KI) 1 2', expected: '2' },
        ],
    },
    {
        id: 'bool_or',
        number: 23,
        track: EDU_TRACKS[4],
        title: 'Boolean Disjunction (OR)',
        rule: 'OR p q = p K q',
        description:
            'Construct OR on Church booleans (True = K, False = KI) so it returns True whenever p or q is True.',
        allowedBirds: ['S', 'K', 'I', 'B', 'C'],
        referenceSolution: 'SII',
        testCases: [
            { label: 'OR True True 1 2', args: 'K K 1 2', expected: '1' },
            { label: 'OR True False 1 2', args: 'K (KI) 1 2', expected: '1' },
            { label: 'OR False True 1 2', args: '(KI) K 1 2', expected: '1' },
            { label: 'OR False False 1 2', args: '(KI) (KI) 1 2', expected: '2' },
        ],
    },
    {
        id: 'church_succ',
        number: 24,
        track: EDU_TRACKS[4],
        title: 'Church Successor (SUCC)',
        rule: 'SUCC n f x = f (n f x)',
        description:
            'A Church numeral n applies f to x n times (0 = KI, 1 = I). Construct SUCC so it applies f one additional time.',
        allowedBirds: ['S', 'K', 'I', 'B', 'C'],
        referenceSolution: 'SB',
        testCases: [
            { label: 'SUCC 0 f x', args: '(KI) 1 2', expected: '1 2' },
            { label: 'SUCC 1 f x', args: 'I 1 2', expected: '1(1 2)' },
            { label: 'SUCC 2 f x', args: '(SBI) 1 2', expected: '1(1(1 2))' },
        ],
    },
    {
        id: 'church_add',
        number: 25,
        track: EDU_TRACKS[4],
        title: 'Church Addition (ADD)',
        rule: 'ADD m n f x = m f (n f x)',
        description:
            'Construct the Church numeral addition combinator ADD.',
        allowedBirds: ['S', 'K', 'I', 'B', 'C'],
        referenceSolution: 'BS(BB)',
        testCases: [
            { label: 'ADD 0 2 f x', args: '(KI) (SBI) 1 2', expected: '1(1 2)' },
            { label: 'ADD 2 3 f x', args: '(SBI) (SB(SBI)) 1 2', expected: '1(1(1(1(1 2))))' },
        ],
    },
    {
        id: 'church_mul',
        number: 26,
        track: EDU_TRACKS[4],
        title: 'Church Multiplication (MUL)',
        rule: 'MUL m n f x = m (n f) x',
        description:
            'Construct the Church numeral multiplication combinator MUL.',
        allowedBirds: ['S', 'K', 'I', 'B', 'C'],
        referenceSolution: 'B',
        testCases: [
            { label: 'MUL 0 2 f x', args: '(KI) (SBI) 1 2', expected: '2' },
            { label: 'MUL 2 3 f x', args: '(SBI) (SB(SBI)) 1 2', expected: '1(1(1(1(1(1 2)))))' },
        ],
    },
    {
        id: 'church_iszero',
        number: 27,
        track: EDU_TRACKS[4],
        title: 'Zero Test (ISZERO)',
        rule: 'ISZERO 0 = K,  ISZERO (n+1) = KI',
        description:
            'Construct ISZERO so it reduces to K (True) on Church 0 (KI) and KI (False) on any positive Church numeral.',
        allowedBirds: ['S', 'K', 'I', 'B', 'C'],
        referenceSolution: 'C(CI(K(KI)))K',
        testCases: [
            { label: 'ISZERO 0', args: '(KI) 1 2', expected: '1' },
            { label: 'ISZERO 1', args: 'I 1 2', expected: '2' },
            { label: 'ISZERO 2', args: '(SBI) 1 2', expected: '2' },
        ],
    },

    // --- Arithmetic ---
    {
        id: 'arith_double',
        number: 28,
        track: EDU_TRACKS[5],
        title: 'Doubler (x + x)',
        rule: 'DOUBLE x = x + x',
        description:
            'Using + and SKIBC combinators without integer constants, construct a combinator that doubles x.',
        allowedBirds: ['S', 'K', 'I', 'B', 'C'],
        allowedOps: ['+'],
        allowNumbers: false,
        referenceSolution: 'S(+)I',
        testCases: [
            { label: 'DOUBLE 0', args: '0', expected: '0' },
            { label: 'DOUBLE 7', args: '7', expected: '14' },
            { label: 'DOUBLE 21', args: '21', expected: '42' },
        ],
    },
    {
        id: 'arith_rsub',
        number: 29,
        track: EDU_TRACKS[5],
        title: 'Reverse Subtraction (y - x)',
        rule: 'RSUB x y = y - x',
        description:
            'Using - and SKIBC combinators, construct a combinator that subtracts its first argument from its second argument.',
        allowedBirds: ['S', 'K', 'I', 'B', 'C'],
        allowedOps: ['-'],
        allowNumbers: false,
        referenceSolution: 'C(-)',
        testCases: [
            { label: 'RSUB 3 10', args: '3 10', expected: '7' },
            { label: 'RSUB 12 12', args: '12 12', expected: '0' },
            { label: 'RSUB 5 20', args: '5 20', expected: '15' },
        ],
    },
    {
        id: 'arith_sum_sq',
        number: 30,
        track: EDU_TRACKS[5],
        title: 'Sum of Squares (x*x + y*y)',
        rule: 'SUMSQ x y = (x * x) + (y * y)',
        description:
            'Using +, *, and SKIBC combinators without integer constants, compute the sum of squares of x and y.',
        allowedBirds: ['S', 'K', 'I', 'B', 'C'],
        allowedOps: ['+', '*'],
        allowNumbers: false,
        referenceSolution: 'B(CB(S(*)I))(B(+)(S(*)I))',
        testCases: [
            { label: 'SUMSQ 0 0', args: '0 0', expected: '0' },
            { label: 'SUMSQ 3 4', args: '3 4', expected: '25' },
            { label: 'SUMSQ 2 7', args: '2 7', expected: '53' },
        ],
    },
];
