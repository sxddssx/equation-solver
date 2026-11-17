/* CLI 集成冒烟测试：覆盖标准输入中的多行二元一次方程组。 */
'use strict';
const assert = require('assert');
const path = require('path');
const spawnSync = require('child_process').spawnSync;

const cli = path.join(__dirname, '..', 'cli.js');
const result = spawnSync(process.execPath, [cli], {
  input: 'x+y=3\nx-y=1\n', encoding: 'utf8', timeout: 10000
});

assert.strictEqual(result.error, undefined, result.error && result.error.message);
assert.strictEqual(result.status, 0, result.stderr || result.stdout);
assert.match(result.stdout, /x = 2/);
assert.match(result.stdout, /y = 1/);
console.log('CLI 多行方程组冒烟测试通过 ✓');
