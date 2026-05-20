// Math-expression tokeniser, parser, and evaluator. Pure module — no DOM.
//
// Grammar (precedence climbs from top to bottom; ^ is right-associative):
//   expression  := additive
//   additive    := multiplicative (('+' | '-') multiplicative)*
//   multiplicative := unary (('*' | '/' | '%') unary)*
//   unary       := ('-' | '+')? power
//   power       := atom ('^' unary)?           ← unary on the right makes ^ right-associative
//                                                 AND lets "-2^2" mean "-(2^2) = -4" naturally
//                                                 because '-' is parsed at the next level up
//   atom        := number | identifier | identifier '(' args? ')' | '(' expression ')'
//   args        := expression (',' expression)*

export const CONSTANTS = Object.freeze({
  pi: Math.PI,
  PI: Math.PI,
  e: Math.E,
  E: Math.E,
  tau: 2 * Math.PI,
  TAU: 2 * Math.PI,
});

export const FUNCTIONS = Object.freeze({
  sin: (x) => Math.sin(x),
  cos: (x) => Math.cos(x),
  tan: (x) => Math.tan(x),
  asin: (x) => Math.asin(x),
  acos: (x) => Math.acos(x),
  atan: (x) => Math.atan(x),
  atan2: (y, x) => Math.atan2(y, x),
  sqrt: (x) => Math.sqrt(x),
  cbrt: (x) => Math.cbrt(x),
  log: (x) => Math.log(x),
  log2: (x) => Math.log2(x),
  log10: (x) => Math.log10(x),
  exp: (x) => Math.exp(x),
  abs: (x) => Math.abs(x),
  floor: (x) => Math.floor(x),
  ceil: (x) => Math.ceil(x),
  round: (x) => Math.round(x),
  sign: (x) => Math.sign(x),
  min: (...xs) => Math.min(...xs),
  max: (...xs) => Math.max(...xs),
  pow: (a, b) => Math.pow(a, b),
  hypot: (...xs) => Math.hypot(...xs),
});

// ───────── Tokeniser ─────────

export class ExpressionError extends Error {
  constructor(message, position) {
    super(message);
    this.name = "ExpressionError";
    this.position = position;
  }
}

const PUNCT = new Set(["+", "-", "*", "/", "%", "^", "(", ")", ","]);

export function tokenize(source) {
  if (typeof source !== "string") {
    throw new ExpressionError("source must be a string", 0);
  }
  const tokens = [];
  let i = 0;
  while (i < source.length) {
    const c = source[i];
    if (c === " " || c === "\t" || c === "\n" || c === "\r") {
      i++;
      continue;
    }
    if (PUNCT.has(c)) {
      tokens.push({ type: "punct", value: c, position: i });
      i++;
      continue;
    }
    if ((c >= "0" && c <= "9") || (c === "." && source[i + 1] >= "0" && source[i + 1] <= "9")) {
      // Numeric literal: optional integer part, optional fractional part, optional exponent.
      const start = i;
      while (i < source.length && source[i] >= "0" && source[i] <= "9") i++;
      if (source[i] === ".") {
        i++;
        while (i < source.length && source[i] >= "0" && source[i] <= "9") i++;
      }
      if (source[i] === "e" || source[i] === "E") {
        i++;
        if (source[i] === "+" || source[i] === "-") i++;
        const expStart = i;
        while (i < source.length && source[i] >= "0" && source[i] <= "9") i++;
        if (i === expStart) {
          throw new ExpressionError("exponent has no digits", start);
        }
      }
      const text = source.slice(start, i);
      const value = Number(text);
      if (!Number.isFinite(value)) {
        throw new ExpressionError(`invalid number "${text}"`, start);
      }
      tokens.push({ type: "number", value, position: start });
      continue;
    }
    if ((c >= "a" && c <= "z") || (c >= "A" && c <= "Z") || c === "_") {
      const start = i;
      while (
        i < source.length &&
        ((source[i] >= "a" && source[i] <= "z") ||
          (source[i] >= "A" && source[i] <= "Z") ||
          (source[i] >= "0" && source[i] <= "9") ||
          source[i] === "_")
      ) {
        i++;
      }
      tokens.push({ type: "ident", value: source.slice(start, i), position: start });
      continue;
    }
    throw new ExpressionError(`unexpected character "${c}"`, i);
  }
  return tokens;
}

// ───────── Parser (recursive descent) ─────────

class Parser {
  constructor(tokens, source = "") {
    this.tokens = tokens;
    this.source = source;
    this.pos = 0;
  }

  peek() { return this.tokens[this.pos]; }
  next() { return this.tokens[this.pos++]; }
  endPosition() { return this.source.length; }

  parseExpression() {
    const node = this.parseAdditive();
    if (this.pos < this.tokens.length) {
      const t = this.peek();
      throw new ExpressionError(`unexpected "${t.value}"`, t.position);
    }
    return node;
  }

  parseAdditive() {
    let left = this.parseMultiplicative();
    while (true) {
      const t = this.peek();
      if (t && t.type === "punct" && (t.value === "+" || t.value === "-")) {
        this.next();
        const right = this.parseMultiplicative();
        left = { type: "binop", op: t.value, left, right };
      } else break;
    }
    return left;
  }

  parseMultiplicative() {
    let left = this.parseUnary();
    while (true) {
      const t = this.peek();
      if (t && t.type === "punct" && (t.value === "*" || t.value === "/" || t.value === "%")) {
        this.next();
        const right = this.parseUnary();
        left = { type: "binop", op: t.value, left, right };
      } else break;
    }
    return left;
  }

