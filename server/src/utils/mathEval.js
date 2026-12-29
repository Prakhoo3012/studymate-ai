/**
 * A small, safe arithmetic evaluator used to double-check AI-generated
 * numerical answers. It only understands numbers, + - * / ^, parentheses, a
 * fixed list of functions and constants. It never runs JavaScript.
 */

const FUNCTIONS = {
  sqrt: Math.sqrt,
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  log10: Math.log10,
  log: Math.log10,
  ln: Math.log,
  exp: Math.exp,
  abs: Math.abs,
};

const CONSTANTS = { pi: Math.PI, e: Math.E };

export class MathEvalError extends Error {}

const MAX_LENGTH = 500;

function tokenize(input) {
  if (input.length > MAX_LENGTH) throw new MathEvalError('Expression too long');
  const tokens = [];
  const source = input.replace(/×/g, '*').replace(/÷/g, '/').replace(/−/g, '-').replace(/\*\*/g, '^');
  let i = 0;
  while (i < source.length) {
    const ch = source[i];
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    const number = /^(\d+\.?\d*|\.\d+)(e[+-]?\d+)?/i.exec(source.slice(i));
    if (number) {
      tokens.push({ kind: 'num', value: Number(number[0]) });
      i += number[0].length;
      continue;
    }
    const word = /^[a-z][a-z0-9]*/i.exec(source.slice(i));
    if (word) {
      const name = word[0].toLowerCase();
      if (Object.hasOwn(FUNCTIONS, name)) tokens.push({ kind: 'fn', value: name });
      else if (Object.hasOwn(CONSTANTS, name)) tokens.push({ kind: 'num', value: CONSTANTS[name] });
      else throw new MathEvalError(`Unknown name "${word[0]}"`);
      i += word[0].length;
      continue;
    }
    if ('+-*/^'.includes(ch)) tokens.push({ kind: 'op', value: ch });
    else if (ch === '(') tokens.push({ kind: 'lparen' });
    else if (ch === ')') tokens.push({ kind: 'rparen' });
    else throw new MathEvalError(`Unexpected character "${ch}"`);
    i += 1;
  }
  return tokens;
}

/** Recursive-descent parser: expr → term (('+'|'-') term)*, with ^ right-associative. */
export function evaluateExpression(input) {
  const tokens = tokenize(input);
  let pos = 0;
  let depth = 0;
  const peek = () => tokens[pos];

  function primary() {
    const token = tokens[pos++];
    if (!token) throw new MathEvalError('Unexpected end of expression');
    if (token.kind === 'num') return token.value;
    if (token.kind === 'op' && (token.value === '-' || token.value === '+')) {
      const value = power();
      return token.value === '-' ? -value : value;
    }
    if (token.kind === 'fn') {
      if (peek()?.kind !== 'lparen') throw new MathEvalError(`${token.value} needs parentheses`);
      pos += 1;
      const value = group();
      return FUNCTIONS[token.value](value);
    }
    if (token.kind === 'lparen') return group();
    throw new MathEvalError('Unexpected token');
  }

  function group() {
    depth += 1;
    if (depth > 50) throw new MathEvalError('Too deeply nested');
    const value = expression();
    if (tokens[pos++]?.kind !== 'rparen') throw new MathEvalError('Missing )');
    depth -= 1;
    return value;
  }

  function power() {
    const base = primary();
    const next = peek();
    if (next?.kind === 'op' && next.value === '^') {
      pos += 1;
      return base ** power();
    }
    return base;
  }

  function term() {
    let value = power();
    for (let next = peek(); next?.kind === 'op' && (next.value === '*' || next.value === '/'); next = peek()) {
      pos += 1;
      value = next.value === '*' ? value * power() : value / power();
    }
    // Implicit multiplication: 2pi, 3(4+1), 2sqrt(3)
    for (
      let next = peek();
      next && (next.kind === 'num' || next.kind === 'lparen' || next.kind === 'fn');
      next = peek()
    ) {
      value *= power();
    }
    return value;
  }

  function expression() {
    let value = term();
    for (let next = peek(); next?.kind === 'op' && (next.value === '+' || next.value === '-'); next = peek()) {
      pos += 1;
      value = next.value === '+' ? value + term() : value - term();
    }
    return value;
  }

  const result = expression();
  if (pos !== tokens.length) throw new MathEvalError('Unexpected input after expression');
  if (!Number.isFinite(result)) throw new MathEvalError('Result is not a finite number');
  return result;
}

/** Parse what a student typed: a plain number, scientific notation, or a simple expression, optionally followed by a unit. */
export function parseNumericResponse(input) {
  const base = input
    .trim()
    .replace(/(\d),(?=\d{3}(\D|$))/g, '$1')
    .replace(/(\d)\s*[x×*]\s*10\s*\^\s*\(?\s*([+-]?\d+)\s*\)?/g, '$1e$2');
  if (!base || base.length > 200) return null;
  const candidates = [
    base,
    // "9.81 m/s^2" → "9.81"
    base.replace(/\s+[^\d\s()+\-*/^.][^]*$/u, ''),
    // "12kΩ", "5A" → number (but keep exponents such as 2.5e-3)
    base.replace(/(?<=\d)(?!e[+-]?\d)[a-zA-Zµ°Ω%][^]*$/u, ''),
  ];
  for (const candidate of candidates) {
    if (!candidate.trim()) continue;
    try {
      return evaluateExpression(candidate);
    } catch {
      // try the next interpretation
    }
  }
  return null;
}

/** Is `value` within `tolerance` (relative, e.g. 0.01) of `expected`? */
export function withinTolerance(value, expected, tolerance) {
  if (expected === 0) return Math.abs(value) <= Math.max(tolerance, 1e-9);
  return Math.abs(value - expected) / Math.abs(expected) <= tolerance;
}
