import {
  tokenize,
  parse,
  evaluate,
  astToString,
  formatResult,
  ExpressionError,
} from "./expr.js";

const els = {
  expr: document.getElementById("expr-input"),
  vars: document.getElementById("vars-input"),
  result: document.getElementById("result-value"),
  error: document.getElementById("error-bar"),
  tokens: document.getElementById("tokens-view"),
  ast: document.getElementById("ast-view"),
};

function parseVariables(text) {
  const vars = {};
  for (const line of text.split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+?)\s*$/);
    if (!m) continue;
    const name = m[1];
    const value = Number(m[2]);
    if (!Number.isFinite(value)) continue;
    vars[name] = value;
  }
  return vars;
}

function renderTokens(source) {
  els.tokens.innerHTML = "";
  if (!source.trim()) return;
  let tokens;
  try {
    tokens = tokenize(source);
  } catch (e) {
    return;
  }
  for (const t of tokens) {
    const span = document.createElement("span");
    span.className = `token-pill token-${t.type}`;
    span.textContent = String(t.value);
    els.tokens.appendChild(span);
  }
}

function clearError() {
  els.error.hidden = true;
  els.error.textContent = "";
}

function showError(msg, position, source) {
  els.error.hidden = false;
  if (Number.isInteger(position) && source) {
    const caret = " ".repeat(Math.max(0, position)) + "^";
    els.error.textContent = `${msg}\n${source}\n${caret}`;
  } else {
    els.error.textContent = msg;
  }
}

function update() {
  const source = els.expr.value;
  const vars = parseVariables(els.vars.value);

  renderTokens(source);

  if (!source.trim()) {
    clearError();
    els.result.textContent = "—";
    els.ast.textContent = "";
    return;
  }

  let ast;
  try {
    ast = parse(source);
  } catch (e) {
    if (e instanceof ExpressionError) {
      showError(`parse: ${e.message}`, e.position, source);
    } else {
      showError(`parse: ${e.message ?? e}`);
    }
    els.result.textContent = "—";
    els.ast.textContent = "";
    return;
  }

  els.ast.textContent = astToString(ast);

  try {
    const value = evaluate(ast, vars);
    els.result.textContent = formatResult(value);
    clearError();
  } catch (e) {
    if (e instanceof ExpressionError) {
      showError(`eval: ${e.message}`);
    } else {
      showError(`eval: ${e.message ?? e}`);
    }
    els.result.textContent = "—";
  }
}

function bind() {
  els.expr.addEventListener("input", update);
  els.vars.addEventListener("input", update);
  for (const btn of document.querySelectorAll(".example")) {
    btn.addEventListener("click", () => {
      els.expr.value = btn.dataset.expr;
      els.expr.focus();
      update();
    });
  }
}

bind();
update();
