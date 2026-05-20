import { test } from "node:test";
import assert from "node:assert/strict";

import {
  tokenize,
  parse,
  evaluate,
  evaluateExpression,
  astToString,
  formatResult,
  ExpressionError,
  CONSTANTS,
} from "../expr.js";

// ───────── Tokeniser ─────────

test("tokenize empties to []", () => {
  assert.deepEqual(tokenize(""), []);
  assert.deepEqual(tokenize("   "), []);
});

test("tokenize numbers handles integers, floats, scientific", () => {
  assert.deepEqual(tokenize("42").map((t) => t.value), [42]);
  assert.deepEqual(tokenize("3.14").map((t) => t.value), [3.14]);
  assert.deepEqual(tokenize(".5").map((t) => t.value), [0.5]);
  assert.deepEqual(tokenize("1e3").map((t) => t.value), [1000]);
  assert.deepEqual(tokenize("1.5e-2").map((t) => t.value), [0.015]);
});

test("tokenize rejects exponent without digits", () => {
  assert.throws(() => tokenize("1e"), ExpressionError);
  assert.throws(() => tokenize("1e+"), ExpressionError);
});

test("tokenize identifiers allow underscore and digits after first char", () => {
  const ts = tokenize("foo_bar2 x y");
  assert.equal(ts.length, 3);
  assert.deepEqual(ts.map((t) => t.value), ["foo_bar2", "x", "y"]);
});

test("tokenize records positions", () => {
  const ts = tokenize("12 + 34");
  assert.equal(ts[0].position, 0);
  assert.equal(ts[1].position, 3);
  assert.equal(ts[2].position, 5);
});

test("tokenize rejects unexpected characters", () => {
  assert.throws(() => tokenize("1 & 2"), /unexpected character "&"/);
});

// ───────── Basic arithmetic ─────────

test("evaluateExpression handles basic arithmetic", () => {
  assert.equal(evaluateExpression("1 + 2"), 3);
  assert.equal(evaluateExpression("10 - 4"), 6);
  assert.equal(evaluateExpression("3 * 4"), 12);
  assert.equal(evaluateExpression("10 / 4"), 2.5);
  assert.equal(evaluateExpression("10 % 3"), 1);
});

test("evaluateExpression respects standard precedence", () => {
  assert.equal(evaluateExpression("1 + 2 * 3"), 7);
  assert.equal(evaluateExpression("(1 + 2) * 3"), 9);
  assert.equal(evaluateExpression("2 + 3 * 4 - 5"), 9);
  assert.equal(evaluateExpression("8 / 2 / 2"), 2);
});

test("evaluateExpression handles unary minus", () => {
  assert.equal(evaluateExpression("-5"), -5);
  assert.equal(evaluateExpression("-(3 + 2)"), -5);
  assert.equal(evaluateExpression("--3"), 3);     // double negation
  assert.equal(evaluateExpression("+5"), 5);      // unary + is a no-op
});

// ───────── Exponent operator ─────────

test("^ is right-associative", () => {
  // 2^3^2 should be 2^(3^2) = 2^9 = 512, not (2^3)^2 = 64
  assert.equal(evaluateExpression("2^3^2"), 512);
});

test("^ binds tighter than * but unary minus binds looser than ^", () => {
  // 2 * 3^2 = 2 * 9 = 18
  assert.equal(evaluateExpression("2 * 3^2"), 18);
  // -2^2 should be -(2^2) = -4, NOT (-2)^2 = 4
  // This matches WolframAlpha / Python / Excel.
  assert.equal(evaluateExpression("-2^2"), -4);
  // But -(2^2) is also -4
  assert.equal(evaluateExpression("-(2^2)"), -4);
  // And (-2)^2 is 4
  assert.equal(evaluateExpression("(-2)^2"), 4);
});

test("^ accepts unary minus on the exponent side", () => {
  // 2^-3 should be 2^(-3) = 0.125
  assert.equal(evaluateExpression("2^-3"), 0.125);
});

// ───────── Constants and variables ─────────

test("constants pi and e are available", () => {
  assert.equal(evaluateExpression("pi"), Math.PI);
  assert.equal(evaluateExpression("PI"), Math.PI);
  assert.equal(evaluateExpression("e"), Math.E);
  assert.equal(evaluateExpression("tau"), 2 * Math.PI);
});

test("variables override constants if same name", () => {
  // A user-provided `e` overrides the constant.
  assert.equal(evaluateExpression("e + 1", { e: 10 }), 11);
});

test("undefined identifier throws", () => {
  assert.throws(() => evaluateExpression("foo"), /undefined identifier "foo"/);
  assert.throws(() => evaluateExpression("x + 1"), /undefined identifier "x"/);
});

test("variables can be used in computation", () => {
  assert.equal(evaluateExpression("x + y", { x: 10, y: 5 }), 15);
  assert.equal(evaluateExpression("x^2 + 1", { x: 3 }), 10);
});

