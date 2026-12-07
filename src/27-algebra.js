// SPDX-License-Identifier: MIT
/* 精确符号代数：多变量整式化简、二元一次方程整理与方程组求解。 */
(function (NS) {
  'use strict';
  const Error_ = NS.EquationError;
  const F = NS.fmt;
  const ZERO = NS.poly.ZERO, ONE = NS.poly.ONE;
  const LIMIT = 1000;

  /* 单项式键是按字母排序的变量串，例如 xxy 表示 x²y。空串表示常数项。 */
  function constant(c) { return c.isZero() ? new Map() : new Map([['', c]]); }
  function put(p, key, c) {
    if (c.isZero()) p.delete(key);
    else p.set(key, c);
    if (p.size > LIMIT) throw new Error_('展开后的项数太多（最多 1000 项）');
  }
  function add(a, b) {
    const out = new Map(a);
    b.forEach(function (c, k) { put(out, k, (out.get(k) || ZERO).add(c)); });
    return out;
  }
  function scale(a, c) {
    const out = new Map();
    a.forEach(function (v, k) { put(out, k, v.mul(c)); });
    return out;
  }
  function sub(a, b) { return add(a, scale(b, ONE.neg())); }
  function mul(a, b) {
    const out = new Map();
    a.forEach(function (c, k) {
      b.forEach(function (d, j) {
        const key = (k + j).split('').sort().join('');
        if (key.length > 20) throw new Error_('化简后的总次数过高（最多 20 次）');
        put(out, key, (out.get(key) || ZERO).add(c.mul(d)));
      });
    });
    return out;
  }
  function scalar(p) {
    if (Array.from(p.keys()).some(function (k) { return k !== ''; })) return null;
    return p.get('') || ZERO;
  }
  function power(a, exp) {
    const c = scalar(exp);
    if (!c || c.d !== 1n || c.n < 0n || c.n > 20n) {
      throw new Error_('化简的指数必须是 0~20 的整数常数');
    }
    let out = constant(ONE);
    for (let i = 0n; i < c.n; i++) out = mul(out, a);
    return out;
  }

  /* 沿用精确分词与运算优先级，只替换多项式运算和变量收集。 */
  function Parser(tokens) {
    NS.parser.Parser.call(this, tokens);
    this.variables = [];
  }
  Parser.prototype = Object.create(NS.parser.Parser.prototype);
  Parser.prototype.constructor = Parser;
  Parser.prototype.parseExpr = function () {
    let p = this.parseTerm();
    while (this.isOp('+') || this.isOp('-')) {
      const op = this.next().v, q = this.parseTerm();
      p = op === '+' ? add(p, q) : sub(p, q);
    }
    return p;
  };
  Parser.prototype.parseTerm = function () {
    let p = this.parseUnary();
    for (;;) {
      const t = this.peek();
      if (!t) break;
      if (this.isOp('*') || this.isOp('/')) {
        const op = this.next().v, q = this.parseUnary();
        if (op === '*') p = mul(p, q);
        else {
          const c = scalar(q);
          if (!c) throw new Error_('整式化简暂只支持除以非零常数，分母不能含未知数');
          if (c.isZero()) throw new Error_('除数不能为 0');
          p = scale(p, c.inv());
        }
      } else if (t.t === 'num' || t.t === 'id' || t.t === 'lp') p = mul(p, this.parseUnary());
      else break;
    }
    return p;
  };
  Parser.prototype.parseUnary = function () {
    if (this.isOp('+')) { this.next(); return this.parseUnary(); }
    if (this.isOp('-')) { this.next(); return scale(this.parseUnary(), ONE.neg()); }
    return this.parsePower();
  };
  Parser.prototype.parsePower = function () {
    const p = this.parsePrimary();
    if (!this.isOp('^')) return p;
    this.next();
    return power(p, this.parseUnary());
  };
  Parser.prototype.parsePrimary = function () {
    const t = this.next();
    if (!t) throw new Error_('表达式不完整，请检查是否漏写了数字或符号');
    if (t.t === 'num') return constant(t.v);
    if (t.t === 'id') {
      const v = t.v.toLowerCase();
      if (this.variables.indexOf(v) < 0) this.variables.push(v);
      return new Map([[v, ONE]]);
    }
    if (t.t === 'lp') {
      const p = this.parseExpr();
      this.expect('rp');
      return p;
    }
    throw new Error_('符号位置不对：' + (t.v || t.t));
  };

  function parse(text, equation) {
    const raw = String(text == null ? '' : text).trim();
    if (!raw) throw new Error_('请输入需要化简的表达式或方程');
    if (raw.length > 4000) throw new Error_('表达式太长（最多 4000 个字符）');
    const normalized = NS.parser.normalizeInput(raw).replace(/\*\*/g, '^');
    // 先展开科学计数法，再检查名称；否则 1e3 里的 e 会被误当成常数名。
    const calls = normalized.match(/[A-Za-z_][A-Za-z0-9_]*\s*\(/g) || [];
    calls.forEach(function (call) {
      const name = call.replace(/\s*\($/, '').toLowerCase();
      if (name.length > 1 && !NS.expr.FUNCTIONS[name]) throw new Error_('未知的名称：' + name);
    });
    if (NS.expr.hasFunctionCall(normalized)) throw new Error_('符号化简暂不支持函数，只支持有理数系数的整式');
    const words = normalized.match(/[a-zA-Z]+/g) || [];
    words.forEach(function (w) {
      const name = w.toLowerCase();
      if (NS.expr.CONSTANTS[name] || name === 'ans' || NS.expr.FUNCTIONS[name]) {
        throw new Error_('符号化简只支持单字母未知数和有理数系数；不支持名称：' + w);
      }
    });
    const parser = new Parser(NS.parser.tokenize(normalized));
    const left = parser.parseExpr();
    let right = null;
    if (parser.peek() && parser.peek().t === 'eq') {
      if (!equation) throw new Error_('表达式里不能包含等号');
      parser.next(); right = parser.parseExpr();
    } else if (equation) throw new Error_('方程需要一个等号，例如 2x+y=3');
    if (parser.peek()) throw new Error_('存在多余的内容，请检查等号、括号和运算符');
    return { left: left, right: right, variables: parser.variables.sort(), normalized: normalized };
  }

  function toText(p) {
    const keys = Array.from(p.keys()).sort(function (a, b) {
      return b.length - a.length || (a < b ? -1 : a > b ? 1 : 0);
    });
    const parts = [];
    keys.forEach(function (k) {
      const c = p.get(k), neg = c.n < 0n, a = c.abs();
      const vars = k.replace(/([a-z])\1*/g, function (s, v) {
        return v + (s.length === 1 ? '' : s.length === 2 ? '²' : s.length === 3 ? '³' : '^' + s.length);
      });
      const body = k ? (a.isOne() ? '' : F.fmtCoef(a)) + vars : F.fmtFrac(a);
      parts.push((parts.length ? (neg ? ' - ' : ' + ') : (neg ? '-' : '')) + body);
    });
    return parts.join('') || '0';
  }
  function step(res, title, lines) {
    res.steps.push({ title: (NS.CIRCLED[res.steps.length] || (res.steps.length + 1)) + ' ' + title, lines: lines });
  }
  function base(text, mode) { return { ok: true, mode: mode, input: String(text).trim(), steps: [] }; }

  function simplifyExpression(text) {
    const p = parse(text, false), res = base(text, 'simplify');
    res.variables = p.variables;
    res.simplified = res.solutionText = toText(p.left);
    res.typeName = '含未知数的表达式化简';
    step(res, '原表达式', [res.input]);
    step(res, '展开括号、合并同类项', ['按分配律展开乘法和非负整数幂；变量及各变量次数相同的项合并，系数用精确分数计算。', res.simplified]);
    step(res, '化简结果', [res.simplified]);
    return res;
  }

  function linear(text) {
    const p = parse(text, true), diff = sub(p.left, p.right);
    if (p.variables.length > 2) throw new Error_('二元一次方程最多支持两个未知数');
    if (Array.from(diff.keys()).some(function (k) { return k.length > 1; })) {
      throw new Error_('化简后不是一次方程：不能含平方项或未知数之间的乘积');
    }
    const terms = new Map(diff); terms.delete('');
    const c = (diff.get('') || ZERO).neg();
    return { variables: p.variables, terms: terms, c: c, left: toText(p.left), right: toText(p.right) };
  }
  function primitive(row) {
    const vals = Array.from(row.terms.values()).concat([row.c]);
    let lcm = 1n, gcd = 0n;
    vals.forEach(function (v) { lcm = NS.util.lcmBig(lcm, v.d); });
    vals.forEach(function (v) { gcd = NS.util.gcdBig(gcd, v.n * (lcm / v.d)); });
    if (gcd === 0n) return row;
    const firstKey = Array.from(row.terms.keys()).sort()[0];
    const first = firstKey ? row.terms.get(firstKey) : row.c;
    const factor = new NS.Frac(first.n < 0n ? -lcm : lcm, gcd);
    return { terms: scale(row.terms, factor), c: row.c.mul(factor) };
  }
  function rowText(row) { return toText(row.terms) + ' = ' + F.fmtFrac(row.c); }
  function simplifyEquation(text) {
    const row = linear(text), clean = primitive(row), res = base(text, 'linear-equation');
    res.variables = row.variables;
    res.standard = res.simplified = res.solutionText = rowText(clean);
    res.typeName = '二元一次方程化简';
    res.coefficients = {};
    row.variables.forEach(function (v) { res.coefficients[v] = F.fmtFrac(clean.terms.get(v) || ZERO); });
    res.coefficients.constant = F.fmtFrac(clean.c);
    res.solutionType = clean.terms.size ? 'relation' : clean.c.isZero() ? 'identity' : 'none';
    res.note = clean.terms.size
      ? '这是未知数之间的关系。输入两条独立的一次方程可以求出唯一解。'
      : clean.c.isZero() ? '恒等式：所有实数取值都满足原方程。' : '矛盾等式：原方程无解。';
    step(res, '展开并合并两边', [row.left + ' = ' + row.right]);
    step(res, '移项整理', ['未知数项移到左边，常数项移到右边。', rowText(row)]);
    step(res, '去分母并约去公因数', [res.standard, res.note]);
    return res;
  }
  function splitSystem(text) {
    if (Array.isArray(text)) return text.map(function (s) { return String(s).trim(); });
    return String(text == null ? '' : text).trim().replace(/^\{([\s\S]*)\}$/, '$1')
      .split(/[;；\r\n,，]+/).map(function (s) { return s.trim(); });
  }
  function solveSystem(text) {
    const equations = splitSystem(text);
    if (equations.length !== 2 || equations.some(function (s) { return !s; })) {
      throw new Error_('请输入两条一次方程，用分号或换行分隔，例如 x+y=3; x-y=1');
    }
    const rows = equations.map(linear);
    const vars = Array.from(new Set(rows[0].variables.concat(rows[1].variables))).sort();
    if (vars.length !== 2) throw new Error_('二元一次方程组需要恰好两个未知数');
    const u = vars[0], v = vars[1];
    const a = rows[0].terms.get(u) || ZERO, b = rows[0].terms.get(v) || ZERO, c = rows[0].c;
    const d = rows[1].terms.get(u) || ZERO, e = rows[1].terms.get(v) || ZERO, f = rows[1].c;
    const det = a.mul(e).sub(b.mul(d));
    const res = base(equations.join('; '), 'system');
    res.variables = vars;
    res.typeName = '二元一次方程组';
    res.standardEquations = rows.map(rowText);
    step(res, '整理方程组', res.standardEquations.map(function (s, i) { return (i ? '② ' : '① ') + s; }));
    if (!det.isZero()) {
      const dx = c.mul(e).sub(b.mul(f)), dy = a.mul(f).sub(c.mul(d));
      const x = dx.div(det), y = dy.div(det);
      res.solutionType = 'unique';
      res.values = {};
      res.values[u] = F.fmtFracBoth(x); res.values[v] = F.fmtFracBoth(y);
      res.solutionLines = [u + ' = ' + F.fmtFracBoth(x), v + ' = ' + F.fmtFracBoth(y)];
      step(res, '消元求解', [
        '设原式整理为 a' + u + ' + b' + v + ' = c，d' + u + ' + e' + v + ' = f。',
        'a = ' + a + '，b = ' + b + '，c = ' + c + '；d = ' + d + '，e = ' + e + '，f = ' + f,
        'e × ① − b × ②：(' + F.fmtFrac(det) + ')' + u + ' = ' + F.fmtFrac(dx),
        'a × ② − d × ①：(' + F.fmtFrac(det) + ')' + v + ' = ' + F.fmtFrac(dy)
      ].concat(res.solutionLines));
      step(res, '代入验算', rows.map(function (r, i) {
        const lhs = (r.terms.get(u) || ZERO).mul(x).add((r.terms.get(v) || ZERO).mul(y));
        return '第 ' + (i + 1) + ' 条：左边 = ' + F.fmtFrac(lhs) + '，右边 = ' + F.fmtFrac(r.c) + '，成立 ✓';
      }));
    } else {
      const impossible = rows.some(function (r) { return r.terms.size === 0 && !r.c.isZero(); }) ||
        !a.mul(f).sub(c.mul(d)).isZero() || !b.mul(f).sub(c.mul(e)).isZero();
      if (impossible) {
        res.solutionType = 'none'; res.solutionLines = ['无解'];
        step(res, '判断相容性', ['两条方程消元后出现矛盾，无法同时成立。']);
      } else {
        res.solutionType = 'infinite';
        const r = rows.find(function (row) { return row.terms.size; });
        if (!r) res.solutionLines = [u + '、' + v + ' 均可取任意实数'];
        else {
          // 优先将第二个变量设为参数；退化到只有一个变量时也保留另一个自由变量。
          const pivot = (r.terms.get(u) || ZERO).isZero() ? v : u;
          const free = pivot === u ? v : u;
          const coef = r.terms.get(pivot), other = r.terms.get(free) || ZERO;
          const param = ['t', 's', 'r'].find(function (name) { return vars.indexOf(name) < 0; });
          const expr = constant(r.c.div(coef));
          put(expr, param, other.neg().div(coef));
          res.solutionLines = [pivot + ' = ' + toText(expr), free + ' = ' + param, param + ' 为任意实数'];
        }
        step(res, '表示无穷多解', ['两条方程的有效约束相同，至少有一个变量可以自由取值。'].concat(res.solutionLines));
      }
    }
    res.solutionText = res.solutionLines.join('，');
    step(res, '结论', [res.solutionText]);
    return res;
  }
  NS.algebra = { parse: parse, toText: toText, simplifyExpression: simplifyExpression,
    simplifyEquation: simplifyEquation, solveSystem: solveSystem, splitSystem: splitSystem };
})(typeof globalThis !== 'undefined' ? (globalThis.__EqSolver = globalThis.__EqSolver || {}) : this);
