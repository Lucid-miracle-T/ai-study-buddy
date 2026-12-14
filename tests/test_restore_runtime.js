/* Tests for restore-runtime.js: restore summary, plan, localStorage apply,
 * lease handling, data normalization and post-restore verification. */
const assert = require('node:assert/strict');
const validator = require('../backup-validator.js');
const R = require('../restore-runtime.js');

const image = 'data:image/png;base64,iVBORw0KGgo=';
const avatar = 'data:image/jpeg;base64,/9j/2Q==';

function coverage(status = 'complete', withImages = false) {
  const result = {
    localStorage: { status, skippedKeys: 0, unknownKeys: [], credentialKeys: 0, damagedRecords: 0 },
    bookChapters: { status, damagedRecords: 0 },
    videoCollections: { status, damagedRecords: 0 },
    excluded: { originalDocuments: 'notPersisted', videoFiles: 'notPersisted', credentialFields: 0, otherServiceConfigFields: 0 }
  };
  if (withImages) result.bookImages = { status, damagedRecords: 0 };
  return result;
}

function fixtureData() {
  return {
    localStorage: [
      { key: 'gx.course', value: 'math' },
      { key: 'gx.sess.math', value: [{ id: 's1', t: 1, title: '第一节', ch: ['math.md#0'] }] },
      { key: 'gx.msgs.math', value: [
        { r: 'user', c: '问题', s: 's1', img: image },
        { r: 'a', c: '回答', s: 's1' }
      ] },
      { key: 'gx.prog.math', value: { 'math.md#0': 2 } },
      { key: 'gx.ctx.math', value: ['math.md#0'] },
      { key: 'gx.cards', value: [
        { id: 'card1', c: 'math', s: 's1', q: '错题', a: '答案', w: 1 },
        { id: 'card2', c: 'math', s: 's1', q: '闪卡', a: '答案' }
      ] },
      { key: 'gx.chat.sessions', value: [{ id: 'g1', mem: ['cauchy'] }] },
      { key: 'gx.chat.cur', value: 'g1' },
      { key: 'gx.chat', value: [{ r: 'me', c: '群聊' }] },
      { key: 'gx.chat.log.g1', value: [{ r: 'me', c: '群聊' }] },
      { key: 'gx.vpos.set', value: 'v1' },
      { key: 'gx.vpos.lec', value: '0' },
      { key: 'gx.vpos.ctx', value: 'v1#0' },
      { key: 'gx.me', value: { name: '学习者', av: avatar } },
      { key: 'gx.avatars', value: { cauchy: image } },
      { key: 'gx.cfg', value: { prov: 'custom', model: 'fixture-model' } },
      { key: 'gxv2.profile', value: {
        version: 1, id: 'lp-test', stage: 'university', grade: 'university_1',
        subject: 'math', course: 'calculus_integral', goal: 'sync', curriculum: 'university_math',
        createdAt: '2026-12-09T00:00:00.000Z', updatedAt: '2026-12-09T00:00:00.000Z'
      } },
      { key: 'gxv2.evidence', value: {
        version: 1,
        items: [{
          courseId: 'calculus_integral',
          nodeId: 'CAL-INT-01',
          answer: '甲',
          question: {
            questionId: 'Q-CAL-01', knowledgeNodeId: 'CAL-INT-01', type: 'mcq',
            prompt: '题干', options: ['甲', '乙'], expectedAnswer: '甲', rubric: '',
            difficulty: 1, sourceRefs: ['self-authored'], verification: 'deterministic'
          },
          evidence: {
            evidenceId: 'ev-1', knowledgeNodeId: 'CAL-INT-01', questionId: 'Q-CAL-01',
            result: 'correct', errorType: 'none', hintsUsed: 0, independent: true,
            attemptCount: 1, confidence: null, responseTimeMs: null, source: 'practice',
            sessionId: 's1', turnId: 'turn-1', verifiedBy: 'deterministic',
            modelAssessment: null, voided: false, createdAt: '2026-12-09T00:00:00.000Z'
          }
        }]
      } },
      { key: 'gxv2.review', value: {
        version: 1,
        items: [{
          nodeId: 'CAL-INT-01', courseId: 'calculus_integral',
          card: {
            due: '2026-12-10T00:00:00.000Z', stability: 2.3, difficulty: 2.1,
            elapsed_days: 0, scheduled_days: 0, learning_steps: 1,
            reps: 1, lapses: 0, state: 1, last_review: '2026-12-09T00:00:00.000Z'
          },
          lastEvidenceId: 'ev-1', lastSessionId: 's1',
          lastRatedAt: '2026-12-09T00:00:00.000Z',
          createdAt: '2026-12-09T00:00:00.000Z',
          updatedAt: '2026-12-09T00:00:00.000Z'
        }]
      } }
    ],
    bookChapters: [
      { id: 'math.md#0', file: 'math.md', title: '第一节', level: 1, txt: '教材正文' }
    ],
    videoCollections: [
      { id: 'v1', title: '网课', url: '', items: [{ t: '第一讲', u: '', dur: '', st: 1, doc: '讲义' }] }
    ]
  };
}

