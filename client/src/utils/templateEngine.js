const EMPTY_SENTINEL = '\uE000BULKMAIL_EMPTY_LOGIC\uE001';
const BLOCK_START_SENTINEL = '\uE002BULKMAIL_BLOCK_START\uE003';
const BLOCK_END_SENTINEL = '\uE004BULKMAIL_BLOCK_END\uE005';
const MAX_EXECUTION_STEPS = 5000;

export function resolveField(name, data = {}) {
  if (!name || !data || typeof data !== 'object') return '';
  let val = data[name];
  if (val === undefined && data.placeholders && typeof data.placeholders === 'object') {
    val = data.placeholders[name];
  }
  if (val === undefined) {
    const lower = name.toLowerCase();
    for (const k of Object.keys(data)) {
      if (k.toLowerCase() === lower) {
        val = data[k];
        break;
      }
    }
  }
  if (val === undefined && data.placeholders && typeof data.placeholders === 'object') {
    const lower = name.toLowerCase();
    for (const k of Object.keys(data.placeholders)) {
      if (k.toLowerCase() === lower) {
        val = data.placeholders[k];
        break;
      }
    }
  }
  if (val === undefined || val === null) return '';
  const str = String(val);
  return str.trim() === '' ? '' : str;
}

export function replacePlaceholders(str = '', data = {}) {
  if (!str) return '';
  return String(str).replace(/\{([A-Za-z_]\w*)\}/g, (_, key) => resolveField(key, data));
}

function cleanCapturedHtmlString(str) {
  let s = str;

  s = s.replace(/^\s*(?:<\/(?:p|div)>\s*)+/i, '');

  s = s.replace(/(?:\s*<(?:p|div)(?:\s[^>]*)?>\s*)+$/i, '');
  return s;
}

export function cleanLogicHtml(rawInner = '') {
  let out = '';
  let i = 0;
  const n = rawInner.length;
  let inString = null;
  let inHtmlTagInString = false;

  const isClosingQuote = (ch) => {
    if (!inString) return false;
    if (inString === '"' && (ch === '"' || ch === '”')) return true;
    if (inString === "'" && (ch === "'" || ch === '’')) return true;
    if (inString === '“' && (ch === '”' || ch === '"')) return true;
    if (inString === '‘' && (ch === '’' || ch === "'")) return true;
    return false;
  };

  while (i < n) {
    const ch = rawInner[i];

    if (inString) {

      if (ch === '\\' && i + 1 < n) {
        out += ch + rawInner[i + 1];
        i += 2;
        continue;
      }

      if (ch === '<' && i + 1 < n && /[a-zA-Z\/!]/.test(rawInner[i + 1])) {
        inHtmlTagInString = true;
        out += ch;
        i++;
        continue;
      }

      if (inHtmlTagInString) {
        if (ch === '>') {
          inHtmlTagInString = false;
        }
        out += ch;
        i++;
        continue;
      }

      if (isClosingQuote(ch)) {
        out += inString === "'" || inString === '‘' ? "'" : '"';
        inString = null;
        i++;
        continue;
      }

      if (rawInner.slice(i, i + 6).toLowerCase() === '&nbsp;') {
        out += ' ';
        i += 6;
        continue;
      }

      out += ch;
      i++;
      continue;
    }

    if (ch === '<' && i + 1 < n && /[a-zA-Z\/!]/.test(rawInner[i + 1])) {
      const closeIdx = rawInner.indexOf('>', i + 1);
      if (closeIdx !== -1) {
        const tag = rawInner.slice(i, closeIdx + 1);
        if (/^<\/?(?:p|div|li|br)\b/i.test(tag)) {
          out += '\n';
        }
        i = closeIdx + 1;
        continue;
      }
    }

    if (ch === '&') {
      const rest = rawInner.slice(i, i + 8).toLowerCase();
      if (rest.startsWith('&quot;')) {
        inString = '"';
        out += '"';
        i += 6;
        continue;
      }
      if (rest.startsWith('&#39;') || rest.startsWith('&apos;')) {
        const len = rest.startsWith('&#39;') ? 5 : 6;
        inString = "'";
        out += "'";
        i += len;
        continue;
      }
      if (rest.startsWith('&lt;')) {
        out += '<';
        i += 4;
        continue;
      }
      if (rest.startsWith('&gt;')) {
        out += '>';
        i += 4;
        continue;
      }
      if (rest.startsWith('&amp;')) {
        out += '&';
        i += 5;
        continue;
      }
      if (rest.startsWith('&nbsp;')) {
        out += ' ';
        i += 6;
        continue;
      }
    }

    if (ch === '"' || ch === '“') {
      inString = ch;
      out += '"';
      i++;
      continue;
    }
    if (ch === "'" || ch === '‘') {
      inString = ch;
      out += "'";
      i++;
      continue;
    }
    if (ch === '\u00A0') {
      out += ' ';
      i++;
      continue;
    }

    out += ch;
    i++;
  }

  return out;
}

