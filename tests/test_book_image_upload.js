/* 用户上传图归档纯函数的 Node 测试：来源规范化、内容 hash、记录组装和容量限制。 */
const assert = require('node:assert/strict');
const nodeCrypto = require('node:crypto');
const B = require('../book-images.js');

const PNG = 'data:image/png;base64,iVBORw0KGgo=';
const HASH = 'abcdef0123456789';
const NOW = '2026-12-12T00:00:00.000Z';

/* 生成字节数精确为 3 的倍数的 data URL（无 base64 填充）。 */
function dataOfBytes(bytes) {
  assert.equal(bytes % 3, 0);
  return 'data:image/png;base64,' + 'A'.repeat(bytes / 3 * 4);
}

async function ok(name, fn) {
  try { await fn(); console.log('✓ ' + name); }
  catch (error) { console.error('✗ ' + name); throw error; }
}

async function withCrypto(value, fn) {
  const desc = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
  try {
    Object.defineProperty(globalThis, 'crypto', {
      value: value, configurable: true, writable: true
    });
    return await fn();
  } finally {
    if (desc) Object.defineProperty(globalThis, 'crypto', desc);
    else delete globalThis.crypto;
  }
}

function baseInput(extra) {
  return Object.assign({
    file: 'book.md',
    chapterId: 'book.md#0',
    caption: '手写受力分析',
    dataUrl: PNG,
    width: 320,
    height: 240,
    hash: HASH,
    createdAt: NOW
  }, extra || {});
}