function v3Data() {
  const data = fixtureData();
  data.bookImages = [{
    id: 'gx-img-test-1', file: 'math.md', source: 'images/fig1.png',
    chapterId: 'math.md#0', caption: '图 1', mime: 'image/png',
    width: 1, height: 1, data: image, createdAt: '2026-12-09T00:00:00.000Z'
  }];
  return data;
}

async function makeV2(data, overrides = {}, schemaVersion = 3) {
  const meta = {
    app: 'ai-study-buddy',
    formatVersion: 2,
    dataSchemaVersion: schemaVersion,
    backupId: '00000000-0000-4000-8000-000000000001',
    createdAt: '2026-11-29T00:00:00.000Z',
    coverage: coverage('complete', schemaVersion === 3)
  };
  const counts = validator.recomputeCounts(data, schemaVersion);
  const dataHash = await validator.hashCanonical(data);
  const manifest = {
    ...meta,
    counts,
    dataHash,
    canonicalization: 'recursive-key-sorted-json-v1'
  };
  const manifestHash = await validator.hashCanonical(manifest);
  const doc = {
    ...meta,
    data,
    integrity: {
      algorithm: 'SHA-256',
      canonicalization: 'recursive-key-sorted-json-v1',
      dataHash,
      manifestHash,
      counts
    }
  };
  return Object.assign(doc, overrides);
}

async function rehash(doc) {
  doc.integrity.dataHash = await validator.hashCanonical(doc.data);
  doc.integrity.manifestHash = await validator.hashCanonical({
    app: doc.app, formatVersion: doc.formatVersion, dataSchemaVersion: doc.dataSchemaVersion,
    backupId: doc.backupId, createdAt: doc.createdAt, coverage: doc.coverage,
    counts: doc.integrity.counts, dataHash: doc.integrity.dataHash,
    canonicalization: doc.integrity.canonicalization
  });
  return doc;
}

async function makePartial() {
  const doc = await makeV2(fixtureData(), {}, 1);
  doc.coverage.videoCollections.status = 'missing';
  delete doc.data.videoCollections;
  doc.integrity.counts.videoCollections = null;
  return rehash(doc);
}

function makeStorage(initial = {}) {
  const map = new Map(Object.entries(initial));
  return {
    get length() { return map.size; },
    key(index) {
      const keys = Array.from(map.keys());
      return index >= 0 && index < keys.length ? keys[index] : null;
    },
    getItem(key) { return map.has(String(key)) ? map.get(String(key)) : null; },
    setItem(key, value) { map.set(String(key), String(value)); },
    removeItem(key) { map.delete(String(key)); },
    dump() { return Object.fromEntries(map); }
  };
}

async function ok(name, fn) {
  try { await fn(); console.log('✓ ' + name); }
  catch (error) { console.error('✗ ' + name); throw error; }
}

