// SPDX-License-Identifier: MIT
/* 模块 8/11：含函数的方程（数值求解）
 *
 * 只处理「一个未知数 x」的常见方程：sin/cos/tan、asin/acos/atan、exp、ln/log/log10/log2、
 * sqrt、abs，以及 x 出现在指数里的情况（如 2^x = 8）。
 * 做法：把方程化成 f(x) = 0，在按函数特性选定的区间采样，发现变号区间就二分细化，
 *       切点根（曲线只擦过 x 轴、不变号）再用局部极小值细化，
 *       最后用残差过滤掉渐近线两侧的「假变号」。
 * 结果一律是近似值（带 ≈），不会冒充精确解。
 */
(function (NS) {
  'use strict';
  const E = NS.expr;
  const C = NS.C;
  const F = NS.fmt;

  const ALLOWED = {
    sin: 1, cos: 1, tan: 1, asin: 1, acos: 1, atan: 1,
    exp: 1, ln: 1, log: 1, log10: 1, log2: 1, sqrt: 1, abs: 1
  };

  const FUNC_WORD = /\b([A-Za-z][A-Za-z0-9]*)\s*\(/g;
  const VAR_EXP = /\^\s*[A-Za-z(]/;

  const MAX_ROOTS = 24;          /* 防止周期函数把结果刷爆 */
  const RESIDUAL_TOL = 1e-6;     /* 认为「确实是根」的残差上限 */
  const TANGENT_TOL = 1e-7;      /* 切点根细化后的残差上限 */
  const ENDPOINT_TOL = 1e-12;    /* 端点值要足够接近 0，并且邻近点确实在离开 0 */

  function functionWords(text) {
    const out = [];
    String(text).replace(FUNC_WORD, function (all, name) {
      out.push(String(name).toLowerCase());
      return all;
    });
    return out;
  }

  function splitEquation(text) {
    return NS.parser.splitEquationText(text);
  }

  function makeEvaluator(ast, opts) {
    const useDegree = !!opts.useDegree;
    return function (x) {
      try {
        const z = E.evaluateAst(ast, { vars: { x: x }, useDegree: useDegree, ans: null });
        if (!C.isFiniteC(z) || !C.isReal(z, 1e-9)) return null;
        const v = Number(z.re);
        return isFinite(v) ? v : null;
      } catch (err) {
        return null;
      }
    };
  }

  function linspace(a, b, n, out) {
    for (let i = 0; i <= n; i++) out.push(a + (b - a) * i / n);
  }

  function samplePoints(kind, useDegree, rhsValue) {
    const pts = [];
    if (kind.trig) {
      /* 角度制一个完整周期是 360°，弧度制是 2π；取两个周期，常见根都在里面 */
      const half = useDegree ? 360 : 2 * Math.PI;
      linspace(-half, half, 3600, pts);
    } else {
      /* 右边常数越大，线性/低次方程的根可能越远；按右端尺度扩展窗口 */
      const radius = (typeof rhsValue === 'number' && isFinite(rhsValue))
        ? Math.max(50, Math.min(1e9, 2 * Math.abs(rhsValue)))
        : 50;
      linspace(-radius, radius, 3000, pts);
    }
    if (kind.log) {
      /* 对数方程的解可能很大（log10(x)=13 → 1e13），在正数范围按对数加密 */
      const n = 2400;
      for (let i = 0; i <= n; i++) pts.push(Math.pow(10, -6 + 18 * i / n));
    }
    if (kind.sqrt) {
      /* sqrt(x)=c 的根是 c²；精确解失败时也至少扫到 c² 附近 */
      const maxX = (typeof rhsValue === 'number' && isFinite(rhsValue))
        ? Math.max(1000, Math.min(1e12, rhsValue * rhsValue * 1.1))
        : 1000;
      linspace(0, maxX, 1200, pts);
    }
    pts.sort(function (a, b) { return a - b; });
    const out = [];
    for (let i = 0; i < pts.length; i++) {
      if (!out.length || Math.abs(pts[i] - out[out.length - 1]) > 1e-12 * Math.max(1, Math.abs(pts[i]))) out.push(pts[i]);
    }
    return out;
  }

  function bisect(f, a, b, fa) {
    let lo = a, hi = b, flo = fa;
    for (let i = 0; i < 100; i++) {
      const mid = (lo + hi) / 2;
      if (!isFinite(mid) || mid === lo || mid === hi) break;
      const fm = f(mid);
      if (fm === null) return null;
      if (fm === 0) return mid;
      if ((flo < 0) === (fm < 0)) { lo = mid; flo = fm; } else { hi = mid; }
      if (hi - lo <= 1e-14 * Math.max(1, Math.abs(mid))) break;
    }
    const x = (lo + hi) / 2;
    const fx = f(x);
    if (fx === null || Math.abs(fx) > RESIDUAL_TOL) return null;
    return x;
  }

  /** 切点根用黄金分割最小化 |f|，只接受残差足够小的结果 */
  function refineTouch(f, a, b) {
    const gr = (Math.sqrt(5) - 1) / 2;
    let lo = a, hi = b;
    let c = hi - gr * (hi - lo), d = lo + gr * (hi - lo);
    const h = function (x) { const v = f(x); return v === null ? Infinity : Math.abs(v); };
    let hc = h(c), hd = h(d);
    for (let i = 0; i < 90; i++) {
      if (hc < hd) { hi = d; d = c; hd = hc; c = hi - gr * (hi - lo); hc = h(c); }
      else { lo = c; c = d; hc = hd; d = lo + gr * (hi - lo); hd = h(d); }
    }
    const x = (lo + hi) / 2;
    const v = f(x);
    if (v === null || Math.abs(v) > TANGENT_TOL) return null;
    return x;
  }

  function dedupe(list) {
    list.sort(function (a, b) { return a - b; });
    const out = [];
    for (let i = 0; i < list.length; i++) {
      if (!out.length || Math.abs(list[i] - out[out.length - 1]) > 1e-7 * Math.max(1, Math.abs(list[i]))) out.push(list[i]);
    }
    return out;
  }

  function findRoots(f, pts, vals) {
    const roots = [];
    const zeroAtSample = [];
    let prevX = null, prevF = null;
    for (let i = 0; i < pts.length; i++) {
      const x = pts[i], v = vals[i];
      if (v === null) { prevX = null; prevF = null; continue; }
      if (v === 0) zeroAtSample.push(x);
      if (prevF !== null && ((prevF < 0 && v > 0) || (prevF > 0 && v < 0))) {
        const r = bisect(f, prevX, x, prevF);
        if (r !== null) roots.push(r);
      }
      prevX = x; prevF = v;
    }

    /* 端点刚好落在根上（例如 sin(x)=0 在窗口边界处），且邻近点必须确实在离开 0 */
    const endpointRoot = function (idx, nearIdx) {
      const v = vals[idx], nv = vals[nearIdx];
      if (v === null || nv === null || Math.abs(v) > ENDPOINT_TOL) return false;
      return Math.abs(nv - v) > 1e-9 * Math.max(1, Math.abs(v), Math.abs(nv));
    };
    if (vals.length && endpointRoot(0, 1)) roots.push(pts[0]);
    const last = vals.length - 1;
    if (vals.length && endpointRoot(last, last - 1)) roots.push(pts[last]);

    zeroAtSample.forEach(function (x) { roots.push(x); });

    /* 切点根：采样点附近 |f| 的局部极小值，细化后残差够小才算 */
    for (let i = 1; i < pts.length - 1; i++) {
      const a = pts[i - 1], b = pts[i + 1];
      if (b - a > 0.1 * Math.max(1, Math.abs(pts[i]))) continue;   /* 跨网格段的大间隔不算 */
      const fa = vals[i - 1], fb = vals[i], fc = vals[i + 1];
      if (fa === null || fb === null || fc === null) continue;
      if (Math.abs(fb) > 0.02 || Math.abs(fb) > Math.abs(fa) || Math.abs(fb) > Math.abs(fc)) continue;
      /* 常数型的微小残差（如 sin(x)=sin(x)+1e-8）三个点几乎一样平，不能当切点 */
      const variation = Math.max(Math.abs(fa - fb), Math.abs(fc - fb));
      if (variation <= 1e-8 * Math.max(1, Math.abs(fb))) continue;
      const r = refineTouch(f, a, b);
      if (r !== null) roots.push(r);
    }

    /* 一段区间上恒等于 0（如 abs(x)=x 在 x ≥ 0 上）：这不是孤立根，单独报告 */
    const validCount = vals.filter(function (v) { return v !== null; }).length;
    if (zeroAtSample.length >= 5 && zeroAtSample.length > 0.02 * validCount) {
      return {
        roots: [],
        truncated: false,
        region: [zeroAtSample[0], zeroAtSample[zeroAtSample.length - 1]]
      };
    }

    let list = dedupe(roots);
    const truncated = list.length > MAX_ROOTS;
    if (truncated) list = list.slice(0, MAX_ROOTS);
    return { roots: list, truncated: truncated, region: null };
  }

  const SUB = ['₀', '₁', '₂', '₃', '₄', '₅', '₆', '₇', '₈', '₉'];
  function subDigits(n) {
    return String(n).split('').map(function (c) { return SUB[+c]; }).join('');
  }

  function scanDescription(kind, useDegree, rhsValue) {
    if (kind.trig) return useDegree ? '[-360°, 360°]' : '[-2π, 2π]';
    if (kind.log) return 'x > 0（在 (0, 10¹²] 上按对数加密采样）';
    if (kind.sqrt) {
      const maxX = (typeof rhsValue === 'number' && isFinite(rhsValue))
        ? Math.max(1000, Math.min(1e12, rhsValue * rhsValue * 1.1))
        : 1000;
      return 'x ≥ 0（扫描 [0, ' + F.numToStr(maxX, 4) + ']）';
    }
    const radius = (typeof rhsValue === 'number' && isFinite(rhsValue))
      ? Math.max(50, Math.min(1e9, 2 * Math.abs(rhsValue)))
      : 50;
    return '[' + F.numToStr(-radius, 4) + ', ' + F.numToStr(radius, 4) + ']';
  }

  function domainDescription(kind) {
    const parts = [];
    if (kind.log) parts.push('对数要求 x > 0');
    if (kind.sqrt) parts.push('根号要求 x ≥ 0');
    return parts.join('；');
  }

  /** 右边不含 x 时求它的实数值，用于决定扫描窗口大小 */
  function constantOf(text, opts) {
    try {
      const ast = E.parse(text, { factBindsPower: !!opts.factBindsPower });
      if (E.variableNames(ast).length) return null;
      const z = E.evaluateAst(ast, { vars: {}, useDegree: !!opts.useDegree, ans: null });
      if (!C.isFiniteC(z) || !C.isReal(z, 1e-12)) return null;
      const v = Number(z.re);
      return isFinite(v) ? v : null;
    } catch (err) { return null; }
  }

  /**
   * 尝试按「含函数方程」求解。
   * @returns {object|null} null 表示不归本模块管（调用方继续用原来的错误提示）
   */
  function solve(text, opts) {
    opts = opts || {};
    const split = splitEquation(text);
    if (!split) return null;

    const words = functionWords(split.norm);
    for (let i = 0; i < words.length; i++) {
      if (!ALLOWED[words[i]]) return null;          /* 只接常用函数 */
    }
    const hasFn = words.length > 0;
    /* 纯整式交给原求解器；但 pi/e 这类常数和 x 在指数上的情况需要数值兜底 */
    const hasConstant = /(^|[^A-Za-z_])(pi|tau|phi|e|ans|i)(?![A-Za-z0-9_])/i.test(split.norm);
    if (!hasFn && !VAR_EXP.test(split.norm) && !hasConstant) return null;

    const residual = '(' + split.left + ') - (' + split.right + ')';
    let ast;
    try { ast = E.parse(residual, { factBindsPower: !!opts.factBindsPower }); }
    catch (err) { return null; }

    const names = E.variableNames(ast);
    if (names.length !== 1 || names[0] !== 'x') return null;   /* 只解一个未知数 x */

    const kind = {
      trig: /\b(?:sin|cos|tan|asin|acos|atan)\s*\(/i.test(split.norm),
      log: /\b(?:ln|log|log10|log2)\s*\(/i.test(split.norm),
      sqrt: /\bsqrt\s*\(/i.test(split.norm)
    };

    const rhsValue = constantOf(split.right, opts);
    const f = makeEvaluator(ast, opts);
    const pts = samplePoints(kind, !!opts.useDegree, rhsValue);
    const vals = pts.map(f);

    const valid = vals.filter(function (v) { return v !== null; });
    const scanText = scanDescription(kind, !!opts.useDegree, rhsValue);
    const domainText = domainDescription(kind);
    const useDegree = !!opts.useDegree;
    const standard = NS.parser.standardOf(split.left, split.right);
    let roots = [], truncated = false, identity = false, allUndefined = false, region = null;

    if (!valid.length) allUndefined = true;
    else {
      const maxAbs = valid.reduce(function (m, v) { return Math.max(m, Math.abs(v)); }, 0);
      const identityTol = 1e-14 * Math.max(1, maxAbs);
      if (valid.every(function (v) { return Math.abs(v) <= identityTol; })) identity = true;
    }
    if (!allUndefined && !identity) {
      const found = findRoots(f, pts, vals);
      roots = found.roots;
      truncated = found.truncated;
      region = found.region;
    }

    const rootObjs = roots.map(function (r) {
      const txt = F.fmtComplex({ re: r, im: 0 }, 10);
      return { exact: txt, display: txt, approx: r, re: r, im: 0, complex: false };
    });

    let solutionLines, solutionText, solutionNote, solutionType;
    if (identity) {
      solutionLines = ['任意实数', '（两边在扫描范围内始终相等）'];
      solutionText = '任意实数（无穷多解）';
      solutionNote = '扫描范围内 f(x) 恒等于 0，方程是恒等式。';
      solutionType = 'identity';
    } else if (allUndefined) {
      solutionLines = ['无实根', '（扫描范围内函数没有实值定义）'];
      solutionText = '无解';
      solutionNote = '在扫描范围内每个采样点都无定义，因此没有实根。';
      solutionType = 'numeric-none';
    } else if (region) {
      const a = F.fmtComplex({ re: region[0], im: 0 }, 10);
      const b = F.fmtComplex({ re: region[1], im: 0 }, 10);
      solutionLines = ['x ∈ [' + a + ', ' + b + ']', '（这一段上 f(x) 恒为 0，无穷多解）'];
      solutionText = 'x ∈ [' + a + ', ' + b + ']（无穷多解，扫描区间内）';
      solutionNote = 'f(x) 在这一整段区间上恒等于 0，所以这一段里的每个值都是解；区间之外是否还有解没有检查。';
      solutionType = 'numeric-interval';
    } else if (!rootObjs.length) {
      solutionLines = ['在扫描范围内没有找到实根'];
      solutionText = '无解（扫描范围内）';
      solutionNote = '数值扫描没有发现实根；区间之外仍可能有根' +
        (kind.trig ? '（三角函数是周期函数）' : '') + '。';
      solutionType = 'numeric-none';
    } else {
      solutionLines = rootObjs.map(function (root, i) {
        return rootObjs.length === 1 ? 'x ≈ ' + root.exact : 'x' + subDigits(i + 1) + ' ≈ ' + root.exact;
      });
      solutionText = solutionLines.join('，');
      solutionType = 'numeric';
      if (kind.trig) {
        solutionNote = '三角函数是周期函数，扫描范围之外还有无穷多解；这里只列出区间内的根' +
          (useDegree ? '（角度制）' : '（弧度制）') + '。';
      } else {
        solutionNote = '这是数值解（带 ≈）：先采样找变号区间，再用二分法细化；区间之外可能还有根。';
      }
      if (truncated) solutionNote = '根较多，只显示前 ' + MAX_ROOTS + ' 个。' + solutionNote;
    }

    const steps = [];
    steps.push({
      title: NS.CIRCLED[0] + ' 原方程',
      lines: [split.left + ' = ' + split.right]
    });
    steps.push({
      title: NS.CIRCLED[1] + ' 化为 f(x) = 0',
      lines: [
        '两边相减，把方程改写成找零点的问题：',
        'f(x) = ' + standard
      ]
    });
    steps.push({
      title: NS.CIRCLED[2] + ' 扫描范围',
      lines: [
        '扫描区间：' + scanText + '。',
        domainText ? '定义域限制：' + domainText + '，区间内的无定义点直接跳过。' :
          '函数在区间内都是实值，可以逐点采样。',
        '含三角函数时方程通常有周期性，这里只统计当前区间里的根。'
      ]
    });

    const rootLines = identity
      ? ['每个采样点的 f(x) 都等于 0，说明方程是恒等式。']
      : allUndefined
        ? ['扫描范围内每个采样点都无定义，找不到实根。']
        : region
          ? ['采样发现 f(x) 在一整段区间上恒等于 0，这一段里的值都是解，不再当作孤立根处理。']
          : rootObjs.length
          ? ['变号区间用二分法细化到双精度；切点根（曲线只擦过 x 轴）用局部极小值细化。',
            '找到 ' + rootObjs.length + ' 个根：' + solutionText + '。']
          : ['采样后既没有变号区间，也没有残差足够小的切点，判断该区间内没有实根。',
            '（渐近线两侧的「假变号」会因残差过大被剔除。）'];
    steps.push({ title: NS.CIRCLED[3] + ' 数值求根', lines: rootLines });

    if (rootObjs.length) {
      const verifyLines = ['把根代回 f(x)，检查残差是否接近 0：'];
      rootObjs.forEach(function (root) {
        const v = f(root.re);
        const vText = v === null ? '无定义' : (Math.abs(v) < 1e-12 ? '0' : F.numToStr(Math.abs(v), 2));
        verifyLines.push('x ≈ ' + root.exact + ' 时 |f(x)| = ' + vText + '，约等于 0，成立 ✓');
      });
      steps.push({ title: NS.CIRCLED[4] + ' 代入验算', lines: verifyLines });
    }

    steps.push({
      title: NS.CIRCLED[rootObjs.length ? 5 : 4] + ' 结论',
      lines: ['解集：' + solutionText + '。' + solutionNote]
    });

    const result = {
      ok: true,
      input: String(text).trim(),
      left: split.left,
      right: split.right,
      standard: standard,
      degree: null,
      typeName: '含函数的方程（数值求解）',
      coefficients: {},
      delta: null,
      steps: steps,
      roots: rootObjs,
      solutionLines: solutionLines,
      solutionText: solutionText,
      solutionType: solutionType,
      hasRealRoots: rootObjs.length > 0,
      solutionNote: solutionNote,
      scanText: scanText,
      domainText: domainText,
      angleMode: useDegree ? 'deg' : 'rad',
      plot: null
    };

    if (rootObjs.length) {
      const lo = roots[0], hi = roots[roots.length - 1];
      const pad = Math.max(1, (hi - lo) * 0.25, Math.abs(lo) * 0.1, Math.abs(hi) * 0.1);
      result.plot = {
        kind: 'general',
        expr: standard,
        realRoots: roots,
        xMin: lo - pad,
        xMax: hi + pad,
        note: ''
      };
    }

    return result;
  }

  NS.transcend = { solve: solve, numeric: solve };
})(typeof globalThis !== 'undefined' ? (globalThis.__EqSolver = globalThis.__EqSolver || {}) : this);