(async () => {
  await ok('UPLOAD_PREFIX 常量与 uploadSource 规范化', () => {
    assert.equal(B.UPLOAD_PREFIX, 'upload:');
    assert.equal(B.uploadSource('ABCDEF0123456789'), 'upload:abcdef0123456789');
    assert.equal(B.uploadSource(' ab-cd_ef 12!34 '), 'upload:abcdef1234');
    assert.equal(B.uploadSource('abcdef12'), 'upload:abcdef12');
    assert.equal(B.uploadSource('a'.repeat(64)), 'upload:' + 'a'.repeat(64));
    assert.equal(B.uploadSource('a'.repeat(65)), '');
    assert.equal(B.uploadSource('abcdef1'), '');
    assert.equal(B.uploadSource(''), '');
    assert.equal(B.uploadSource('!!!'), '');
    assert.equal(B.uploadSource(null), '');
    assert.equal(B.uploadSource(undefined), '');
  });

  await ok('isUploadSource 识别合法上传来源', () => {
    assert.equal(B.isUploadSource('upload:abcdef12'), true);
    assert.equal(B.isUploadSource('upload:' + 'a'.repeat(64)), true);
    assert.equal(B.isUploadSource('upload:ABCDEF12'), true);
    assert.equal(B.isUploadSource('images/a.png'), false);
    assert.equal(B.isUploadSource('upload:short'), false);
    assert.equal(B.isUploadSource('upload:abc-def12'), false);
    assert.equal(B.isUploadSource('upload:' + 'a'.repeat(65)), false);
    assert.equal(B.isUploadSource(''), false);
    assert.equal(B.isUploadSource(null), false);
    assert.equal(B.isUploadSource(12345678), false);
  });

  await ok('uploadHash 在 Node 中使用 SHA-256 且稳定、区分输入', async () => {
    const a = await B.uploadHash(PNG);
    assert.match(a, /^[0-9a-f]+$/);
    assert.ok(a.length >= 8 && a.length <= 64);
    assert.equal(a, await B.uploadHash(PNG));
    const other = await B.uploadHash(PNG + 'A');
    assert.notEqual(a, other);
    if (globalThis.crypto && globalThis.crypto.subtle) {
      assert.equal(a.length, 64);
      const expected = nodeCrypto.createHash('sha256').update(PNG).digest('hex');
      assert.equal(a, expected);
    }
  });

  await ok('uploadHash 无 subtle 时回退为 16 位 hex 且稳定', async () => {
    const before = await B.uploadHash(PNG);
    await withCrypto(undefined, async () => {
      const fallback = await B.uploadHash(PNG);
      assert.match(fallback, /^[0-9a-f]{16}$/);
      assert.equal(fallback, await B.uploadHash(PNG));
      const other = await B.uploadHash(PNG + 'A');
      assert.match(other, /^[0-9a-f]{16}$/);
      assert.notEqual(fallback, other);
      if (before.length === 64) assert.notEqual(fallback, before);
    });
    /* 恢复原 crypto 后仍走 SHA-256 */
    assert.equal(await B.uploadHash(PNG), before);
  });

  await ok('uploadHash 在 digest 抛错时回退为 16 位 hex', async () => {
    await withCrypto({
      subtle: { digest: () => Promise.reject(new Error('boom')) }
    }, async () => {
      const fallback = await B.uploadHash(PNG);
      assert.match(fallback, /^[0-9a-f]{16}$/);
      assert.equal(fallback, await B.uploadHash(PNG));
    });
  });

  await ok('makeUploadRecord 成功生成规范化记录', async () => {
    const hash = await B.uploadHash(PNG);
    const result = B.makeUploadRecord(baseInput({ hash: hash.toUpperCase(), caption: '  手写受力分析  ' }));
    assert.equal(result.ok, true);
    assert.equal(result.bytes, 8);
    assert.equal(result.record.id, B.imageId('book.md', 'upload:' + hash));
    assert.equal(result.record.source, 'upload:' + hash);
    assert.equal(B.isUploadSource(result.record.source), true);
    assert.equal(result.record.file, 'book.md');
    assert.equal(result.record.chapterId, 'book.md#0');
    assert.equal(result.record.caption, '手写受力分析');
    assert.equal(result.record.mime, 'image/png');
    assert.equal(result.record.width, 320);
    assert.equal(result.record.height, 240);
    assert.equal(result.record.data, PNG);
    assert.equal(result.record.createdAt, NOW);
    assert.deepEqual(Object.keys(result.record).sort(), [
      'caption', 'chapterId', 'createdAt', 'data', 'file', 'height', 'id', 'mime', 'source', 'width'
    ]);
    assert.deepEqual(B.validateRecord(result.record).record, result.record);
  });

  await ok('makeUploadRecord 缺省 createdAt 使用当前时间，chapterId 可为空', () => {
    const before = Date.now();
    const result = B.makeUploadRecord(baseInput({ createdAt: undefined, chapterId: '' }));
    const after = Date.now();
    assert.equal(result.ok, true);
    assert.equal(result.record.chapterId, '');
    const time = Date.parse(result.record.createdAt);
    assert.ok(time >= before - 1000 && time <= after + 1000);
  });

  await ok('makeUploadRecord 校验错误分支', () => {
    assert.deepEqual(B.makeUploadRecord(baseInput({ file: '   ' })),
      { ok: false, error: 'invalid_file' });
    assert.deepEqual(B.makeUploadRecord(baseInput({ caption: '   ' })),
      { ok: false, error: 'caption_required' });
    assert.deepEqual(B.makeUploadRecord(baseInput({ caption: undefined })),
      { ok: false, error: 'caption_required' });
    assert.deepEqual(B.makeUploadRecord(baseInput({ hash: 'short' })),
      { ok: false, error: 'invalid_hash' });
    assert.deepEqual(B.makeUploadRecord(baseInput({ hash: '!!!' })),
      { ok: false, error: 'invalid_hash' });
    assert.deepEqual(B.makeUploadRecord(baseInput({ dataUrl: 'data:text/plain;base64,AAAA' })),
      { ok: false, error: 'invalid_data_url' });
    assert.deepEqual(B.makeUploadRecord(baseInput({ dataUrl: 'not-a-data-url' })),
      { ok: false, error: 'invalid_data_url' });
    assert.deepEqual(B.makeUploadRecord(baseInput({ chapterId: 'other.md#0' })),
      { ok: false, error: 'chapter_id_mismatch' });
    assert.deepEqual(B.makeUploadRecord(baseInput({ createdAt: 'bad' })),
      { ok: false, error: 'invalid_created_at' });
    assert.deepEqual(B.makeUploadRecord(null), { ok: false, error: 'invalid_file' });
  });

  await ok('makeUploadRecord 超出单图 2MB 上限报错', () => {
    const huge = 'data:image/png;base64,'
      + 'A'.repeat(Math.ceil(B.MAX_IMAGE_BYTES * 4 / 3) + 8);
    assert.deepEqual(B.makeUploadRecord(baseInput({ dataUrl: huge })),
      { ok: false, error: 'image_too_large' });
  });

  await ok('同图同教材 id 稳定，不同教材或不同 hash 的 id 不同', () => {
    const a = B.makeUploadRecord(baseInput({ chapterId: 'book.md#0' }));
    const b = B.makeUploadRecord(baseInput({ chapterId: 'book.md#3', caption: '另一处引用' }));
    const c = B.makeUploadRecord(baseInput({ file: 'other.md', chapterId: 'other.md#0' }));
    const d = B.makeUploadRecord(baseInput({ hash: 'ABCDEF0123456788' }));
    assert.equal(a.ok && b.ok && c.ok && d.ok, true);
    assert.equal(a.record.id, b.record.id);
    assert.equal(a.record.id, B.imageId('book.md', 'upload:' + HASH));
    assert.notEqual(a.record.id, c.record.id);
    assert.notEqual(a.record.id, d.record.id);
    assert.equal(a.record.source, 'upload:' + HASH);
    assert.equal(d.record.source, 'upload:abcdef0123456788');
  });

  await ok('uploadLimitError 未超限返回 null', () => {
    const twoMb = dataOfBytes(2097150);
    const four = [0, 1, 2, 3].map(() => ({ file: 'book.md', data: twoMb }));
    /* 4 张 + 新增 1 张 = 10,485,750 字节，未超过 10MB */
    assert.equal(B.uploadLimitError(four, 'book.md', 2097150), null);
    assert.equal(B.uploadLimitError([], 'book.md', 100), null);
    assert.equal(B.uploadLimitError(null, 'book.md', 100), null);
  });

  await ok('uploadLimitError 单册超限返回 book_limit（边界严格大于）', () => {
    const twoMb = dataOfBytes(2097150);
    const five = [0, 1, 2, 3, 4].map(() => ({ file: 'book.md', data: twoMb }));
    /* 5 张 = 10,485,750；加 10 正好等于 10MB 不算超，加 11 才超 */
    assert.equal(B.uploadLimitError(five, 'book.md', 10), null);
    assert.equal(B.uploadLimitError(five, 'book.md', 11), 'book_limit');
    /* 其他教材的新增不受单册已有字节影响 */
    assert.equal(B.uploadLimitError(five, 'other.md', 8), null);
  });

  await ok('uploadLimitError 总量超限返回 total_limit（边界严格大于）', () => {
    const twoMb = dataOfBytes(2097150);
    const records = [];
    for (let i = 0; i < 10; i++) {
      records.push({ file: 'book' + (i % 5) + '.md', data: twoMb });
    }
    /* 每册 2 张共 4,194,300；总量 = 20,971,500，加 20 正好等于 20MB */
    assert.equal(B.uploadLimitError(records, 'new.md', 20), null);
    assert.equal(B.uploadLimitError(records, 'new.md', 21), 'total_limit');
  });

  await ok('uploadLimitError 可传入全库总量 totalBytes', () => {
    const twoMb = dataOfBytes(2097150);
    const one = [{ file: 'book.md', data: twoMb }];
    /* 本册 2,097,150 + 100 小于 10MB；全库总量由第 4 个参数给出 */
    assert.equal(B.uploadLimitError(one, 'book.md', 100, B.MAX_TOTAL_BYTES - 50), 'total_limit');
    assert.equal(B.uploadLimitError(one, 'book.md', 100, B.MAX_TOTAL_BYTES - 100), null);
    assert.equal(B.uploadLimitError(one, 'book.md', 100, 0), null);
  });

  await ok('uploadLimitError 安全忽略无效记录', () => {
    const valid = dataOfBytes(21);
    const records = [
      null, undefined, 'garbage', 42, [],
      {}, { file: 'book.md' }, { file: 'book.md', data: 'bad' },
      { file: 'book.md', data: null }, { file: 'book.md', data: 123 },
      { file: 'book.md', data: 'data:text/plain;base64,AAAA' }
    ];
    assert.equal(B.uploadLimitError(records, 'book.md', 100), null);
    /* 只有合法 data URL 计入字节：valid 为 21 字节 */
    assert.equal(B.uploadLimitError(records.concat([{ file: 'book.md', data: valid }]),
      'book.md', 100), null);
    assert.equal(B.uploadLimitError(records.concat([{ file: 'book.md', data: valid }]),
      'book.md', B.MAX_BOOK_BYTES - 21 + 1), 'book_limit');
  });

  console.log('全部通过');
})().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