(async () => {
  const base3 = v3Data();
  const docV3 = await makeV2(base3, {}, 3);
  const resV3 = await validator.validateBackup(docV3);
  assert.equal(resV3.ok, true);
  const partialDoc = await makePartial();
  const partialRes = await validator.validateBackup(partialDoc);
  assert.equal(partialRes.ok, true);
  assert.equal(partialRes.fullReplacementEligible, false);

  await ok('summarize：合法 V2 schema 3 备份可恢复', () => {
    const summary = R.summarize(resV3, docV3);
    assert.equal(summary.ok, true);
    assert.equal(summary.canRestore, true);
    assert.deepEqual(summary.errors, []);
    assert.equal(summary.backup.backupId, docV3.backupId);
    assert.equal(summary.backup.createdAt, docV3.createdAt);
    assert.equal(summary.backup.dataSchemaVersion, 3);
    assert.equal(summary.backup.formatVersion, 2);
    assert.equal(summary.backup.dataHash, docV3.integrity.dataHash);
    assert.equal(summary.backup.manifestHash, docV3.integrity.manifestHash);
    assert.deepEqual(summary.backup.counts, resV3.internal.counts);
    const badRaw = R.summarize(resV3, {
      ...docV3,
      integrity: { ...docV3.integrity, dataHash: 'abc' }
    });
    assert.equal(badRaw.canRestore, false);
    assert.ok(badRaw.errors.some(item => item.code === 'invalidHash'));
  });

  await ok('summarize：partial 备份、V1 备份和校验失败备份不可恢复', async () => {
    const partialSummary = R.summarize(partialRes, partialDoc);
    assert.equal(partialSummary.ok, false);
    assert.equal(partialSummary.canRestore, false);
    assert.ok(partialSummary.errors.some(item => item.code === 'incompleteBackup'));

    const v1Doc = {
      app: 'ai-study-buddy',
      ver: 1,
      at: '2026-11-29T00:00:00.000Z',
      data: {
        'gx.course': JSON.stringify('math'),
        'gx.msgs.math': JSON.stringify([{ r: 'user', c: 'V1 消息' }]),
        'gx.key': JSON.stringify('old-key')
      }
    };
    const v1Res = await validator.validateBackup(v1Doc);
    assert.equal(v1Res.ok, true);
    const v1Summary = R.summarize(v1Res, v1Doc);
    assert.equal(v1Summary.ok, false);
    assert.equal(v1Summary.canRestore, false);
    assert.ok(v1Summary.errors.some(item => item.code === 'unsupportedV1'));

    const tampered = await makeV2(v3Data(), {}, 3);
    tampered.data.bookChapters[0].txt = '被篡改';
    const tamperedRes = await validator.validateBackup(tampered);
    assert.equal(tamperedRes.ok, false);
    const tamperedSummary = R.summarize(tamperedRes, tampered);
    assert.equal(tamperedSummary.canRestore, false);
    assert.ok(tamperedSummary.errors.some(item => item.code === 'dataHashMismatch'));
  });

  await ok('buildPlan：local rows、removeKeys、stores 与 expected', () => {
    const currentKeys = [
      'gx.course', 'gx.theme', 'gx.extra', 'gx.key', 'gx.sync.rev',
      'gxv2.future', 'gx.msgs.old', 'gx.prog.old'
    ];
    const plan = R.buildPlan(resV3, docV3, currentKeys, validator.keyAllowed);
    assert.equal(plan.ok, true);
    assert.deepEqual(plan.errors, []);
    assert.deepEqual(plan.notes, []);
    assert.equal(plan.local.replace, true);
    assert.deepEqual(plan.local.rows, base3.localStorage);
    assert.deepEqual(plan.local.removeKeys, ['gx.theme', 'gx.msgs.old', 'gx.prog.old']);
    assert.equal(plan.stores.bookChapters.replace, true);
    assert.deepEqual(plan.stores.bookChapters.rows, base3.bookChapters);
    assert.equal(plan.stores.bookImages.replace, true);
    assert.deepEqual(plan.stores.bookImages.rows, base3.bookImages);
    assert.equal(plan.stores.videoCollections.replace, true);
    assert.deepEqual(plan.stores.videoCollections.rows, base3.videoCollections);
    assert.equal(plan.expected.dataHash, docV3.integrity.dataHash);
    assert.equal(plan.expected.manifestHash, docV3.integrity.manifestHash);
    assert.deepEqual(plan.expected.counts, resV3.internal.counts);

    const partialPlan = R.buildPlan(partialRes, partialDoc, currentKeys, validator.keyAllowed);
    assert.equal(partialPlan.ok, false);
    assert.equal(partialPlan.local.replace, false);
    assert.deepEqual(partialPlan.local.rows, []);
    assert.deepEqual(partialPlan.local.removeKeys, []);
    for (const source of ['bookChapters', 'bookImages', 'videoCollections']) {
      assert.equal(partialPlan.stores[source].replace, false);
      assert.deepEqual(partialPlan.stores[source].rows, []);
    }
    assert.ok(partialPlan.errors.some(item => item.code === 'incompleteBackup'));
  });

  await ok('buildPlan：schema 2 备份未包含教材图片时保留现有数据', async () => {
    const base2 = fixtureData();
    const docV2 = await makeV2(base2, {}, 2);
    const resV2 = await validator.validateBackup(docV2);
    assert.equal(resV2.ok, true);
    const plan = R.buildPlan(resV2, docV2, ['gx.theme', 'gx.course'], validator.keyAllowed);
    assert.equal(plan.ok, true);
    assert.equal(plan.stores.bookChapters.replace, true);
    assert.equal(plan.stores.videoCollections.replace, true);
    assert.equal(plan.stores.bookImages.replace, false);
    assert.deepEqual(plan.stores.bookImages.rows, []);
    assert.equal(plan.notes.length, 1);
    assert.ok(plan.notes[0].includes('教材图片'));
    assert.ok(plan.notes[0].includes('现有数据保留'));
    assert.equal(plan.local.replace, true);
    assert.deepEqual(plan.local.removeKeys, ['gx.theme']);
    assert.equal(Object.prototype.hasOwnProperty.call(plan.expected.counts, 'bookImages'), false);
  });

  await ok('exportedKeys：只返回白名单键，异常存储返回空数组', () => {
    const storage = makeStorage({
      'gx.course': '"math"',
      'gx.key': '"secret"',
      'gx.sync.rev': '"1"',
      'gx.theme': '"dark"',
      'gxv2.profile': '{}',
      'gxv2.future': '{}',
      'gx.msgs.math': '[]',
      'gx.sync.restore': '{}',
      'other': 'x'
    });
    assert.deepEqual(R.exportedKeys(storage, validator.keyAllowed),
      ['gx.course', 'gx.theme', 'gxv2.profile', 'gx.msgs.math']);
    const broken = { get length() { throw new Error('storage broken'); }, key() { return null; } };
    assert.deepEqual(R.exportedKeys(broken, validator.keyAllowed), []);
    assert.deepEqual(R.exportedKeys(storage, null), []);
    assert.deepEqual(R.exportedKeys(null, validator.keyAllowed), []);
  });

  await ok('租约：写入、读取、损坏阻塞与清除', () => {
    assert.equal(R.LEASE_KEY, 'gx.sync.restore');
    assert.equal(R.LOG_DB, 'gxrestore');
    assert.equal(R.LOG_STORE, 'log');
    const storage = makeStorage();
    assert.equal(R.readLease(storage), null);
    assert.equal(R.leaseActive(storage), false);
    const info = {
      backupId: 'b1',
      dataHash: 'a'.repeat(64),
      phase: 'local',
      startedAt: '2026-12-14T00:00:00.000Z',
      updatedAt: '2026-12-14T00:00:01.000Z'
    };
    const written = R.writeLease(storage, info);
    assert.deepEqual(written, { version: 1, ...info });
    assert.deepEqual(JSON.parse(storage.getItem(R.LEASE_KEY)), written);
    assert.deepEqual(R.readLease(storage), written);
    assert.equal(R.leaseActive(storage), true);

    R.clearLease(storage);
    assert.equal(storage.getItem(R.LEASE_KEY), null);
    assert.equal(R.readLease(storage), null);
    assert.equal(R.leaseActive(storage), false);

    const auto = R.writeLease(storage, { backupId: 'b2', dataHash: 'b'.repeat(64), phase: 'verify' });
    assert.equal(auto.version, 1);
    assert.ok(!Number.isNaN(Date.parse(auto.startedAt)));
    assert.ok(!Number.isNaN(Date.parse(auto.updatedAt)));
    assert.equal(R.readLease(storage).backupId, 'b2');
    R.clearLease(storage);

    const corruptValues = [
      'not-json',
      '[]',
      'null',
      JSON.stringify({ version: 2, ...info }),
      JSON.stringify({ ...info, phase: '' }),
      JSON.stringify({ ...info, updatedAt: 5 })
    ];
    for (const raw of corruptValues) {
      storage.setItem(R.LEASE_KEY, raw);
      assert.deepEqual(R.readLease(storage), { corrupt: true });
      assert.equal(R.leaseActive(storage), true);
    }
    R.clearLease(storage);
    assert.equal(R.readLease(storage), null);
    assert.equal(R.leaseActive(storage), false);
  });

  await ok('applyLocalStorage：按顺序写入、清理旧允许键、保留非允许键', () => {
    const storage = makeStorage({
      'gx.key': 'raw-secret',
      'gx.sync.rev': '7',
      'gx.sync.restore': '{"version":1}',
      'gx.unknown': 'keep-me',
      'gxv2.future': 'keep-too',
      'gx.course': '"old"',
      'gx.theme': '"dark"',
      'gx.prog.old': '{"old":1}'
    });
    const protectedKeys = ['gx.key', 'gx.sync.rev', 'gx.sync.restore', 'gx.unknown', 'gxv2.future'];
    const beforeProtected = protectedKeys.map(key => [key, storage.getItem(key)]);
    const currentKeys = R.exportedKeys(storage, validator.keyAllowed);
    const plan = R.buildPlan(resV3, docV3, currentKeys, validator.keyAllowed);
    assert.equal(plan.ok, true);
    assert.deepEqual(plan.local.removeKeys, ['gx.theme', 'gx.prog.old']);
    const calls = [];
    const rawSet = (key, raw) => { calls.push([key, raw]); storage.setItem(key, raw); };
    const rawRemove = key => { storage.removeItem(key); };
    const applied = R.applyLocalStorage(storage, plan, {
      keyAllowed: validator.keyAllowed, rawSet, rawRemove
    });
    assert.deepEqual(applied, { written: plan.local.rows.length, removed: 3 });
    assert.deepEqual(calls.map(call => call[0]), plan.local.rows.map(row => row.key));
    plan.local.rows.forEach((row, index) => {
      assert.equal(calls[index][1], JSON.stringify(row.value));
      assert.equal(storage.getItem(row.key), JSON.stringify(row.value));
    });
    assert.equal(storage.getItem('gx.theme'), null);
    assert.equal(storage.getItem('gx.prog.old'), null);
    protectedKeys.forEach((key, index) => {
      assert.equal(storage.getItem(key), beforeProtected[index][1]);
    });
    assert.deepEqual(R.exportedKeys(storage, validator.keyAllowed),
      plan.local.rows.map(row => row.key));
  });

  await ok('applyLocalStorage：默认写方法、跳过选项与受保护键拒绝', () => {
    const plain = makeStorage({ 'gx.theme': '"light"', 'gx.key': 'secret' });
    const miniPlan = {
      ok: true,
      local: {
        replace: true,
        rows: [{ key: 'gx.theme', value: 'dark' }, { key: 'gx.course', value: 'math' }],
        removeKeys: []
      }
    };
    const mini = R.applyLocalStorage(plain, miniPlan, { keyAllowed: validator.keyAllowed });
    assert.deepEqual(mini, { written: 2, removed: 1 });
    assert.equal(plain.getItem('gx.theme'), '"dark"');
    assert.equal(plain.getItem('gx.course'), '"math"');
    assert.equal(plain.getItem('gx.key'), 'secret');
    assert.deepEqual(R.exportedKeys(plain, validator.keyAllowed), ['gx.theme', 'gx.course']);

    const untouched = makeStorage({ 'gx.course': '"old"' });
    assert.deepEqual(R.applyLocalStorage(untouched, { local: { replace: false } },
      { keyAllowed: validator.keyAllowed }), { skipped: true, written: 0, removed: 0 });
    assert.deepEqual(R.applyLocalStorage(untouched, null), { skipped: true, written: 0, removed: 0 });
    assert.equal(untouched.getItem('gx.course'), '"old"');

    const guardStore = makeStorage({ 'gx.key': 'secret', 'gx.course': '"old"' });
    const badPlan = {
      ok: true,
      local: { replace: true, rows: [{ key: 'gx.sync.rev', value: '1' }], removeKeys: [] }
    };
    let guardError;
    try { R.applyLocalStorage(guardStore, badPlan, { keyAllowed: validator.keyAllowed }); }
    catch (error) { guardError = error; }
    assert.equal(guardError && guardError.code, 'local_write_failed');
    assert.deepEqual(guardStore.dump(), { 'gx.key': 'secret', 'gx.course': '"old"' });
  });

  await ok('applyLocalStorage：rawSet 抛错时回滚并抛出 local_write_failed', () => {
    const storage = makeStorage({
      'gx.key': 'raw-secret',
      'gx.sync.rev': '3',
      'gx.course': '"old-course"',
      'gx.theme': '"dark"',
      'gx.prog.old': '{"old":1}',
      'gx.unknown': 'keep'
    });
    const beforeDump = storage.dump();
    const currentKeys = R.exportedKeys(storage, validator.keyAllowed);
    const plan = R.buildPlan(resV3, docV3, currentKeys, validator.keyAllowed);
    assert.equal(plan.ok, true);
    const failKey = plan.local.rows[2].key;
    let failed = false;
    const failingSet = (key, raw) => {
      if (!failed && key === failKey) {
        failed = true;
        throw new Error('模拟写入失败');
      }
      storage.setItem(key, raw);
    };
    let caught;
    try {
      R.applyLocalStorage(storage, plan, { keyAllowed: validator.keyAllowed, rawSet: failingSet });
    } catch (error) {
      caught = error;
    }
    assert.ok(caught, '应抛出错误');
    assert.equal(caught.code, 'local_write_failed');
    assert.equal(caught.rollbackFailed, false);
    assert.match(caught.message, /回滚/);
    assert.equal(failed, true);
    assert.deepEqual(storage.dump(), beforeDump);
  });

  await ok('normalizeData：排序、深拷贝与 included 过滤', () => {
    const input = {
      localStorage: [
        { key: 'gx.msgs.math', value: [{ b: 2, a: 1 }, { z: 1 }] },
        { key: 'gx.course', value: 'math' },
        { key: 'gx.avatars', value: { b: '2', a: '1' } }
      ],
      bookChapters: [
        { id: 'b.md#1', file: 'b.md', title: 'B', txt: '' },
        { id: 'b.md#0', file: 'b.md', title: 'A', txt: '' }
      ],
      bookImages: [{ id: 'img-2' }, { id: 'img-1' }],
      videoCollections: [{ id: 'v2', items: [] }, { id: 'v1', items: [] }],
      other: [{ id: 'x' }]
    };
    const all = R.normalizeData(input);
    assert.deepEqual(Object.keys(all).sort(),
      ['bookChapters', 'bookImages', 'localStorage', 'videoCollections']);
    assert.deepEqual(all.localStorage.map(row => row.key),
      ['gx.avatars', 'gx.course', 'gx.msgs.math']);
    assert.deepEqual(all.bookChapters.map(row => row.id), ['b.md#0', 'b.md#1']);
    assert.deepEqual(all.bookImages.map(row => row.id), ['img-1', 'img-2']);
    assert.deepEqual(all.videoCollections.map(row => row.id), ['v1', 'v2']);
    assert.deepEqual(all.localStorage[2].value, input.localStorage[0].value);
    all.localStorage[2].value.push('mutated');
    all.bookChapters[0].title = 'changed';
    assert.equal(input.localStorage[0].value.length, 2);
    assert.equal(input.bookChapters[1].title, 'A');

    const filtered = R.normalizeData(input, {
      localStorage: true, bookChapters: false, bookImages: true, videoCollections: false
    });
    assert.deepEqual(Object.keys(filtered).sort(), ['bookImages', 'localStorage']);
    assert.equal(Object.prototype.hasOwnProperty.call(filtered, 'bookChapters'), false);
    assert.deepEqual(R.normalizeData(null), {});
    assert.equal(R.countsEqual({ a: 1, b: null }, { b: null, a: 1 }), true);
    assert.equal(R.countsEqual({ a: 1 }, { a: 1, b: 2 }), false);
    assert.equal(R.countsEqual({ a: 1, b: undefined }, { a: 1 }), false);
  });

  await ok('verifyRestored：正常通过、哈希不一致失败、counts 不一致失败', async () => {
    const dataV3 = v3Data();
    const doc = await makeV2(dataV3, {}, 3);
    const validation = await validator.validateBackup(doc);
    assert.equal(validation.ok, true);
    const shuffled = JSON.parse(JSON.stringify(dataV3));
    shuffled.localStorage.reverse();
    const snapshot = { data: shuffled, counts: validator.recomputeCounts(shuffled, 3) };
    const verified = await R.verifyRestored(validation, snapshot, {
      hashCanonical: validator.hashCanonical, recomputeCounts: validator.recomputeCounts
    });
    assert.equal(verified.ok, true);
    assert.equal(verified.countsOk, true);
    assert.deepEqual(verified.errors, []);
    assert.equal(verified.expectedNormalizedHash, verified.actualNormalizedHash);
    assert.equal(verified.exactHash, verified.actualNormalizedHash);
    assert.equal(verified.exactHashMatch, true);
    assert.equal(verified.expectedNormalizedHash,
      await validator.hashCanonical(R.normalizeData(validation.internal.data)));

    const sharedOnly = await R.verifyRestored(validation, snapshot, {
      hashCanonical: validator.hashCanonical
    });
    assert.equal(sharedOnly.ok, true);
    assert.equal(sharedOnly.countsOk, true);

    const changed = JSON.parse(JSON.stringify(dataV3));
    changed.localStorage.find(row => row.key === 'gx.course').value = 'physics';
    const changedSnapshot = { data: changed, counts: validator.recomputeCounts(changed, 3) };
    const badHash = await R.verifyRestored(validation, changedSnapshot, {
      hashCanonical: validator.hashCanonical, recomputeCounts: validator.recomputeCounts
    });
    assert.equal(badHash.ok, false);
    assert.equal(badHash.countsOk, true);
    assert.notEqual(badHash.expectedNormalizedHash, badHash.actualNormalizedHash);
    assert.ok(badHash.errors.some(item => item.code === 'dataHashMismatch'));
    assert.equal(badHash.exactHashMatch, false);
    assert.equal(typeof badHash.exactHash, 'string');

    const badCountsValidation = JSON.parse(JSON.stringify(validation));
    badCountsValidation.internal.counts.messages = 99;
    const badCounts = await R.verifyRestored(badCountsValidation, snapshot, {
      hashCanonical: validator.hashCanonical, recomputeCounts: validator.recomputeCounts
    });
    assert.equal(badCounts.ok, false);
    assert.equal(badCounts.countsOk, false);
    assert.equal(badCounts.expectedNormalizedHash, badCounts.actualNormalizedHash);
    const countsError = badCounts.errors.find(item => item.code === 'countsMismatch');
    assert.ok(countsError);
    assert.ok(countsError.message.includes('消息'));

    const missingCountValidation = JSON.parse(JSON.stringify(validation));
    delete missingCountValidation.internal.counts.messages;
    const missingCounts = await R.verifyRestored(missingCountValidation, snapshot, {
      hashCanonical: validator.hashCanonical, recomputeCounts: validator.recomputeCounts
    });
    assert.equal(missingCounts.ok, false);
    assert.equal(missingCounts.countsOk, false);

    const wrongSnapshotCounts = JSON.parse(JSON.stringify(snapshot));
    wrongSnapshotCounts.counts.messages = 999;
    const badShared = await R.verifyRestored(validation, wrongSnapshotCounts, {
      hashCanonical: validator.hashCanonical
    });
    assert.equal(badShared.ok, false);
    assert.equal(badShared.countsOk, false);
    assert.ok(badShared.errors.some(item => item.code === 'countsMismatch'));
    assert.equal(badShared.expectedNormalizedHash, badShared.actualNormalizedHash);

    const noHash = await R.verifyRestored(validation, snapshot, {});
    assert.equal(noHash.ok, false);
    assert.ok(noHash.errors.some(item => item.code === 'hashUnavailable'));
  });

  await ok('verifyRestored：只比较备份包含的来源（schema 2 忽略教材图片）', async () => {
    const data2 = fixtureData();
    const doc = await makeV2(data2, {}, 2);
    const validation = await validator.validateBackup(doc);
    assert.equal(validation.ok, true);
    const snapData = JSON.parse(JSON.stringify(data2));
    snapData.bookImages = [{
      id: 'existing-img', file: 'other.md', source: 'images/a.png', chapterId: '',
      caption: '', mime: 'image/png', data: image,
      createdAt: '2026-12-10T00:00:00.000Z', width: null, height: null
    }];
    const snapshot = { data: snapData, counts: validator.recomputeCounts(snapData, 2) };
    const verified = await R.verifyRestored(validation, snapshot, {
      hashCanonical: validator.hashCanonical, recomputeCounts: validator.recomputeCounts
    });
    assert.equal(verified.ok, true);
    assert.equal(verified.countsOk, true);
    assert.equal(verified.exactHash, null);
    assert.equal(verified.exactHashMatch, false);
    assert.ok(verified.warnings.some(item =>
      item.code === 'sourceIgnored' && item.message.includes('教材图片')));
  });

  await ok('applyLocalStorage 写入后 verifyRestored 端到端通过', async () => {
    const data = v3Data();
    const doc = await makeV2(data, {}, 3);
    const validation = await validator.validateBackup(doc);
    const storage = makeStorage({ 'gx.key': 'secret', 'gx.theme': '"dark"' });
    const currentKeys = R.exportedKeys(storage, validator.keyAllowed);
    const plan = R.buildPlan(validation, doc, currentKeys, validator.keyAllowed);
    assert.equal(plan.ok, true);
    const applied = R.applyLocalStorage(storage, plan, { keyAllowed: validator.keyAllowed });
    assert.deepEqual(applied, { written: plan.local.rows.length, removed: 1 });
    const restored = {
      localStorage: R.exportedKeys(storage, validator.keyAllowed).map(key => ({
        key: key, value: JSON.parse(storage.getItem(key))
      })),
      bookChapters: plan.stores.bookChapters.rows,
      bookImages: plan.stores.bookImages.rows,
      videoCollections: plan.stores.videoCollections.rows
    };
    const snapshot = { data: restored, counts: validator.recomputeCounts(restored, 3) };
    const verified = await R.verifyRestored(validation, snapshot, {
      hashCanonical: validator.hashCanonical, recomputeCounts: validator.recomputeCounts
    });
    assert.equal(verified.ok, true);
    assert.equal(verified.countsOk, true);
    assert.equal(verified.exactHashMatch, true);
    assert.equal(storage.getItem('gx.key'), 'secret');
  });

  console.log('全部通过');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
