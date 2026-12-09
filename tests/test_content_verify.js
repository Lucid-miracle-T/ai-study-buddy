/* Runs the static content verifier and checks its summary. */
'use strict';

const assert = require('assert');
const path = require('path');
const { spawnSync } = require('child_process');

const script = path.join(__dirname, '..', 'scripts', 'verify-content.mjs');
const result = spawnSync(process.execPath, [script], { encoding: 'utf8' });
const output = (result.stdout || '') + (result.stderr || '');

assert.equal(result.status, 0, output);
assert.match(output, /Nodes：22/);
assert.match(output, /Items：10/);
assert.match(output, /Diagnostics：11/);
assert.match(output, /外部前置诊断/);
assert.match(output, /全部通过/);
console.log('content verify passed');
