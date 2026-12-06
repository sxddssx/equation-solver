// SPDX-License-Identifier: MIT
/* 打包脚本：把模板 + 各模块拼成一个可离线运行的单文件 HTML
 * 用法：node build.js
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const root = __dirname;
const FILES = [
  'src/00-frac.js', 'src/05-complex.js', 'src/10-poly.js', 'src/15-expr.js',
  'src/20-parser.js', 'src/25-rational.js', 'src/27-algebra.js', 'src/30-quadratic.js', 'src/40-solve-core.js',
  'src/45-polyroots.js', 'src/46-symbolic.js', 'src/47-transcend.js', 'src/50-plot-model.js', 'src/90-entry.js',
  'src/ui/app-plot.js', 'src/ui/app-core.js', 'src/ui/app-boot.js'
];

const banner = '<!--\n  数学计算器（方程 · 算式 · 绘图）—— 单文件离线版\n' +
  '  由 build.js 自动生成，请勿直接修改本文件；改源码后重新运行 node build.js\n' +
  '\n  MIT License\n\n  Copyright (c) 2026 SXDDSSX\n\n' +
  '  Permission is hereby granted, free of charge, to any person obtaining a copy\n' +
  '  of this software and associated documentation files (the "Software"), to deal\n' +
  '  in the Software without restriction, including without limitation the rights\n' +
  '  to use, copy, modify, merge, publish, distribute, sublicense, and/or sell\n' +
  '  copies of the Software, and to permit persons to whom the Software is\n' +
  '  furnished to do so, subject to the following conditions:\n\n' +
  '  The above copyright notice and this permission notice shall be included in all\n' +
  '  copies or substantial portions of the Software.\n\n' +
  '  THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR\n' +
  '  IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,\n' +
  '  FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE\n' +
  '  AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER\n' +
  '  LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,\n' +
  '  OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE\n' +
  '  SOFTWARE.\n' +
  '-->';

function read(rel) { return fs.readFileSync(path.join(root, rel), 'utf8'); }

const tpl = read('src/ui/template.html');
const chunks = FILES.map(f => '/* ===================== ' + f + ' ===================== */\n' + read(f));
const bundleJs = chunks.join('\n');

// 先做语法检查，避免打包出一个坏文件
new vm.Script(bundleJs, { filename: 'bundle.js' });

const inline = '<script>\n' + bundleJs + '\n</scr' + 'ipt>';
const built = tpl.replace(
  /<!-- DEV-SCRIPTS-START -->[\s\S]*?<!-- DEV-SCRIPTS-END -->/,
  '<!-- 全部脚本已内联，双击即可离线运行 -->\n' + inline
);

if (/<script src=/.test(built)) throw new Error('打包失败：仍有外部脚本引用');
if (!/数学计算器/.test(built)) throw new Error('打包失败：模板内容异常');

const out = path.join(root, 'index.html');
fs.writeFileSync(out, built.replace('<!DOCTYPE html>', '<!DOCTYPE html>\n' + banner), 'utf8');

const kb = (Buffer.byteLength(built, 'utf8') / 1024).toFixed(1);
console.log('已生成单文件：' + out);
console.log('大小：' + kb + ' KB，内联模块：' + FILES.length + ' 个');