export function findLogicBlocks(template = '') {
  const blocks = [];
  let i = 0;
  const n = template.length;

  while (i < n) {
    const start = template.indexOf('[[', i);
    if (start === -1) break;

    let j = start + 2;
    let inStr = null;
    let inTag = false;
    let foundEnd = -1;

    while (j < n) {
      const ch = template[j];
      const next = j + 1 < n ? template[j + 1] : '';

      if (inStr) {
        if (ch === '\\' && j + 1 < n) {
          j += 2;
          continue;
        }
        if (ch === '<' && next && /[a-zA-Z\/!]/.test(next)) {
          inTag = true;
          j++;
          continue;
        }
        if (inTag) {
          if (ch === '>') inTag = false;
          j++;
          continue;
        }
        if (
          (inStr === '"' && (ch === '"' || ch === '”')) ||
          (inStr === "'" && (ch === "'" || ch === '’')) ||
          (inStr === '“' && (ch === '”' || ch === '"')) ||
          (inStr === '‘' && (ch === '’' || ch === "'"))
        ) {
          inStr = null;
        }
        j++;
        continue;
      }

      if (ch === ']' && next === ']') {
        foundEnd = j;
        break;
      }

      if (ch === '"' || ch === "'" || ch === '“' || ch === '‘') {
        inStr = ch;
        j++;
        continue;
      }

      if (template.slice(j, j + 6).toLowerCase() === '&quot;') {
        inStr = '"';
        j += 6;
        continue;
      }

      j++;
    }

    if (foundEnd === -1) {
      blocks.push({
        start,
        end: n,
        rawInner: template.slice(start + 2),
        unclosed: true,
      });
      break;
    }

    blocks.push({
      start,
      end: foundEnd + 2,
      rawInner: template.slice(start + 2, foundEnd),
      unclosed: false,
    });
    i = foundEnd + 2;
  }

  return blocks;
}

const KEYWORDS = new Set([
  'if', 'else', 'for', 'while', 'do', 'break', 'continue', 'return',
  'true', 'false', 'null', 'nullptr', 'cout', 'std', 'endl',
  'string', 'int', 'float', 'double', 'bool', 'char', 'auto', 'var', 'let', 'const',
]);

const TWO_CHAR_OPS = new Set([
  '<<', '>>', '<=', '>=', '==', '!=', '&&', '||', '++', '--', '+=', '-=', '*=', '/=', '::',
]);