// ───────── Functions ─────────

test("sqrt, sin, cos, log", () => {
  assert.equal(evaluateExpression("sqrt(9)"), 3);
  assert.ok(Math.abs(evaluateExpression("sin(pi)")) < 1e-10);
  assert.ok(Math.abs(evaluateExpression("cos(0)") - 1) < 1e-10);
  assert.equal(evaluateExpression("log(e)"), 1);
});

test("min, max take variable arguments", () => {
  assert.equal(evaluateExpression("min(3, 1, 2)"), 1);
  assert.equal(evaluateExpression("max(3, 1, 2, 5, 4)"), 5);
});

test("functions can be nested and take expressions", () => {
  assert.equal(evaluateExpression("sqrt(3^2 + 4^2)"), 5);
  assert.equal(evaluateExpression("hypot(3, 4)"), 5);
});

test("unknown function throws", () => {
  assert.throws(() => evaluateExpression("foo(1)"), /unknown function "foo"/);
});

// ───────── Parentheses and grouping ─────────

test("parentheses override precedence", () => {
  assert.equal(evaluateExpression("(2 + 3) * 4"), 20);
});

test("nested parentheses", () => {
  assert.equal(evaluateExpression("((2 + 3) * (4 - 1))"), 15);
});

test("unmatched parenthesis throws", () => {
  assert.throws(() => evaluateExpression("(1 + 2"), /expected "\)"/);
  assert.throws(() => evaluateExpression("1 + 2)"), /unexpected "\)"/);
});

// ───────── Parse-time errors ─────────

test("empty expression throws", () => {
  assert.throws(() => parse(""), /empty expression/);
});

test("trailing operator throws", () => {
  assert.throws(() => parse("1 +"), /unexpected end/);
});

test("error positions are reported", () => {
  try {
    parse("1 + + )");
  } catch (e) {
    assert.ok(e instanceof ExpressionError);
    // The errant ")" lives at column 6 in "1 + + )".
    assert.equal(e.position, 6);
    return;
  }
  assert.fail("expected ExpressionError");
});

// ───────── AST shape ─────────

test("parse produces a binop AST for '1 + 2 * 3'", () => {
  const ast = parse("1 + 2 * 3");
  assert.equal(ast.type, "binop");
  assert.equal(ast.op, "+");
  assert.equal(ast.left.type, "number");
  assert.equal(ast.left.value, 1);
  assert.equal(ast.right.type, "binop");
  assert.equal(ast.right.op, "*");
});

test("parse produces left-associative AST for '1 - 2 - 3'", () => {
  const ast = parse("1 - 2 - 3");
  // Should be (1 - 2) - 3 = -4
  assert.equal(ast.op, "-");
  assert.equal(ast.right.value, 3);
  assert.equal(ast.left.op, "-");
});

test("parse produces right-associative AST for '2^3^2'", () => {
  const ast = parse("2^3^2");
  // Should be 2 ^ (3 ^ 2) = 2 ^ 9
  assert.equal(ast.op, "^");
  assert.equal(ast.left.value, 2);
  assert.equal(ast.right.op, "^");
  assert.equal(ast.right.left.value, 3);
  assert.equal(ast.right.right.value, 2);
});

test("astToString produces a readable tree", () => {
  const ast = parse("1 + 2 * 3");
  const text = astToString(ast);
  assert.ok(text.includes("binop +"));
  assert.ok(text.includes("binop *"));
  assert.ok(text.includes("number 1"));
});

// ───────── Result formatting ─────────

test("formatResult handles common cases", () => {
  assert.equal(formatResult(42), "42");
  assert.equal(formatResult(3.14), "3.14");
  assert.equal(formatResult(1 / 3), "0.333333333333");
  assert.equal(formatResult(NaN), "NaN");
  assert.equal(formatResult(Infinity), "∞");
  assert.equal(formatResult(-Infinity), "−∞");
});

// ───────── Edge cases ─────────

test("division by zero yields Infinity, not error", () => {
  assert.equal(evaluateExpression("1 / 0"), Infinity);
});

test("sqrt of negative yields NaN", () => {
  assert.ok(Number.isNaN(evaluateExpression("sqrt(-1)")));
});

test("whitespace tolerance", () => {
  assert.equal(evaluateExpression("  1  +  2  "), 3);
  assert.equal(evaluateExpression("\t1\n+\n2"), 3);
});

test("nested function with constants", () => {
  // cos(pi) should be -1
  assert.ok(Math.abs(evaluateExpression("cos(pi)") - -1) < 1e-10);
  // sin(pi/2) should be 1
  assert.ok(Math.abs(evaluateExpression("sin(pi/2)") - 1) < 1e-10);
});

test("CONSTANTS has the expected keys", () => {
  assert.ok("pi" in CONSTANTS);
  assert.ok("e" in CONSTANTS);
  assert.ok("tau" in CONSTANTS);
});
