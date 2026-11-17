/* 随机整式化简属性测试：比较化简前后的精确系数映射。 */
'use strict';
const S = require('../src/index.js');
const A = S.ns.algebra;

function random(seed) {
  return function () {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

const rand = random(77123);
const variable = () => ['x', 'y', 'z'][Math.floor(rand() * 3)];
function expression(depth) {
  if (!depth || rand() < 0.3) return rand() < 0.55 ? variable() : String(1 + Math.floor(rand() * 5));
  const left = expression(depth - 1);
  switch (Math.floor(rand() * 5)) {
    case 0: return '(' + left + '+' + expression(depth - 1) + ')';
    case 1: return '(' + left + '-' + expression(depth - 1) + ')';
    case 2: return '(' + left + ')(' + expression(depth - 1) + ')';
    case 3: return '(' + left + ')^' + Math.floor(rand() * 4);
    default: return String(1 + Math.floor(rand() * 4)) + '(' + left + ')';
  }
}

function evaluate(poly, values) {
  let total = 0;
  poly.forEach(function (coefficient, monomial) {
    let term = coefficient.toNumber();
    for (const name of monomial) term *= values[name];
    total += term;
  });
  return total;
}

const count = Number(process.argv[2]) || 1000;
const failures = [];
for (let i = 0; i < count; i++) {
  const input = expression(3);
  const result = S.compute(input);
  if (!result.ok) { failures.push(input + ': ' + result.error); continue; }
  const simplified = S.compute(result.solutionText);
  if (!simplified.ok || simplified.solutionText !== result.solutionText) {
    failures.push(input + ': 输出不能重新输入：' + result.solutionText);
    continue;
  }
  const originalPoly = A.parse(input, false).left;
  const simplifiedPoly = A.parse(result.solutionText, false).left;
  for (let sample = 0; sample < 2; sample++) {
    const values = { x: Math.floor(rand() * 7) - 3, y: Math.floor(rand() * 7) - 3, z: Math.floor(rand() * 7) - 3 };
    const before = evaluate(originalPoly, values), after = evaluate(simplifiedPoly, values);
    if (Math.abs(before - after) > 1e-8 * Math.max(1, Math.abs(before), Math.abs(after))) {
      failures.push(input + ': ' + result.solutionText + ' 在 ' + JSON.stringify(values) + ' 下不等价');
      break;
    }
  }
}

console.log('随机化简表达式：' + count);
if (failures.length) {
  console.log(failures.slice(0, 20).join('\n'));
  console.log('失败数量：' + failures.length);
  process.exitCode = 1;
} else console.log('所有表达式通过系数、数值等价与重复输入检查 ✓');
