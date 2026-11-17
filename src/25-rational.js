// SPDX-License-Identifier: MIT
/* 模块 6/11：有理式解析（分子、分母均为多项式） */
(function (NS) {
  'use strict';
  const Frac = NS.Frac;
  const Error_ = NS.EquationError;
  const P = NS.poly;
  const F = NS.fmt;
  const ONE = P.ONE;
  const ZERO = P.ZERO;

  function trim(p) { return P.pTrim(p); }
  function degree(p) { return trim(p).length - 1; }
  function isZero(p) { return trim(p).length === 1 && trim(p)[0].isZero(); }

  function normalize(num, den, excluded) {
    num = trim(num);
    den = trim(den);
    if (isZero(den)) throw new Error_('分母不能为 0');
    if (den.length === 1) {
      num = P.pScale(num, den[0].inv());
      den = [ONE];
    }
    return { num: num, den: den, excluded: excluded || [] };
  }

  function mergeExcluded(a, b) { return a.concat(b); }

  function samePoly(a, b) {
    a = trim(a); b = trim(b);
    if (a.length !== b.length) return false;
    for (let i = 0; i < a.length; i++) if (a[i].cmp(b[i]) !== 0) return false;
    return true;
  }

  function uniqueExcluded(list) {
    const out = [];
    list.forEach(function (p) {
      p = trim(p);
      const lead = p[p.length - 1];
      if (!lead.isZero()) p = P.pScale(p, lead.inv());
      if (!out.some(function (old) { return samePoly(old, p); })) out.push(p);
    });
    return out;
  }

  function add(a, b, sign) {
    const n1 = P.pMul(a.num, b.den);
    const n2 = P.pMul(b.num, a.den);
    return normalize(sign > 0 ? P.pAdd(n1, n2) : P.pSub(n1, n2), P.pMul(a.den, b.den), mergeExcluded(a.excluded, b.excluded));
  }

  function multiply(a, b) {
    return normalize(P.pMul(a.num, b.num), P.pMul(a.den, b.den), mergeExcluded(a.excluded, b.excluded));
  }

  function divide(a, b) {
    if (isZero(b.num)) throw new Error_('除数不能为 0');
    const excluded = mergeExcluded(a.excluded, b.excluded);
    if (degree(b.num) > 0) excluded.push(b.num);
    return normalize(P.pMul(a.num, b.den), P.pMul(a.den, b.num), excluded);
  }

  function powPoly(p, exponent) {
    let out = [ONE];
    for (let i = 0; i < exponent; i++) out = P.pMul(out, p);
    return out;
  }

  function power(base, exponent) {
    if (exponent.den.length !== 1 || !exponent.den[0].isOne() || exponent.num.length !== 1 || exponent.num[0].d !== 1n) {
      throw new Error_('指数必须是整数常数');
    }
    let n = exponent.num[0].n;
    if (n < -20n || n > 20n) throw new Error_('指数绝对值最大支持 20');
    const excluded = base.excluded.slice();
    if (n < 0n) {
      if (isZero(base.num)) throw new Error_('零不能作为负指数的底数');
      if (degree(base.num) > 0) excluded.push(base.num);
      n = -n;
      return normalize(powPoly(base.den, Number(n)), powPoly(base.num, Number(n)), excluded);
    }
    return normalize(powPoly(base.num, Number(n)), powPoly(base.den, Number(n)), excluded);
  }

  function RationalParser(tokens) {
    this.tk = tokens;
    this.pos = 0;
    this.variable = null;
  }
  RationalParser.prototype.peek = function () { return this.tk[this.pos]; };
  RationalParser.prototype.next = function () { return this.tk[this.pos++]; };
  RationalParser.prototype.isOp = function (ch) {
    const k = this.peek();
    return !!k && k.t === 'op' && k.v === ch;
  };
  RationalParser.prototype.expect = function (t) {
    const k = this.next();
    if (!k || k.t !== t) throw new Error_('括号不匹配或表达式不完整');
    return k;
  };
  RationalParser.prototype.parseEquation = function () {
    if (!this.tk.length) throw new Error_('请输入一个方程，例如 1/x = 2');
    const left = this.parseExpr();
    let right = normalize([ZERO], [ONE]);
    if (this.peek() && this.peek().t === 'eq') {
      this.next();
      right = this.parseExpr();
    }
    if (this.pos < this.tk.length) throw new Error_('等号后面还有无法解析的内容，请检查运算符和括号');
    if (!this.variable) this.variable = 'x';
    return {
      left: left, right: right, variable: this.variable,
      normalized: NS.parser.normalizeInput(this.source),
      crossLeft: P.pMul(left.num, right.den),
      crossRight: P.pMul(right.num, left.den),
      excluded: mergeExcluded(left.excluded, right.excluded)
    };
  };
  RationalParser.prototype.parseExpr = function () {
    let node = this.parseTerm();
    for (;;) {
      if (this.isOp('+') || this.isOp('-')) {
        const op = this.next().v;
        node = add(node, this.parseTerm(), op === '+' ? 1 : -1);
      } else break;
    }
    return node;
  };
  RationalParser.prototype.parseTerm = function () {
    let node = this.parseUnary();
    for (;;) {
      const k = this.peek();
      if (!k) break;
      if (k.t === 'op' && (k.v === '*' || k.v === '/')) {
        this.next();
        const rhs = this.parseUnary();
        node = k.v === '*' ? multiply(node, rhs) : divide(node, rhs);
      } else if (k.t === 'num' || k.t === 'id' || k.t === 'lp') {
        node = multiply(node, this.parseUnary());
      } else break;
    }
    return node;
  };
  RationalParser.prototype.parseUnary = function () {
    if (this.isOp('+') || this.isOp('-')) {
      const op = this.next().v;
      const value = this.parseUnary();
      return op === '+' ? value : normalize(P.pNeg(value.num), value.den, value.excluded);
    }
    return this.parsePower();
  };
  RationalParser.prototype.parsePower = function () {
    const base = this.parsePrimary();
    if (this.isOp('^')) {
      this.next();
      return power(base, this.parseUnary());
    }
    return base;
  };
  RationalParser.prototype.parsePrimary = function () {
    const k = this.next();
    if (!k) throw new Error_('表达式不完整，请检查是否漏写了数字或符号');
    if (k.t === 'num') return normalize([k.v], [ONE]);
    if (k.t === 'id') {
      if (!this.variable) this.variable = k.v;
      else if (this.variable.toLowerCase() !== k.v.toLowerCase()) {
        throw new Error_('目前只支持一个未知数（同时出现了 ' + this.variable + ' 和 ' + k.v + '）');
      }
      return normalize([ZERO, ONE], [ONE]);
    }
    if (k.t === 'lp') {
      const inner = this.parseExpr();
      this.expect('rp');
      return inner;
    }
    throw new Error_('符号位置不对：' + (k.v || k.t));
  };

  function formatRational(value, variable) {
    const numerator = F.polyToText(value.num, variable);
    if (value.den.length === 1 && value.den[0].isOne()) return numerator;
    return '(' + numerator + ')/(' + F.polyToText(value.den, variable) + ')';
  }

  function parseRationalEquationText(text) {
    const normalized = NS.parser.normalizeInput(text);
    const parser = new RationalParser(NS.parser.tokenize(normalized));
    parser.source = text;
    const parsed = parser.parseEquation();
    parsed.normalized = normalized;
    parsed.leftText = formatRational(parsed.left, parsed.variable);
    parsed.rightText = formatRational(parsed.right, parsed.variable);
    parsed.denominatorText = F.polyToText(P.pMul(parsed.left.den, parsed.right.den), parsed.variable);
    parsed.restrictions = uniqueExcluded(parsed.excluded).map(function (p) { return trim(p); });
    return parsed;
  }

  NS.rationalParser = { parseEquationText: parseRationalEquationText };
})(typeof globalThis !== 'undefined' ? (globalThis.__EqSolver = globalThis.__EqSolver || {}) : this);
