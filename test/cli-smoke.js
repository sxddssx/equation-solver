/* CLI 集成冒烟测试：标准输入方程组 + 含函数方程的数值 / 通解 / 精确解 / 弧度制 */
'use strict';
const assert = require('assert');
const path = require('path');
const spawnSync = require('child_process').spawnSync;

const cli = path.join(__dirname, '..', 'cli.js');

function run(args, input) {
  const r = spawnSync(process.execPath, [cli].concat(args || []), {
    input: input || '', encoding: 'utf8', timeout: 10000
  });
  assert.strictEqual(r.error, undefined, r.error && r.error.message);
  assert.strictEqual(r.status, 0, r.stderr || r.stdout);
  return r.stdout;
}

/* 1. 标准输入里的多行二元一次方程组 */
let out = run([], 'x+y=3\nx-y=1\n');
assert.match(out, /x = 2/);
assert.match(out, /y = 1/);

/* 2. 三角方程：通解 */
out = run(['-s', 'sin(x)=0.5']);
assert.strictEqual(out.trim(), 'x = 30° + 360°k 或 x = 150° + 360°k');

/* 3. 简单函数方程：反函数精确解 */
out = run(['-s', 'log(x)=2']);
assert.strictEqual(out.trim(), 'x = 100');
out = run(['-s', '2^x=8']);
assert.strictEqual(out.trim(), 'x = 3');

/* 4. 弧度制下的通解 */
out = run(['--rad', '-s', 'sin(x)=0.5']);
assert.strictEqual(out.trim(), 'x = π/6 + 2πk 或 x = 5π/6 + 2πk');

/* 5. 没有反函数通式的方程仍走数值求解 */
out = run(['-s', 'cos(x)=x']);
assert.match(out.trim(), /^x ≈ 0\.9998477415$/);

console.log('CLI 冒烟测试通过 ✓（方程组 / 三角通解 / 精确解 / 弧度制 / 数值解）');
