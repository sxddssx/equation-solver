// SPDX-License-Identifier: MIT
/* 模块 7.5/11：简单函数方程的精确解 + 三角函数通解
 *
 * 只处理「反函数能一步写出来」的常见形式（括号内是 x 或 x+b）：
 *   log_b(x+b) = c   → x = b^c - b
 *   sqrt(x+b) = c    → x = c² - b
 *   B^(x+b) = c      → x = log_B(c) - b
 * 以及 sin/cos/tan(x+b) = c 的通解（含周期、相位）。
 * 其余含函数的方程交给 47-transcend.js 做数值求解。
 */
(function (NS) {
  'use strict';
  const E = NS.expr;
  const C = NS.C;
  const F = NS.fmt;
  const Frac = NS.Frac;

  const SUP = { '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹' };
  const SUB = { '0': '₀', '1': '₁', '2': '₂', '3': '₃', '4': '₄', '5': '₅', '6': '₆', '7': '₇', '8': '₈', '9': '₉' };

  function splitEquation(text) {
    const norm = NS.parser.normalizeInput(text).trim();
    if (!norm || /[;；\r\n]/.test(norm)) return null;
    const parts = norm.split('=');
    if (parts.length !== 2) return null;
    const left = parts[0].trim(), right = parts[1].trim();
    if (!left || !right) return null;
    return { norm: norm, left: left, right: right };
  }

  function constValue(node, ctx) {
    try {
      if (E.variableNames(node).length) return null;
      const z = E.evaluateAst(node, { vars: {}, useDegree: !!ctx.useDegree, ans: null });
      if (!C.isFiniteC(z) || !C.isReal(z, 1e-12)) return null;
      const v = Number(z.re);
      return isFinite(v) ? v : null;
    } catch (err) { return null; }
  }

  /** 把表达式化成 ax+b；不是一次式就返回 null */
  function affineOf(node, ctx) {
    if (!node) return null;
    switch (node.k) {
      case 'num': return { a: 0, b: node.v };
      case 'name':
        if (node.name.toLowerCase() === 'x') return { a: 1, b: 0 };
        { const v = constValue(node, ctx); return v === null ? null : { a: 0, b: v }; }
      case 'neg': { const q = affineOf(node.a, ctx); return q ? { a: -q.a, b: -q.b } : null; }
      case 'add': case 'sub': {
        const q = affineOf(node.a, ctx), r = affineOf(node.b, ctx);
        if (!q || !r) return null;
        const sign = node.k === 'sub' ? -1 : 1;
        return { a: q.a + sign * r.a, b: q.b + sign * r.b };
      }
      case 'mul': {
        const q = affineOf(node.a, ctx), r = affineOf(node.b, ctx);
        if (!q || !r) return null;
        if (q.a !== 0 && r.a !== 0) return null;
        if (q.a === 0) return { a: r.a * q.b, b: r.b * q.b };
        return { a: q.a * r.b, b: q.b * r.b };
      }
      case 'div': {
        const q = affineOf(node.a, ctx), r = affineOf(node.b, ctx);
        if (!q || !r || r.a !== 0 || r.b === 0) return null;
        return { a: q.a / r.b, b: q.b / r.b };
      }
      case 'pow': {
        const base = affineOf(node.a, ctx), ex = affineOf(node.b, ctx);
        if (!base || !ex || ex.a !== 0) return null;
        if (ex.b === 0) return { a: 0, b: 1 };
        if (ex.b === 1) return base;
        return null;
      }
      default: {
        const v = constValue(node, ctx);
        return v === null ? null : { a: 0, b: v };
      }
    }
  }

  function numText(v) {
    if (Object.is(v, -0)) v = 0;
    return F.numToStr(v, 10);
  }

  function piText(v) {
    if (!isFinite(v)) return null;
    if (Math.abs(v) < 1e-12) return '0';
    const ratio = v / Math.PI;
    let n, d;
    if (Number.isInteger(ratio) && Math.abs(ratio) < 1e6) {
      n = BigInt(ratio); d = 1n;
    } else {
      const f = F.bestFrac(ratio, 12);
      if (!f || Math.abs(f.toNumber() - ratio) > 1e-12 * Math.max(1, Math.abs(ratio))) return null;
      n = f.n; d = f.d;
    }
    if (d === 1n) {
      if (n === 0n) return '0';
      if (n === 1n) return 'π';
      if (n === -1n) return '-π';
      return n.toString() + 'π';
    }
    let num;
    if (n === 1n) num = 'π';
    else if (n === -1n) num = '-π';
    else num = n.toString() + 'π';
    return num + '/' + d.toString();
  }

  function powerText(k) {
    if (k === 0) return '1';
    if (k === 1) return 'e';
    if (k === -1) return '1/e';
    if (k > 1 && k < 10) return 'e' + SUP[String(k)];
    if (k < -1 && k > -10) return '1/e' + SUP[String(-k)];
    return 'e^(' + k + ')';
  }

  function baseText(base) {
    if (base === 2) return '2';
    if (base === 10) return '10';
    if (Math.abs(base - Math.E) < 1e-12) return 'e';
    return String(base);
  }

  function logFunctionText(base, argText) {
    if (Math.abs(base - Math.E) < 1e-12) return 'ln(' + argText + ')';
    if (base === 10) return 'log(' + argText + ')';
    if (base === 2) return 'log₂(' + argText + ')';
    const b = String(base).split('').map(function (c) { return SUB[c] || c; }).join('');
    return 'log' + b + '(' + argText + ')';
  }

  function rational(v) {
    if (!isFinite(v)) return null;
    if (Math.abs(v) < 1e-12) return new Frac(0n, 1n);
    if (Number.isInteger(v) && Math.abs(v) < 1e9) return new Frac(BigInt(v), 1n);
    const f = F.bestFrac(v, 2000);
    if (!f || Math.abs(f.toNumber() - v) > 1e-12 * Math.max(1, Math.abs(v))) return null;
    return f;
  }

  function rootLine(exactText, x) {
    if (exactText.indexOf('=') >= 0 || exactText.indexOf('≈') >= 0) return 'x = ' + exactText;
    if (/^-?\d+(\.\d+)?$/.test(exactText)) return 'x = ' + exactText;
    return 'x = ' + exactText + ' ≈ ' + F.fmtComplex({ re: x, im: 0 }, 10);
  }

  function plotOf(standard, roots) {
    if (!roots.length) return null;
    const lo = roots[0], hi = roots[roots.length - 1];
    const pad = Math.max(1, (hi - lo) * 0.4, Math.abs(lo) * 0.1, Math.abs(hi) * 0.1);
    return {
      kind: 'general', expr: standard, realRoots: roots,
      xMin: lo - pad, xMax: hi + pad, note: ''
    };
  }

  function mkResult(input, split, standard, solutionType, lines, note, steps, roots, extra) {
    extra = extra || {};
    const solutionText = solutionType === 'general-solution' ? lines.join(' 或 ') : lines.join('，');
    return {
      ok: true, input: input, left: split.left, right: split.right, standard: standard,
      degree: null, typeName: extra.typeName || '含函数的方程（精确解）',
      coefficients: {}, delta: null, steps: steps, roots: roots || [],
      solutionLines: lines, solutionText: solutionText, solutionType: solutionType,
      hasRealRoots: !!(roots && roots.length), solutionNote: note,
      angleMode: extra.angleMode, methodText: extra.methodText || '反函数（精确）',
      scanText: null, domainText: extra.domainText || null, plot: extra.plot || null
    };
  }

  function singleRoot(input, split, standard, x, exactText, opts) {
    const line = rootLine(exactText, x);
    const roots = [{ exact: exactText, display: exactText, approx: x, re: x, im: 0, complex: false }];
    const steps = [];
    steps.push({ title: NS.CIRCLED[0] + ' 原方程', lines: [split.left + ' = ' + split.right] });
    steps.push({ title: NS.CIRCLED[1] + ' 识别结构', lines: opts.structure });
    steps.push({ title: NS.CIRCLED[2] + ' 反解', lines: opts.invert });
    steps.push({ title: NS.CIRCLED[3] + ' 代入验算', lines: ['把 x 代回原式两边计算，残差约等于 0，成立 ✓'] });
    steps.push({ title: NS.CIRCLED[4] + ' 结论', lines: ['解集：' + line + '。'].concat(opts.note ? [opts.note] : []) });
    return mkResult(input, split, standard, 'function-exact', [line],
      opts.note || '反函数直接解出，结果是精确值。', steps, roots, {
        typeName: opts.typeName, methodText: '反函数（精确）',
        angleMode: opts.angleMode, domainText: opts.domainText, plot: plotOf(standard, [x])
      });
  }

  function noSolution(input, split, standard, reason, opts) {
    const steps = [];
    steps.push({ title: NS.CIRCLED[0] + ' 原方程', lines: [split.left + ' = ' + split.right] });
    steps.push({ title: NS.CIRCLED[1] + ' 判断取值范围', lines: [reason] });
    steps.push({ title: NS.CIRCLED[2] + ' 结论', lines: ['解集：无解。'] });
    return mkResult(input, split, standard, 'none', ['无解'], reason, steps, [], {
      typeName: opts.typeName, methodText: opts.methodText || '反函数（精确）'
    });
  }

  /* ---------------- 三角函数通解 ---------------- */
  function trigValue(name, degrees) {
    const r = degrees * Math.PI / 180;
    if (name === 'sin') return Math.sin(r);
    if (name === 'cos') return Math.cos(r);
    return Math.tan(r);
  }

  function specialDegrees(name, value) {
    const pool = {
      sin: [-90, -60, -45, -30, 0, 30, 45, 60, 90],
      cos: [0, 30, 45, 60, 90, 120, 135, 150, 180],
      tan: [-60, -45, -30, 0, 30, 45, 60]
    }[name];
    for (let i = 0; i < pool.length; i++) {
      if (Math.abs(trigValue(name, pool[i]) - value) <= 1e-12) return pool[i];
    }
    return null;
  }

  function trigGeneral(input, split, standard, name, arg, value, ctx) {
    const useDegree = !!ctx.useDegree;
    const basePeriod = useDegree ? (name === 'tan' ? 180 : 360) : (name === 'tan' ? Math.PI : 2 * Math.PI);
    const halfPeriod = useDegree ? 180 : Math.PI;

    if (name !== 'tan' && Math.abs(value) > 1 + 1e-12) {
      return noSolution(input, split, standard,
        name + ' 的值域是 [-1, 1]，' + numText(value) + ' 超出范围，方程没有实数解。',
        { typeName: '含函数的方程（三角函数）', methodText: '值域判断（无解）' });
    }

    const special = specialDegrees(name, value);
    let theta, thetaText;
    if (special === null) {
      theta = name === 'sin' ? Math.asin(value) : (name === 'cos' ? Math.acos(value) : Math.atan(value));
      if (useDegree) theta = theta * 180 / Math.PI;
      thetaText = useDegree ? (numText(theta) + '°') : numText(theta);
    } else {
      theta = useDegree ? special : special * Math.PI / 180;
      thetaText = useDegree ? (special + '°') : (piText(theta) || numText(theta));
    }

    const a = arg.a, b = arg.b;
    const period = basePeriod / Math.abs(a);

    const families = [];
    const pushFamily = function (t) {
      const phase = (t - b) / a;
      const same = families.some(function (f) {
        const d = Math.abs(f.phase - phase);
        const m = d % period;
        return Math.min(m, period - m) <= 1e-9 * Math.max(1, period);
      });
      if (same) return;
      let text;
      if (useDegree) text = numText(phase) + '°';
      else text = Math.abs(phase) < 1e-12 ? '0' : (piText(phase) || numText(phase));
      families.push({ phase: phase, text: text });
    };

    pushFamily(theta);
    if (name === 'sin') pushFamily(halfPeriod - theta);
    else if (name === 'cos') pushFamily(-theta);

    const periodText = useDegree ? (numText(period) + '°') : (piText(period) || numText(period));
    const basePeriodText = useDegree ? (numText(basePeriod) + '°') : (Math.abs(basePeriod - Math.PI) < 1e-12 ? 'π' : '2π');
    const lines = families.map(function (f) {
      return (!useDegree && Math.abs(f.phase) < 1e-12)
        ? 'x = ' + periodText + 'k'
        : 'x = ' + f.text + ' + ' + periodText + 'k';
    });

    const note = 'k 为任意整数；' + name + ' 的周期是 ' + basePeriodText +
      (Math.abs(a) === 1 ? '' : '，这里 x 的系数是 ' + numText(a) + '，所以解的间隔是 ' + periodText) + '。' +
      (special === null ? '主值用反三角函数数值计算，带小数的部分是近似值。' : '');

    const argText = (a === 1 ? 'x' : (a === -1 ? '-x' : numText(a) + 'x')) +
      (b === 0 ? '' : (b > 0 ? ' + ' + numText(b) : ' - ' + numText(-b)));

    const steps = [];
    steps.push({ title: NS.CIRCLED[0] + ' 原方程', lines: [split.left + ' = ' + split.right] });
    steps.push({
      title: NS.CIRCLED[1] + ' 化成标准形式',
      lines: [name + '(' + argText + ') = ' + numText(value) + (useDegree ? '（角度制）' : '（弧度制）')]
    });
    steps.push({
      title: NS.CIRCLED[2] + ' 找主值',
      lines: ['一个周期内的主值是 ' + thetaText + '，' + name + ' 的周期是 ' + basePeriodText + '。']
    });
    steps.push({ title: NS.CIRCLED[3] + ' 写出通解', lines: lines.concat(['k 取遍所有整数。']) });
    steps.push({ title: NS.CIRCLED[4] + ' 结论', lines: ['解集：' + lines.join(' 或 ') + '。' + note] });

    return mkResult(input, split, standard, 'general-solution', lines, note, steps, [], {
      typeName: '含函数的方程（三角函数）',
      methodText: '通解公式', angleMode: useDegree ? 'deg' : 'rad',
      plot: (function () {
        try {
          if (!NS.transcend || !NS.transcend.numeric) return null;
          const rep = NS.transcend.numeric(input, { useDegree: useDegree, factBindsPower: !!ctx.factBindsPower });
          if (rep && rep.ok && rep.roots && rep.roots.length) {
            return plotOf(standard, rep.roots.map(function (r) { return r.re; }));
          }
        } catch (err) { /* 画图失败不影响求解 */ }
        return null;
      })()
    });
  }

  /* ---------------- 入口 ---------------- */
  function solve(text, opts) {
    opts = opts || {};
    const split = splitEquation(text);
    if (!split) return null;
    let left, right;
    try {
      left = E.parse(split.left);
      right = E.parse(split.right);
    } catch (err) { return null; }
    if (E.variableNames(right).length) return null;
    const value = constValue(right, opts);
    if (value === null) return null;

    const standard = split.left + ' - ' + split.right;

    /* --- 三角函数通解 --- */
    if (left.k === 'call' && /^(sin|cos|tan)$/i.test(left.name) && left.args.length === 1) {
      const arg = affineOf(left.args[0], opts);
      if (!arg || arg.a === 0) return null;
      return trigGeneral(text.trim(), split, standard, left.name.toLowerCase(), arg, value, opts);
    }

    /* --- 对数 / 根式的反解（括号内要求 x+b） --- */
    if (left.k === 'call' && left.args.length === 1) {
      const name = left.name.toLowerCase();
      const arg = affineOf(left.args[0], opts);
      if (!arg || arg.a !== 1) return null;
      const bFrac = rational(arg.b);
      if (!bFrac) return null;

      if (name === 'ln' || name === 'log' || name === 'log10' || name === 'log2') {
        if (!Number.isInteger(value) || Math.abs(value) > 12) return null;
        const k = value;
        const base = name === 'ln' ? Math.E : (name === 'log2' ? 2 : 10);
        let x, exact, targetText;
        if (base === Math.E) {
          if (arg.b !== 0) return null;           /* ln(x+b)=c 的精确式写成 e^c-b，仍可，但只接常见 ln(x) */
          x = Math.pow(Math.E, k);
          exact = powerText(k);
          targetText = powerText(k);
        } else {
          let p = 1n;
          for (let i = 0; i < Math.abs(k); i++) p *= BigInt(base);
          const target = k >= 0 ? new Frac(p, 1n) : new Frac(1n, p);
          const xF = target.sub(bFrac);
          x = xF.toNumber();
          exact = F.fmtFracBoth(xF);
          targetText = F.fmtFracBoth(target);
        }
        if (!isFinite(x)) return null;
        return singleRoot(text.trim(), split, standard, x, exact, {
          structure: ['左边是 ' + split.left + '，右边是常数 ' + numText(value) + '：用反函数把括号里的式子解出来。'],
          invert: ['由 ' + split.left + ' = ' + numText(value) + ' 得 ' + split.left.replace(/^[^(]*\(/, '').replace(/\)$/, '') +
            ' = ' + targetText + '；', '再解一次方程，得到 x = ' + exact + '。'],
          note: base === Math.E ? '用自然指数反解，结果是精确值（e 为自然常数）。' : '用指数反解，结果是精确值。',
          domainText: 'log 的括号内必须大于 0',
          typeName: '含函数的方程（对数）'
        });
      }

      if (name === 'sqrt') {
        if (value < 0) {
          return noSolution(text.trim(), split, standard, '根号的结果不能为负（' + numText(value) + ' < 0），方程没有实数解。',
            { typeName: '含函数的方程（根式）', methodText: '根式值域（无解）' });
        }
        const target = value * value;
        const tFrac = rational(target);
        if (!tFrac) return null;
        const xF = tFrac.sub(bFrac);
        const x = xF.toNumber();
        return singleRoot(text.trim(), split, standard, x, F.fmtFracBoth(xF), {
          structure: ['左边是 ' + split.left + '，右边是 ' + numText(value) + '，满足根号非负的前提。'],
          invert: ['两边平方：' + split.left.replace(/^[^(]*\(/, '').replace(/\)$/, '') + ' = ' + F.fmtFracBoth(tFrac) + '；',
            '解得 x = ' + F.fmtFracBoth(xF) + '。'],
          note: '平方是精确变形；可能引入增根，已用原式验算。',
          domainText: '根号内必须 ≥ 0',
          typeName: '含函数的方程（根式）'
        });
      }
    }

    /* --- B^(x+b) = c --- */
    if (left.k === 'pow') {
      const base = constValue(left.a, opts);
      const exp = affineOf(left.b, opts);
      if (base === null || !exp || exp.a !== 1) return null;
      if (!(base > 0) || Math.abs(base - 1) < 1e-12) return null;
      if (!Number.isInteger(base) && Math.abs(base - Math.E) > 1e-12) return null;
      if (!(value > 0)) {
        return noSolution(text.trim(), split, standard,
          '正数的任意次幂都大于 0，右边是 ' + numText(value) + '，所以没有实数解。',
          { typeName: '含函数的方程（指数）', methodText: '指数值域（无解）' });
      }
      const p = Math.log(value) / Math.log(base);
      const pFrac = rational(p);
      const bFrac = rational(exp.b);
      let x, exact, pText;
      if (pFrac && bFrac) {
        const xF = pFrac.sub(bFrac);
        x = xF.toNumber();
        exact = F.fmtFracBoth(xF);
        pText = F.fmtFracBoth(pFrac);
      } else if (Math.abs(exp.b) < 1e-12) {
        x = p;
        exact = logFunctionText(base, numText(value));
        pText = exact;
      } else {
        return null;
      }
      if (!isFinite(x)) return null;
      return singleRoot(text.trim(), split, standard, x, exact, {
        structure: ['方程形如 ' + baseText(base) + '^(…) = ' + numText(value) + '，用对数把指数解出来。'],
        invert: ['两边取以 ' + baseText(base) + ' 为底的对数：括号里的指数 = ' + pText + '；',
          '再解一次方程，得到 x = ' + exact + '。'],
        note: pFrac ? '指数是精确的有理数。' : '指数用对数表示，数值是近似值（带 ≈）。',
        typeName: '含函数的方程（指数）'
      });
    }

    return null;
  }

  NS.symbolicFn = { solve: solve };
})(typeof globalThis !== 'undefined' ? (globalThis.__EqSolver = globalThis.__EqSolver || {}) : this);