export function tokenize(code = '') {
  const tokens = [];
  let i = 0;
  const n = code.length;

  while (i < n) {
    const ch = code[i];

    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    if (ch === '/' && code[i + 1] === '/') {
      i += 2;
      while (i < n && code[i] !== '\n') i++;
      continue;
    }

    if (ch === '/' && code[i + 1] === '*') {
      i += 2;
      while (i < n && !(code[i] === '*' && code[i + 1] === '/')) i++;
      i += 2;
      continue;
    }

    if (ch === '"' || ch === "'") {
      const quote = ch;
      i++;
      let val = '';
      let inHtmlTag = false;
      let closed = false;

      while (i < n) {
        const c = code[i];
        if (c === '\\' && i + 1 < n) {
          const esc = code[i + 1];
          if (esc === 'n') val += '\n';
          else if (esc === 't') val += '\t';
          else if (esc === 'r') val += '';
          else val += esc;
          i += 2;
          continue;
        }
        if (c === '<' && i + 1 < n && /[a-zA-Z\/!]/.test(code[i + 1])) {
          inHtmlTag = true;
          val += c;
          i++;
          continue;
        }
        if (inHtmlTag) {
          if (c === '>') inHtmlTag = false;
          val += c;
          i++;
          continue;
        }
        if (c === quote) {
          closed = true;
          i++;
          break;
        }
        val += c;
        i++;
      }

      if (!closed) {
        throw new Error(`Unterminated string literal starting with ${quote}`);
      }
      tokens.push({ type: 'STRING', value: cleanCapturedHtmlString(val) });
      continue;
    }

    if (ch === '{') {
      const m = code.slice(i).match(/^\{([A-Za-z_][A-Za-z0-9_]*)\}/);
      if (m) {
        tokens.push({ type: 'PLACEHOLDER', value: m[1] });
        i += m[0].length;
        continue;
      }
    }

    if (/[0-9]/.test(ch)) {
      const m = code.slice(i).match(/^\d+(?:\.\d+)?/);
      tokens.push({ type: 'NUMBER', value: Number(m[0]) });
      i += m[0].length;
      continue;
    }

    if (/[A-Za-z_]/.test(ch)) {
      const m = code.slice(i).match(/^[A-Za-z_][A-Za-z0-9_]*/);
      const word = m[0];
      tokens.push({
        type: KEYWORDS.has(word) ? 'KEYWORD' : 'IDENT',
        value: word,
      });
      i += word.length;
      continue;
    }

    const two = code.slice(i, i + 2);
    if (TWO_CHAR_OPS.has(two)) {
      tokens.push({ type: 'OP', value: two });
      i += 2;
      continue;
    }

    if ('+-*/%!<>?:.='.includes(ch)) {
      tokens.push({ type: 'OP', value: ch });
      i++;
      continue;
    }

    if ('(){}[];,'.includes(ch)) {
      tokens.push({ type: 'PUNCT', value: ch });
      i++;
      continue;
    }

    throw new Error(`Unexpected character '${ch}' in logic block`);
  }

  tokens.push({ type: 'EOF', value: '' });
  return tokens;
}

const TYPE_KEYWORDS = new Set(['string', 'int', 'float', 'double', 'bool', 'char', 'auto', 'var', 'let', 'const']);