  parseUnary() {
    const t = this.peek();
    if (t && t.type === "punct" && (t.value === "-" || t.value === "+")) {
      this.next();
      const operand = this.parseUnary();
      if (t.value === "+") return operand;            // unary + is a no-op
      return { type: "unary", op: "-", operand };
    }
    return this.parsePower();
  }

  parsePower() {
    const base = this.parseAtom();
    const t = this.peek();
    if (t && t.type === "punct" && t.value === "^") {
      this.next();
      // Right-associative: recurse into parseUnary so that "-2^2" already-handled
      // case has the right precedence (unary minus binds LESS tightly than ^).
      const exponent = this.parseUnary();
      return { type: "binop", op: "^", left: base, right: exponent };
    }
    return base;
  }

  parseAtom() {
    const t = this.peek();
    if (!t) {
      throw new ExpressionError("unexpected end of expression", this.endPosition());
    }
    if (t.type === "number") {
      this.next();
      return { type: "number", value: t.value };
    }
    if (t.type === "ident") {
      this.next();
      const lookahead = this.peek();
      if (lookahead && lookahead.type === "punct" && lookahead.value === "(") {
        this.next();
        const args = [];
        if (!(this.peek() && this.peek().type === "punct" && this.peek().value === ")")) {
          args.push(this.parseAdditive());
          while (this.peek() && this.peek().type === "punct" && this.peek().value === ",") {
            this.next();
            args.push(this.parseAdditive());
          }
        }
        const close = this.peek();
        if (!close || close.type !== "punct" || close.value !== ")") {
          throw new ExpressionError(
            `expected ")" after arguments to "${t.value}"`,
            close ? close.position : this.endPosition()
          );
        }
        this.next();
        return { type: "call", name: t.value, args };
      }
      return { type: "ident", name: t.value };
    }
    if (t.type === "punct" && t.value === "(") {
      this.next();
      const inner = this.parseAdditive();
      const close = this.peek();
      if (!close || close.type !== "punct" || close.value !== ")") {
        throw new ExpressionError(`expected ")"`, close ? close.position : this.endPosition());
      }
      this.next();
      return inner;
    }
    throw new ExpressionError(`unexpected "${t.value}"`, t.position);
  }
}

export function parse(source) {
  const tokens = tokenize(source);
  if (tokens.length === 0) {
    throw new ExpressionError("empty expression", 0);
  }
  const parser = new Parser(tokens, source);
  return parser.parseExpression();
}

// ───────── Evaluator ─────────

export function evaluate(node, variables = {}) {
  if (!node || typeof node !== "object") {
    throw new ExpressionError("invalid AST", 0);
  }
  switch (node.type) {
    case "number":
      return node.value;
    case "ident": {
      if (Object.prototype.hasOwnProperty.call(variables, node.name)) {
        return Number(variables[node.name]);
      }
      if (Object.prototype.hasOwnProperty.call(CONSTANTS, node.name)) {
        return CONSTANTS[node.name];
      }
      throw new ExpressionError(`undefined identifier "${node.name}"`, 0);
    }
    case "unary": {
      const v = evaluate(node.operand, variables);
      return -v;
    }
    case "binop": {
      const a = evaluate(node.left, variables);
      const b = evaluate(node.right, variables);
      return applyBinop(node.op, a, b);
    }
    case "call": {
      const fn = FUNCTIONS[node.name];
      if (typeof fn !== "function") {
        throw new ExpressionError(`unknown function "${node.name}"`, 0);
      }
      const args = node.args.map((a) => evaluate(a, variables));
      return fn(...args);
    }
    default:
      throw new ExpressionError(`unknown node type "${node.type}"`, 0);
  }
}

function applyBinop(op, a, b) {
  switch (op) {
    case "+": return a + b;
    case "-": return a - b;
    case "*": return a * b;
    case "/": return a / b;
    case "%": return a % b;
    case "^": return Math.pow(a, b);
    default: throw new ExpressionError(`unknown operator "${op}"`, 0);
  }
}

export function evaluateExpression(source, variables = {}) {
  const ast = parse(source);
  return evaluate(ast, variables);
}

// ───────── AST pretty-printer (for the demo UI) ─────────

export function astToString(node, indent = 0) {
  if (!node) return "";
  const pad = "  ".repeat(indent);
  switch (node.type) {
    case "number":
      return `${pad}number ${node.value}`;
    case "ident":
      return `${pad}ident "${node.name}"`;
    case "unary":
      return `${pad}unary ${node.op}\n${astToString(node.operand, indent + 1)}`;
    case "binop":
      return [
        `${pad}binop ${node.op}`,
        astToString(node.left, indent + 1),
        astToString(node.right, indent + 1),
      ].join("\n");
    case "call":
      return [
        `${pad}call ${node.name}`,
        ...node.args.map((a) => astToString(a, indent + 1)),
      ].join("\n");
    default:
      return `${pad}?${node.type}`;
  }
}

export function formatResult(value) {
  if (typeof value !== "number") return String(value);
  if (Number.isNaN(value)) return "NaN";
  if (!Number.isFinite(value)) return value > 0 ? "∞" : "−∞";
  if (Number.isInteger(value) && Math.abs(value) < 1e15) return String(value);
  return String(Number(value.toPrecision(12)));
}
