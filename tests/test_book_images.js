/* Pure tests for the textbook image helpers: Markdown refs, stable IDs,
 * source normalization, record validation and size limits. */
const assert = require('node:assert/strict');
const B = require('../book-images.js');

const PNG = 'data:image/png;base64,iVBORw0KGgo=';

function ok(name, fn) {
  try { fn(); console.log('✓ ' + name); }
  catch (error) { console.error('✗ ' + name); throw error; }
}

ok('识别本地图片并保留 alt/title', () => {
  const refs = B.parseRefs('正文\n\n![图 3-2](images/fig%203.png "定积分")\n');
  assert.equal(refs.length, 1);
  assert.equal(refs[0].alt, '图 3-2');
  assert.equal(refs[0].normalized, 'images/fig 3.png');
  assert.equal(refs[0].kind, 'local');
});

ok('尖括号路径和单引号标题', () => {
  const refs = B.parseRefs("![图](<a b.png> '说明')");
  assert.equal(refs[0].normalized, 'a b.png');
  assert.equal(refs[0].title, '说明');
});

ok('远程、data、外链分类', () => {
  assert.equal(B.refKind('https://x.test/a.png'), 'remote');
  assert.equal(B.refKind('//x.test/a.png'), 'remote');
  assert.equal(B.refKind('data:image/png;base64,AAAA'), 'data');
  assert.equal(B.refKind('mailto:a@b.c'), 'external');
  assert.equal(B.refKind('C:\\book\\a.png'), 'local');
});

ok('跳过 fenced code 与转义引用', () => {
  assert.equal(B.parseRefs('```md\n![x](a.png)\n```\n').length, 0);
  assert.equal(B.parseRefs('\\![x](a.png)').length, 0);
});

ok('normalizeSource 去掉 ./、查询和锚点', () => {
  assert.equal(B.normalizeSource('./images/../fig.png?x=1#y'), 'images/../fig.png');
  assert.equal(B.normalizeSource('images\\fig.png'), 'images/fig.png');
  assert.equal(B.normalizeSource('/images//fig.png'), 'images/fig.png');
});

ok('图片 ID 稳定且不同来源不同 ID', () => {
  const a = B.imageId('book.md', 'images/a.png');
  const b = B.imageId('book.md', './images/a.png');
  const c = B.imageId('book.md', 'images/b.png');
  const d = B.imageId('other.md', 'images/a.png');
  assert.match(a, /^gx-img-[0-9a-z]+-[0-9a-z]+$/);
  assert.equal(a, b);
  assert.notEqual(a, c);
  assert.notEqual(a, d);
});

ok('data URL 字节数估算', () => {
  const info = B.dataUrlInfo(PNG);
  assert.equal(info.mime, 'image/png');
  assert.equal(info.bytes, 8);
  assert.equal(B.dataUrlInfo('data:text/plain;base64,AAAA'), null);
});

ok('记录校验：合法记录', () => {
  const record = B.makeRecord({
    id: 'gx-img-a-b', file: 'book.md', source: './images/a.png',
    chapterId: 'book.md#0', caption: '图一', mime: 'image/png',
    width: 1, height: 1, data: PNG, createdAt: '2026-12-12T00:00:00.000Z'
  });
  assert.deepEqual(B.validateRecord(record).record.source, 'images/a.png');
  assert.equal(B.validateRecord(record).ok, true);
});

ok('记录校验：MIME、章节、日期和大小', () => {
  const base = {
    id: 'gx-img-a-b', file: 'book.md', source: 'images/a.png',
    chapterId: 'book.md#0', caption: '图一', mime: 'image/jpeg',
    width: 1, height: 1, data: PNG, createdAt: '2026-12-12T00:00:00.000Z'
  };
  assert.equal(B.validateRecord(base).ok, false);
  assert.equal(B.validateRecord({ ...base, mime: 'image/png', chapterId: 'other.md#0' }).error,
    'chapter_id_mismatch');
  assert.equal(B.validateRecord({ ...base, mime: 'image/png', createdAt: 'bad' }).error,
    'invalid_created_at');
  const huge = 'data:image/png;base64,' + 'A'.repeat(Math.ceil(B.MAX_IMAGE_BYTES * 4 / 3) + 8);
  assert.equal(B.validateRecord({ ...base, mime: 'image/png', data: huge }).error, 'image_too_large');
});

ok('manifestLine 使用图注和章节标题', () => {
  const line = B.manifestLine({ id: 'gx-img-a-b', caption: '图一', source: 'a.png' }, '第一章');
  assert.equal(line, 'gx-img-a-b · 图一 · 第一章');
});

console.log('全部通过');