export function parseTokens(tokens) {
  let pos = 0;

  const peek = (offset = 0) => tokens[pos + offset] || { type: 'EOF', value: '' };
  const consume = () => tokens[pos++];
  const match = (type, value) => {
    const t = peek();
    if (t.type === type && (value === undefined || t.value === value)) {
      pos++;
      return t;
    }
    return null;
  };
  const expect = (type, value, msg) => {
    const t = match(type, value);
    if (!t) {
      const got = peek();
      throw new Error(msg || `Expected '${value ?? type}' but found '${got.value || got.type}'`);
    }
    return t;
  };

  const consumeOptionalSemi = () => {
    while (match('PUNCT', ';')) {}
  };
  const consumeSemiIfPresent = () => {
    const next = peek();
    if (next.type === 'PUNCT' && next.value === ';') {
      pos++;
    } else if (next.type !== 'EOF' && !(next.type === 'PUNCT' && next.value === '}')) {
      throw new Error(`Expected ';' before '${next.value || next.type}'`);
    }
  };

  function isTypePrefix() {
    const t = peek();
    if (t.type === 'KEYWORD' && TYPE_KEYWORDS.has(t.value)) return true;

    if (t.type === 'KEYWORD' && t.value === 'std' && peek(1).value === '::' && peek(2).value === 'string') {
      return true;
    }
    return false;
  }

  function consumeTypePrefix() {
    if (peek().value === 'std' && peek(1).value === '::') {
      pos += 2;
    }
    consume();
  }

  function isCoutPrefix() {
    const t = peek();
    if (t.type === 'KEYWORD' && t.value === 'cout') return true;
    if (t.type === 'KEYWORD' && t.value === 'std' && peek(1).value === '::' && peek(2).value === 'cout') {
      return true;
    }
    return false;
  }

  function parseProgram() {
    const body = [];
    while (peek().type !== 'EOF') {
      if (match('PUNCT', ';')) continue;
      body.push(parseStatement());
    }
    return { type: 'Block', body };
  }

  function parseBlock() {
    expect('PUNCT', '{', "Expected '{'");
    const body = [];
    while (peek().type !== 'EOF' && !(peek().type === 'PUNCT' && peek().value === '}')) {
      if (match('PUNCT', ';')) continue;
      body.push(parseStatement());
    }
    expect('PUNCT', '}', "Expected '}' to close block");
    return { type: 'Block', body };
  }

  function parseStatement() {
    const t = peek();

    if (t.type === 'PUNCT' && t.value === '{') {
      return parseBlock();
    }

    if (t.type === 'KEYWORD' && t.value === 'if') {
      return parseIf();
    }

    if (t.type === 'KEYWORD' && t.value === 'while') {
      return parseWhile();
    }

    if (t.type === 'KEYWORD' && t.value === 'for') {
      return parseFor();
    }

    if (t.type === 'KEYWORD' && t.value === 'break') {
      consume();
      consumeSemiIfPresent();
      return { type: 'Break' };
    }

    if (t.type === 'KEYWORD' && t.value === 'continue') {
      consume();
      consumeSemiIfPresent();
      return { type: 'Continue' };
    }

    if (t.type === 'KEYWORD' && t.value === 'return') {
      consume();
      if (peek().value !== ';' && peek().value !== '}' && peek().type !== 'EOF') {
        parseExpression();
      }
      consumeSemiIfPresent();
      return { type: 'Return' };
    }

    if (isCoutPrefix()) {
      return parseCout();
    }

    if (isTypePrefix()) {
      const decl = parseVarDecl();
      consumeSemiIfPresent();
      return decl;
    }

    const expr = parseExpression();
    consumeSemiIfPresent();
    return { type: 'ExprStmt', expr };
  }

  function parseIf() {
    expect('KEYWORD', 'if');
    expect('PUNCT', '(', "Expected '(' after 'if'");
    const test = parseExpression();
    expect('PUNCT', ')', "Expected ')' after if condition");
    const consequent = parseStatement();
    let alternate = null;
    if (match('KEYWORD', 'else')) {
      alternate = parseStatement();
    }
    return { type: 'If', test, consequent, alternate };
  }

  function parseWhile() {
    expect('KEYWORD', 'while');
    expect('PUNCT', '(', "Expected '(' after 'while'");
    const test = parseExpression();
    expect('PUNCT', ')', "Expected ')' after while condition");
    const body = parseStatement();
    return { type: 'While', test, body };
  }

  function parseFor() {
    expect('KEYWORD', 'for');
    expect('PUNCT', '(', "Expected '(' after 'for'");
    let init = null;
    if (peek().value !== ';') {
      init = isTypePrefix() ? parseVarDecl() : { type: 'ExprStmt', expr: parseExpression() };
    }
    expect('PUNCT', ';', "Expected ';' after for-loop initializer");

    let test = null;
    if (peek().value !== ';') {
      test = parseExpression();
    }
    expect('PUNCT', ';', "Expected ';' after for-loop condition");

    let update = null;
    if (peek().value !== ')') {
      update = parseExpression();
    }
    expect('PUNCT', ')', "Expected ')' after for clauses");

    const body = parseStatement();
    return { type: 'For', init, test, update, body };
  }

  function parseVarDecl() {
    consumeTypePrefix();
    const decls = [];
    do {
      const idTok = expect('IDENT', undefined, 'Expected variable name');
      let init = null;
      if (match('OP', '=')) {
        init = parseExpression();
      }
      decls.push({ name: idTok.value, init });
    } while (match('PUNCT', ','));
    return { type: 'VarDecl', decls };
  }

  function parseCout() {
    if (peek().value === 'std' && peek(1).value === '::') {
      pos += 2;
    }
    expect('KEYWORD', 'cout');
    const parts = [];
    while (match('OP', '<<')) {
      parts.push(parseExpression());
    }
    if (parts.length === 0) {
      throw new Error("Expected '<<' after 'cout'");
    }
    consumeSemiIfPresent();
    return { type: 'Cout', parts };
  }

  function parseExpression() {
    return parseAssignment();
  }

  function parseAssignment() {
    const left = parseTernary();
    const op = peek();
    if (op.type === 'OP' && ['=', '+=', '-=', '*=', '/='].includes(op.value)) {
      if (left.type !== 'Ident') {
        throw new Error('Left side of assignment must be a variable name');
      }
      consume();
      const right = parseAssignment();
      return { type: 'Assign', op: op.value, name: left.name, right };
    }
    return left;
  }

  function parseTernary() {
    let expr = parseOr();
    if (match('OP', '?')) {
      const consequent = parseExpression();
      expect('OP', ':', "Expected ':' in ternary expression");
      const alternate = parseTernary();
      expr = { type: 'Ternary', test: expr, consequent, alternate };
    }
    return expr;
  }

  function parseOr() {
    let left = parseAnd();
    while (match('OP', '||')) {
      left = { type: 'Logical', op: '||', left, right: parseAnd() };
    }
    return left;
  }

  function parseAnd() {
    let left = parseEquality();
    while (match('OP', '&&')) {
      left = { type: 'Logical', op: '&&', left, right: parseEquality() };
    }
    return left;
  }

  function parseEquality() {
    let left = parseComparison();
    while (peek().type === 'OP' && (peek().value === '==' || peek().value === '!=')) {
      const op = consume().value;
      left = { type: 'Binary', op, left, right: parseComparison() };
    }
    return left;
  }

  function parseComparison() {
    let left = parseAdditive();
    while (peek().type === 'OP' && ['<', '<=', '>', '>='].includes(peek().value)) {
      const op = consume().value;
      left = { type: 'Binary', op, left, right: parseAdditive() };
    }
    return left;
  }

  function parseAdditive() {
    let left = parseMultiplicative();
    while (peek().type === 'OP' && (peek().value === '+' || peek().value === '-')) {
      const op = consume().value;
      left = { type: 'Binary', op, left, right: parseMultiplicative() };
    }
    return left;
  }

  function parseMultiplicative() {
    let left = parseUnary();
    while (peek().type === 'OP' && ['*', '/', '%'].includes(peek().value)) {
      const op = consume().value;
      left = { type: 'Binary', op, left, right: parseUnary() };
    }
    return left;
  }

  function parseUnary() {
    if (peek().type === 'OP' && ['!', '-', '+'].includes(peek().value)) {
      const op = consume().value;
      return { type: 'Unary', op, arg: parseUnary() };
    }
    if (peek().type === 'OP' && (peek().value === '++' || peek().value === '--')) {
      const op = consume().value;
      const target = parsePostfix();
      if (target.type !== 'Ident') throw new Error(`Expected variable after '${op}'`);
      return { type: 'Update', op, prefix: true, name: target.name };
    }
    return parsePostfix();
  }

  function parsePostfix() {
    let expr = parsePrimary();

    while (true) {
      if (match('OP', '.')) {
        const prop = expect('IDENT', undefined, "Expected method or property name after '.'").value;
        if (match('PUNCT', '(')) {
          const args = [];
          if (peek().value !== ')') {
            do {
              args.push(parseExpression());
            } while (match('PUNCT', ','));
          }
          expect('PUNCT', ')', "Expected ')' after method arguments");
          expr = { type: 'MethodCall', object: expr, method: prop, args };
        } else {
          expr = { type: 'Member', object: expr, prop };
        }
      } else if (peek().type === 'OP' && (peek().value === '++' || peek().value === '--')) {
        if (expr.type !== 'Ident') throw new Error(`Invalid target for '${peek().value}'`);
        const op = consume().value;
        expr = { type: 'Update', op, prefix: false, name: expr.name };
      } else {
        break;
      }
    }

    return expr;
  }

  function parsePrimary() {
    const t = peek();

    if (t.type === 'STRING') {
      consume();
      return { type: 'Literal', kind: 'string', value: t.value };
    }

    if (t.type === 'NUMBER') {
      consume();
      return { type: 'Literal', kind: 'number', value: t.value };
    }

    if (t.type === 'PLACEHOLDER') {
      consume();
      return { type: 'Placeholder', name: t.value };
    }

    if (t.type === 'KEYWORD') {
      if (t.value === 'true') { consume(); return { type: 'Literal', kind: 'boolean', value: true }; }
      if (t.value === 'false') { consume(); return { type: 'Literal', kind: 'boolean', value: false }; }
      if (t.value === 'null' || t.value === 'nullptr') { consume(); return { type: 'Literal', kind: 'string', value: '' }; }
      if (t.value === 'endl') { consume(); return { type: 'Endl' }; }
      if (t.value === 'std' && peek(1).value === '::' && peek(2).value === 'endl') {
        pos += 3;
        return { type: 'Endl' };
      }
    }

    if (t.type === 'IDENT') {
      consume();
      if (match('PUNCT', '(')) {
        const args = [];
        if (peek().value !== ')') {
          do {
            args.push(parseExpression());
          } while (match('PUNCT', ','));
        }
        expect('PUNCT', ')', "Expected ')' after function arguments");
        return { type: 'Call', name: t.value, args };
      }
      return { type: 'Ident', name: t.value };
    }

    if (match('PUNCT', '(')) {
      const inner = parseExpression();
      expect('PUNCT', ')', "Expected closing ')'");
      return inner;
    }

    throw new Error(`Unexpected token '${t.value || t.type}'`);
  }

  const ast = parseProgram();
  consumeOptionalSemi();
  return ast;
}

