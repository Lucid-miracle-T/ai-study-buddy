/* Static guard for the complete-export allowlist. A new persistent gx.* key
 * must update full-data-export.js and this test will name the missing literal. */
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const app = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const exporter = fs.readFileSync(path.join(root, 'full-data-export.js'), 'utf8');
const exactBlock = /const exactKeys = new Set\(\[([\s\S]*?)\]\);/.exec(exporter)?.[1] || '';
const prefixBlock = /const prefixes = \[([\s\S]*?)\];/.exec(exporter)?.[1] || '';
const exact = new Set([...exactBlock.matchAll(/'([^']+)'/g)].map(match => match[1]));
const prefixes = [...prefixBlock.matchAll(/'([^']+)'/g)].map(match => match[1]);
const excluded = new Set(['gx.key', 'gx.proxy']);

function allowed(raw) {
  const key = 'gx.' + raw;
  return exact.has(key) || prefixes.some(prefix => key === prefix
    || key.startsWith(prefix) && key.length > prefix.length)
    || excluded.has(key) || key.startsWith('gx.sync.');
}

const literalKeys = [
  ...app.matchAll(/LS\.(?:g|s)\(\s*['"]([^'"]+)['"]/g),
  ...app.matchAll(/localStorage\.(?:setItem|removeItem)\(\s*P\s*\+\s*['"]([^'"]+)['"]/g)
].map(match => match[1]);
const missing = [...new Set(literalKeys.filter(raw => !allowed(raw)))];
assert.deepEqual(missing, [], '新增持久化键必须加入完整导出白名单: ' + missing.join(', '));

const v2LiteralKeys = [...app.matchAll(/LS2\.(?:g|s)\(\s*['"]([^'"]+)['"]/g)].map(match => match[1]);
const v2Exact = new Set(['gxv2.profile', 'gxv2.evidence', 'gxv2.review']);
const missingV2 = [...new Set(v2LiteralKeys.filter(raw => !v2Exact.has('gxv2.' + raw)))];
assert.deepEqual(missingV2, [], '新增 gxv2.* 持久化键必须加入完整导出白名单: ' + missingV2.join(', '));
assert.ok(exporter.includes("'gxv2.profile'"), '完整导出白名单缺少 gxv2.profile');
assert.ok(exporter.includes("'gxv2.evidence'"), '完整导出白名单缺少 gxv2.evidence');
assert.ok(exporter.includes("'gxv2.review'"), '完整导出白名单缺少 gxv2.review');
const validatorSource = fs.readFileSync(path.join(root, 'backup-validator.js'), 'utf8');
assert.ok(validatorSource.includes("'gxv2.profile'"), '备份校验器缺少 gxv2.profile');
assert.ok(validatorSource.includes("'gxv2.evidence'"), '备份校验器缺少 gxv2.evidence');
assert.ok(validatorSource.includes("'gxv2.review'"), '备份校验器缺少 gxv2.review');
const exporterV2Keys = [...new Set([...exporter.matchAll(/'(gxv2\.[^']+)'/g)].map(match => match[1]))].sort();
const validatorV2Keys = [...new Set([...validatorSource.matchAll(/'(gxv2\.[^']+)'/g)].map(match => match[1]))].sort();
assert.deepEqual(exporterV2Keys, validatorV2Keys, '完整导出与校验器的 V2 精确键集合不一致');
assert.ok(!prefixBlock.includes('gxv2.'), 'gxv2 目前只允许精确键，不允许动态前缀');

for (const [name, prefix] of [
  ['msKey', 'msgs.'], ['prKey', 'prog.'], ['ctxKey', 'ctx.'], ['sessKey', 'sess.'],
  ['cselKey', 'csel.'], ['chatLogKey', 'chat.log.']
]) {
  assert.match(app, new RegExp('function\\s+' + name + '\\s*\\('), name + ' 动态键生成器缺失');
  assert.ok(prefixes.includes('gx.' + prefix), name + ' 的动态前缀未进入白名单');
}

const bookStores = [...app.matchAll(/indexedDB\.open\('([^']+)'[^)]*\)[\s\S]{0,700}?createObjectStore\('([^']+)'/g)]
  .map(match => match[1] + '.' + match[2]);
assert.deepEqual(bookStores.sort(), ['gxbook.ch', 'gxrestore.log', 'gxvid.vid'], 'IndexedDB objectStore 清单发生变化，请同步更新导出覆盖范围');
assert.ok(!exporter.includes('gxrestore') && !validatorSource.includes('gxrestore'),
  '恢复日志库 gxrestore 不得进入完整导出或备份校验器');
assert.ok(app.includes("createObjectStore('img'"), '教材图库的 img objectStore 缺失，请同步更新导出覆盖范围');
assert.ok(app.includes("createObjectStore('ch'"), '教材章节的 ch objectStore 缺失');
console.log('通过：LS.g/LS.s、直接 localStorage 写入、动态 gx.* 前缀和 IndexedDB objectStore 均已审计');