const BREAK_SIG = { signal: 'break' };
const CONTINUE_SIG = { signal: 'continue' };
const RETURN_SIG = { signal: 'return' };

function isTruthy(val) {
  if (typeof val === 'boolean') return val;
  if (typeof val === 'number') return val !== 0 && !Number.isNaN(val);
  if (typeof val === 'string') return val.trim().length > 0;
  return Boolean(val);
}

function compareEqual(a, b) {
  if (typeof a === 'number' && typeof b === 'string' && b.trim() !== '' && !Number.isNaN(Number(b))) {
    return a === Number(b);
  }
  if (typeof b === 'number' && typeof a === 'string' && a.trim() !== '' && !Number.isNaN(Number(a))) {
    return Number(a) === b;
  }
  return a === b;
}

function compareRel(a, b, op) {
  let lhs = a;
  let rhs = b;
  if (typeof a === 'number' || typeof b === 'number') {
    const na = Number(a);
    const nb = Number(b);
    if (!Number.isNaN(na) && !Number.isNaN(nb)) {
      lhs = na;
      rhs = nb;
    }
  }
  if (op === '<') return lhs < rhs;
  if (op === '<=') return lhs <= rhs;
  if (op === '>') return lhs > rhs;
  if (op === '>=') return lhs >= rhs;
  return false;
}

function evaluateAst(ast, data = {}, options = {}) {
  const { isHtml = true } = options;
  let output = '';
  let steps = 0;

  const createScope = (parent = null) => ({ parent, vars: new Map() });
  const rootScope = createScope(null);

  const findScope = (scope, name) => {
    let cur = scope;
    while (cur) {
      if (cur.vars.has(name)) return cur;
      cur = cur.parent;
    }
    return null;
  };

  const guardStep = () => {
    steps++;
    if (steps > MAX_EXECUTION_STEPS) {
      throw new Error(`Execution limit (${MAX_EXECUTION_STEPS} steps) exceeded — check for infinite loops`);
    }
  };

  function evalExpr(node, scope) {
    switch (node.type) {
      case 'Literal':
        if (node.kind === 'string') {
          return replacePlaceholders(node.value, data);
        }
        return node.value;

      case 'Endl':
        return isHtml ? '<br />' : '\n';

      case 'Placeholder':
        return resolveField(node.name, data);

      case 'Ident': {
        const s = findScope(scope, node.name);
        if (s) return s.vars.get(node.name);
        return resolveField(node.name, data);
      }

      case 'Unary': {
        const v = evalExpr(node.arg, scope);
        if (node.op === '!') return !isTruthy(v);
        if (node.op === '-') return -Number(v);
        if (node.op === '+') return +Number(v);
        return v;
      }

      case 'Logical': {
        const left = evalExpr(node.left, scope);
        if (node.op === '&&') return isTruthy(left) ? isTruthy(evalExpr(node.right, scope)) : false;
        if (node.op === '||') return isTruthy(left) ? true : isTruthy(evalExpr(node.right, scope));
        return false;
      }

      case 'Ternary': {
        const cond = evalExpr(node.test, scope);
        return isTruthy(cond) ? evalExpr(node.consequent, scope) : evalExpr(node.alternate, scope);
      }

      case 'Binary': {
        const l = evalExpr(node.left, scope);
        const r = evalExpr(node.right, scope);
        switch (node.op) {
          case '==': return compareEqual(l, r);
          case '!=': return !compareEqual(l, r);
          case '<':
          case '<=':
          case '>':
          case '>=': return compareRel(l, r, node.op);
          case '+':
            return (typeof l === 'number' && typeof r === 'number')
              ? l + r
              : `${l ?? ''}${r ?? ''}`;
          case '-': return Number(l) - Number(r);
          case '*': return Number(l) * Number(r);
          case '/': return Number(r) === 0 ? 0 : Number(l) / Number(r);
          case '%': return Number(r) === 0 ? 0 : Number(l) % Number(r);
          default: return '';
        }
      }

      case 'Assign': {
        const val = evalExpr(node.right, scope);
        const targetScope = findScope(scope, node.name) || scope;
        const cur = targetScope.vars.get(node.name);
        let next = val;
        if (node.op === '+=') {
          next = (typeof cur === 'number' && typeof val === 'number') ? cur + val : `${cur ?? ''}${val ?? ''}`;
        } else if (node.op === '-=') {
          next = Number(cur || 0) - Number(val);
        } else if (node.op === '*=') {
          next = Number(cur || 0) * Number(val);
        } else if (node.op === '/=') {
          next = Number(val) === 0 ? 0 : Number(cur || 0) / Number(val);
        }
        targetScope.vars.set(node.name, next);
        return next;
      }

      case 'Update': {
        const targetScope = findScope(scope, node.name) || scope;
        const cur = Number(targetScope.vars.get(node.name) || 0);
        const next = node.op === '++' ? cur + 1 : cur - 1;
        targetScope.vars.set(node.name, next);
        return node.prefix ? next : cur;
      }

      case 'MethodCall': {
        const obj = String(evalExpr(node.object, scope) ?? '');
        const args = node.args.map(a => evalExpr(a, scope));
        switch (node.method) {
          case 'empty': return obj.trim().length === 0;
          case 'length':
          case 'size': return obj.length;
          case 'trim': return obj.trim();
          case 'toLowerCase':
          case 'lower': return obj.toLowerCase();
          case 'toUpperCase':
          case 'upper': return obj.toUpperCase();
          case 'contains':
          case 'includes': return obj.toLowerCase().includes(String(args[0] ?? '').toLowerCase());
          case 'startsWith': return obj.startsWith(String(args[0] ?? ''));
          case 'endsWith': return obj.endsWith(String(args[0] ?? ''));
          default:
            throw new Error(`Unsupported string method '.${node.method}()'`);
        }
      }

      case 'Member': {
        const obj = String(evalExpr(node.object, scope) ?? '');
        if (node.prop === 'length' || node.prop === 'size') return obj.length;
        return '';
      }

      case 'Call': {
        const args = node.args.map(a => evalExpr(a, scope));
        const a0 = String(args[0] ?? '');
        switch (node.name) {
          case 'empty': return a0.trim().length === 0;
          case 'len':
          case 'length':
          case 'size': return a0.length;
          case 'trim': return a0.trim();
          case 'lower': return a0.toLowerCase();
          case 'upper': return a0.toUpperCase();
          case 'contains': return a0.toLowerCase().includes(String(args[1] ?? '').toLowerCase());
          case 'str':
          case 'to_string': return a0;
          default:
            throw new Error(`Unknown function '${node.name}()'`);
        }
      }

      default:
        return '';
    }
  }

  function execStmt(node, scope) {
    guardStep();
    switch (node.type) {
      case 'Block': {
        const childScope = createScope(scope);
        for (const stmt of node.body) {
          const sig = execStmt(stmt, childScope);
          if (sig) return sig;
        }
        return null;
      }

      case 'If': {
        if (isTruthy(evalExpr(node.test, scope))) {
          return execStmt(node.consequent, scope);
        } else if (node.alternate) {
          return execStmt(node.alternate, scope);
        }
        return null;
      }

      case 'While': {
        while (isTruthy(evalExpr(node.test, scope))) {
          guardStep();
          const sig = execStmt(node.body, scope);
          if (sig === BREAK_SIG) break;
          if (sig === RETURN_SIG) return RETURN_SIG;
        }
        return null;
      }

      case 'For': {
        const loopScope = createScope(scope);
        if (node.init) execStmt(node.init, loopScope);
        while (!node.test || isTruthy(evalExpr(node.test, loopScope))) {
          guardStep();
          const sig = execStmt(node.body, loopScope);
          if (sig === BREAK_SIG) break;
          if (sig === RETURN_SIG) return RETURN_SIG;
          if (node.update) evalExpr(node.update, loopScope);
        }
        return null;
      }

      case 'VarDecl': {
        for (const d of node.decls) {
          const val = d.init ? evalExpr(d.init, scope) : '';
          scope.vars.set(d.name, val);
        }
        return null;
      }

      case 'Cout': {
        for (const part of node.parts) {
          const val = evalExpr(part, scope);
          if (val !== undefined && val !== null) {
            output += String(val);
          }
        }
        return null;
      }

      case 'ExprStmt':
        evalExpr(node.expr, scope);
        return null;

      case 'Break':
        return BREAK_SIG;

      case 'Continue':
        return CONTINUE_SIG;

      case 'Return':
        return RETURN_SIG;

      default:
        return null;
    }
  }

  execStmt(ast, rootScope);
  return output;
}

export function evaluateLogicBlock(rawInner, data = {}, options = {}) {
  const cleanCode = cleanLogicHtml(rawInner);
  if (!cleanCode.trim()) return '';
  const tokens = tokenize(cleanCode);
  const ast = parseTokens(tokens);
  return evaluateAst(ast, data, options);
}

export function validateTemplateLogic(subject = '', body = '') {
  const errors = [];
  let blockCount = 0;

  const checkSource = (srcName, text, isHtml) => {
    const blocks = findLogicBlocks(text || '');
    blocks.forEach((blk, idx) => {
      blockCount++;
      if (blk.unclosed) {
        errors.push({
          source: srcName,
          blockIndex: idx + 1,
          message: `${srcName} Block #${idx + 1}: Missing closing ']]'`,
        });
        return;
      }
      try {

        evaluateLogicBlock(blk.rawInner, {}, { isHtml });
      } catch (err) {
        errors.push({
          source: srcName,
          blockIndex: idx + 1,
          message: `${srcName} Block #${idx + 1}: ${err.message}`,
        });
      }
    });
  };

  checkSource('Subject', subject, false);
  checkSource('Body', body, true);

  return {
    hasLogic: blockCount > 0,
    blockCount,
    valid: errors.length === 0,
    errors,
  };
}

function cleanupEvaluatedHtml(html = '') {
  let out = html;

  const emptyTagPattern = /<(p|div|li|span|b|strong|i|em|u|font)(?:\s[^>]*)?>\s*(?:<br\s*\/?>|\s|&nbsp;)*\uE000BULKMAIL_EMPTY_LOGIC\uE001\s*(?:<br\s*\/?>|\s|&nbsp;)*<\/\1>/gi;
  let prev;
  do {
    prev = out;
    out = out.replace(emptyTagPattern, EMPTY_SENTINEL);
  } while (out !== prev);

  out = out.replaceAll(EMPTY_SENTINEL, '');

  out = out.replace(/<(ul|ol)(?:\s[^>]*)?>\s*<\/\1>/gi, '');

  out = out.replace(
    /<(p|div)(?:\s[^>]*)?>\s*\uE002BULKMAIL_BLOCK_START\uE003([\s\S]*?)\uE004BULKMAIL_BLOCK_END\uE005\s*<\/\1>/gi,
    (_, _tag, inner) => inner.trim()
  );
  out = out.replaceAll(BLOCK_START_SENTINEL, '').replaceAll(BLOCK_END_SENTINEL, '');

  return out;
}

export function interpolateTemplate(template = '', data = {}, options = {}) {
  if (!template) return '';
  const { isHtml = true, silentOnError = true } = options;
  const blocks = findLogicBlocks(template);

  if (blocks.length === 0) {
    return replacePlaceholders(template, data);
  }

  let cursor = 0;
  let assembled = '';

  for (const blk of blocks) {

    assembled += replacePlaceholders(template.slice(cursor, blk.start), data);

    if (blk.unclosed) {
      if (!silentOnError) throw new Error("Missing closing ']]' in logic block");
      assembled += replacePlaceholders(template.slice(blk.start), data);
      cursor = template.length;
      break;
    }

    try {
      const rendered = evaluateLogicBlock(blk.rawInner, data, { isHtml });
      if (rendered === '') {
        assembled += isHtml ? EMPTY_SENTINEL : '';
      } else if (isHtml && /^\s*<(?:ul|ol|p|div|h[1-6]|table|blockquote)\b/i.test(rendered)) {
        assembled += `${BLOCK_START_SENTINEL}${rendered}${BLOCK_END_SENTINEL}`;
      } else {
        assembled += rendered;
      }
    } catch (err) {
      if (!silentOnError) throw err;
      console.warn('[TemplateEngine] Logic block error:', err.message);
      assembled += '';
    }

    cursor = blk.end;
  }

  if (cursor < template.length) {
    assembled += replacePlaceholders(template.slice(cursor), data);
  }

  return isHtml ? cleanupEvaluatedHtml(assembled) : assembled.trim();
}
