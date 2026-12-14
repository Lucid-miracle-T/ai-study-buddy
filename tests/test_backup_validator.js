const assert = require('node:assert/strict');
const validator = require('../backup-validator.js');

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

async function makeV2(data = fixtureData(), overrides = {}, schemaVersion = 1) {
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

async function expectError(doc, code) {
  const result = await validator.validateBackup(doc);
  assert.equal(result.ok, false);
  assert.ok(result.errors.some(item => item.code === code), code + ' 未出现');
  return result;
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

(async () => {
  const original = fixtureData();
  const validDoc = await makeV2(original);
  const before = JSON.stringify(validDoc);
  const valid = await validator.validateBackup(validDoc);
  assert.equal(valid.ok, true);
  assert.equal(valid.fullReplacementEligible, true);
  assert.equal(valid.internal.recoveryScope, 'all');
  assert.deepEqual(valid.internal.counts, {
    books: 1, chapters: 1, studySessions: 1, messages: 3, wrongAnswers: 1,
    flashcards: 1, groupChats: 1, videoCollections: 1, attachments: 2
  });
  assert.equal(JSON.stringify(validDoc), before);

  const v2Doc = await makeV2(fixtureData(), {}, 2);
  const v2Result = await validator.validateBackup(v2Doc);
  assert.equal(v2Result.ok, true);
  assert.equal(v2Result.internal.dataSchemaVersion, 2);
  assert.deepEqual(v2Result.internal.counts, {
    books: 1, chapters: 1, studySessions: 1, messages: 3, wrongAnswers: 1,
    flashcards: 1, groupChats: 1, videoCollections: 1, attachments: 2,
    profile: 1, learningEvidence: 1, reviewItems: 1
  });

  const missingV2Counts = await makeV2(fixtureData(), {}, 2);
  delete missingV2Counts.integrity.counts.learningEvidence;
  await rehash(missingV2Counts);
  await expectError(missingV2Counts, 'invalidCounts');

  const wrongV2Counts = await makeV2(fixtureData(), {}, 2);
  wrongV2Counts.integrity.counts.reviewItems = 2;
  await rehash(wrongV2Counts);
  await expectError(wrongV2Counts, 'countsMismatch');

  function v3Data() {
    const data = fixtureData();
    data.bookImages = [{
      id: 'gx-img-test-1', file: 'math.md', source: 'images/fig1.png',
      chapterId: 'math.md#0', caption: '图 1', mime: 'image/png',
      width: 1, height: 1, data: image, createdAt: '2026-12-09T00:00:00.000Z'
    }];
    return data;
  }
  const validV3 = await makeV2(v3Data(), {}, 3);
  const v3Result = await validator.validateBackup(validV3);
  assert.equal(v3Result.ok, true);
  assert.equal(v3Result.fullReplacementEligible, true);
  assert.equal(v3Result.internal.dataSchemaVersion, 3);
  assert.deepEqual(v3Result.internal.counts, {
    books: 1, chapters: 1, studySessions: 1, messages: 3, wrongAnswers: 1,
    flashcards: 1, groupChats: 1, videoCollections: 1, attachments: 2,
    profile: 1, learningEvidence: 1, reviewItems: 1, bookImages: 1
  });

  const missingImageCounts = await makeV2(v3Data(), {}, 3);
  delete missingImageCounts.integrity.counts.bookImages;
  await rehash(missingImageCounts);
  await expectError(missingImageCounts, 'invalidCounts');

  const badImageData = await makeV2(v3Data(), {}, 3);
  badImageData.data.bookImages[0].data = 'data:image/png;base64,invalid!';
  await rehash(badImageData);
  await expectError(badImageData, 'invalidBookImageData');

  const badImageChapter = await makeV2(v3Data(), {}, 3);
  badImageChapter.data.bookImages[0].chapterId = 'other.md#0';
  await rehash(badImageChapter);
  await expectError(badImageChapter, 'bookImageChapterMismatch');

  const duplicateImage = await makeV2(v3Data(), {}, 3);
  duplicateImage.data.bookImages.push({ ...duplicateImage.data.bookImages[0] });
  await rehash(duplicateImage);
  await expectError(duplicateImage, 'duplicateBookImageId');

  const futureSchema = await makeV2(fixtureData(), {}, 4);
  await expectError(futureSchema, 'unsupportedDataSchemaVersion');

  const keyOrderA = await validator.hashCanonical({ z: { b: 2, a: 1 }, a: 3 });
  const keyOrderB = await validator.hashCanonical({ a: 3, z: { a: 1, b: 2 } });
  assert.equal(keyOrderA, keyOrderB);
  const arrayA = await validator.hashCanonical({ a: [1, 2, 3] });
  const arrayB = await validator.hashCanonical({ a: [3, 2, 1] });
  assert.notEqual(arrayA, arrayB);

  const changedData = await makeV2(fixtureData());
  changedData.data.bookChapters[0].txt = '被篡改';
  await expectError(changedData, 'dataHashMismatch');

  const changedCoverage = await makeV2(fixtureData());
  changedCoverage.coverage.bookChapters.status = 'partial';
  await expectError(changedCoverage, 'manifestHashMismatch');

  const changedCounts = await makeV2(fixtureData());
  changedCounts.integrity.counts.chapters = 999;
  await expectError(changedCounts, 'manifestHashMismatch');

  const changedFormat = await makeV2(fixtureData());
  changedFormat.formatVersion = 99;
  await expectError(changedFormat, 'unsupportedVersion');

  const changedCanonicalization = await makeV2(fixtureData());
  changedCanonicalization.integrity.canonicalization = 'future-json';
  await expectError(changedCanonicalization, 'unsupportedCanonicalization');

  const unknownField = await makeV2(fixtureData());
  unknownField.future = true;
  await expectError(unknownField, 'unknownField');

  const partial = await makeV2(fixtureData());
  partial.coverage.videoCollections.status = 'missing';
  delete partial.data.videoCollections;
  partial.integrity.dataHash = await validator.hashCanonical(partial.data);
  partial.integrity.counts.videoCollections = null;
  partial.integrity.manifestHash = await validator.hashCanonical({
    app: partial.app, formatVersion: partial.formatVersion, dataSchemaVersion: partial.dataSchemaVersion,
    backupId: partial.backupId, createdAt: partial.createdAt, coverage: partial.coverage,
    counts: partial.integrity.counts, dataHash: partial.integrity.dataHash,
    canonicalization: partial.integrity.canonicalization
  });
  const partialResult = await validator.validateBackup(partial);
  assert.equal(partialResult.ok, true);
  assert.equal(partialResult.fullReplacementEligible, false);
  assert.equal(partialResult.internal.recoveryScope, 'none');

  const unknownKey = await makeV2(fixtureData());
  unknownKey.coverage.localStorage.unknownKeys = ['gx.…data'];
  unknownKey.coverage.localStorage.skippedKeys = 1;
  unknownKey.integrity.counts = validator.recomputeCounts(unknownKey.data);
  unknownKey.integrity.dataHash = await validator.hashCanonical(unknownKey.data);
  unknownKey.integrity.manifestHash = await validator.hashCanonical({
    app: unknownKey.app, formatVersion: unknownKey.formatVersion, dataSchemaVersion: unknownKey.dataSchemaVersion,
    backupId: unknownKey.backupId, createdAt: unknownKey.createdAt, coverage: unknownKey.coverage,
    counts: unknownKey.integrity.counts, dataHash: unknownKey.integrity.dataHash,
    canonicalization: unknownKey.integrity.canonicalization
  });
  const unknownResult = await validator.validateBackup(unknownKey);
  assert.equal(unknownResult.ok, true);
  assert.equal(unknownResult.fullReplacementEligible, false);
  assert.ok(unknownResult.internal.warnings.some(item => item.code === 'unknownKey'));

  const badProfile = await makeV2(fixtureData());
  badProfile.data.localStorage.find(row => row.key === 'gxv2.profile').value.version = 2;
  badProfile.integrity.dataHash = await validator.hashCanonical(badProfile.data);
  badProfile.integrity.manifestHash = await validator.hashCanonical({
    app: badProfile.app, formatVersion: badProfile.formatVersion, dataSchemaVersion: badProfile.dataSchemaVersion,
    backupId: badProfile.backupId, createdAt: badProfile.createdAt, coverage: badProfile.coverage,
    counts: badProfile.integrity.counts, dataHash: badProfile.integrity.dataHash,
    canonicalization: badProfile.integrity.canonicalization
  });
  const badProfileResult = await validator.validateBackup(badProfile);
  assert.equal(badProfileResult.ok, false);
  assert.ok(badProfileResult.errors.some(item => item.code === 'invalidProfileVersion'));

  const missingProfileField = await makeV2(fixtureData());
  delete missingProfileField.data.localStorage.find(row => row.key === 'gxv2.profile').value.createdAt;
  missingProfileField.integrity.dataHash = await validator.hashCanonical(missingProfileField.data);
  missingProfileField.integrity.manifestHash = await validator.hashCanonical({
    app: missingProfileField.app, formatVersion: missingProfileField.formatVersion,
    dataSchemaVersion: missingProfileField.dataSchemaVersion, backupId: missingProfileField.backupId,
    createdAt: missingProfileField.createdAt, coverage: missingProfileField.coverage,
    counts: missingProfileField.integrity.counts, dataHash: missingProfileField.integrity.dataHash,
    canonicalization: missingProfileField.integrity.canonicalization
  });
  const missingProfileResult = await validator.validateBackup(missingProfileField);
  assert.equal(missingProfileResult.ok, false);
  assert.ok(missingProfileResult.errors.some(item => item.code === 'invalidProfileField'));

  const badEvidenceVersion = await makeV2(fixtureData());
  badEvidenceVersion.data.localStorage.find(row => row.key === 'gxv2.evidence').value.version = 2;
  await rehash(badEvidenceVersion);
  await expectError(badEvidenceVersion, 'invalidEvidenceVersion');

  const badEvidenceField = await makeV2(fixtureData());
  delete badEvidenceField.data.localStorage.find(row => row.key === 'gxv2.evidence').value.items[0].evidence.result;
  await rehash(badEvidenceField);
  await expectError(badEvidenceField, 'invalidEvidenceRecord');

  const mismatchedEvidence = await makeV2(fixtureData());
  mismatchedEvidence.data.localStorage.find(row => row.key === 'gxv2.evidence').value.items[0].nodeId = 'CAL-INT-02';
  await rehash(mismatchedEvidence);
  await expectError(mismatchedEvidence, 'invalidEvidenceRecord');

  const missingQuestion = await makeV2(fixtureData());
  delete missingQuestion.data.localStorage.find(row => row.key === 'gxv2.evidence').value.items[0].question;
  await rehash(missingQuestion);
  await expectError(missingQuestion, 'invalidEvidenceRecord');

  const tooMuchEvidence = await makeV2(fixtureData());
  const evidenceRow = tooMuchEvidence.data.localStorage.find(row => row.key === 'gxv2.evidence');
  const sampleEvidence = evidenceRow.value.items[0];
  evidenceRow.value.items = Array.from({ length: 501 },
    () => JSON.parse(JSON.stringify(sampleEvidence)));
  await rehash(tooMuchEvidence);
  await expectError(tooMuchEvidence, 'sizeLimit');

  const badReviewVersion = await makeV2(fixtureData());
  badReviewVersion.data.localStorage.find(row => row.key === 'gxv2.review').value.version = 2;
  await rehash(badReviewVersion);
  await expectError(badReviewVersion, 'invalidReviewVersion');

  const badReviewCard = await makeV2(fixtureData());
  badReviewCard.data.localStorage.find(row => row.key === 'gxv2.review').value.items[0].card.state = 9;
  await rehash(badReviewCard);
  await expectError(badReviewCard, 'invalidReviewItem');

  const badReviewDate = await makeV2(fixtureData());
  badReviewDate.data.localStorage.find(row => row.key === 'gxv2.review').value.items[0].card.due = 'not-a-date';
  await rehash(badReviewDate);
  await expectError(badReviewDate, 'invalidReviewItem');

  const tooMuchReview = await makeV2(fixtureData());
  const reviewRow = tooMuchReview.data.localStorage.find(row => row.key === 'gxv2.review');
  const sampleReview = reviewRow.value.items[0];
  reviewRow.value.items = Array.from({ length: 201 },
    () => JSON.parse(JSON.stringify(sampleReview)));
  await rehash(tooMuchReview);
  await expectError(tooMuchReview, 'sizeLimit');

  const unknownV2 = await makeV2(fixtureData());
  unknownV2.data.localStorage.push({ key: 'gxv2.future', value: { x: 1 } });
  unknownV2.coverage.localStorage.unknownKeys = ['gxv2.…'];
  unknownV2.coverage.localStorage.skippedKeys = 1;
  const unknownV2HashData = JSON.parse(JSON.stringify(unknownV2.data));
  unknownV2HashData.localStorage = unknownV2HashData.localStorage.filter(row => row.key !== 'gxv2.future');
  unknownV2.integrity.counts = validator.recomputeCounts(unknownV2HashData);
  unknownV2.integrity.dataHash = await validator.hashCanonical(unknownV2HashData);
  unknownV2.integrity.manifestHash = await validator.hashCanonical({
    app: unknownV2.app, formatVersion: unknownV2.formatVersion, dataSchemaVersion: unknownV2.dataSchemaVersion,
    backupId: unknownV2.backupId, createdAt: unknownV2.createdAt, coverage: unknownV2.coverage,
    counts: unknownV2.integrity.counts, dataHash: unknownV2.integrity.dataHash,
    canonicalization: unknownV2.integrity.canonicalization
  });
  const unknownV2Result = await validator.validateBackup(unknownV2);
  assert.equal(unknownV2Result.ok, true);
  assert.ok(unknownV2Result.internal.warnings.some(item => item.code === 'unknownKey'));

  const duplicateChapter = await makeV2(fixtureData());
  duplicateChapter.data.bookChapters.push({ ...duplicateChapter.data.bookChapters[0] });
  await expectError(duplicateChapter, 'duplicateChapterId');

  const duplicateKey = await makeV2(fixtureData());
  duplicateKey.data.localStorage.push({ key: 'gx.course', value: 'other' });
  await expectError(duplicateKey, 'duplicateLocalStorageKey');

  const dangling = await makeV2(fixtureData());
  dangling.data.localStorage.find(row => row.key === 'gx.prog.math').value = { 'missing.md#0': 2 };
  await expectError(dangling, 'dataHashMismatch');
  const danglingValidHash = await makeV2(dangling.data);
  const danglingResult = await validator.validateBackup(danglingValidHash);
  assert.equal(danglingResult.ok, false);
  assert.ok(danglingResult.errors.some(item => item.code === 'danglingReference'));

  const badImage = await makeV2(fixtureData());
  badImage.data.localStorage.find(row => row.key === 'gx.msgs.math').value[0].img = 'data:image/png;base64,invalid!';
  await expectError(badImage, 'dataHashMismatch');
  const badImageValidHash = await makeV2(badImage.data);
  await expectError(badImageValidHash, 'invalidAttachment');

  const badPadding = await makeV2(fixtureData());
  badPadding.data.localStorage.find(row => row.key === 'gx.msgs.math').value[0].img = 'data:image/png;base64,AAAAA';
  await expectError(await makeV2(badPadding.data), 'invalidAttachment');

  const emptyImage = fixtureData();
  emptyImage.localStorage.find(row => row.key === 'gx.msgs.math').value.push({ r: 'a', c: '空图片', s: 's1', img: '' });
  const emptyImageResult = await validator.validateBackup(await makeV2(emptyImage));
  assert.equal(emptyImageResult.ok, true);
  assert.equal(emptyImageResult.counts.attachments, 2);

  const sameImage = fixtureData();
  sameImage.localStorage.find(row => row.key === 'gx.me').value.av = image;
  const sameImageResult = await validator.validateBackup(await makeV2(sameImage));
  assert.equal(sameImageResult.ok, true);
  assert.equal(sameImageResult.counts.attachments, 1);

  const webpAndJpeg = fixtureData();
  webpAndJpeg.localStorage.find(row => row.key === 'gx.avatars').value.webp = 'data:image/webp;base64,UklGRg==';
  const multiImageResult = await validator.validateBackup(await makeV2(webpAndJpeg));
  assert.equal(multiImageResult.ok, true);
  assert.equal(multiImageResult.counts.attachments, 3);

  const missingAttachment = await makeV2(fixtureData());
  missingAttachment.data.localStorage.find(row => row.key === 'gx.msgs.math').value[0].attachmentId = 'image-1';
  const missingAttachmentValidHash = await makeV2(missingAttachment.data);
  await expectError(missingAttachmentValidHash, 'missingAttachment');

  const huge = await makeV2(fixtureData());
  huge.data.localStorage.find(row => row.key === 'gx.msgs.math').value[0].img =
    'data:image/png;base64,' + 'A'.repeat(100);
  const hugeResult = await validator.validateBackup(huge, { limits: { maxAttachmentBytes: 10 } });
  assert.equal(hugeResult.ok, false);
  assert.ok(hugeResult.errors.some(item => item.code === 'attachmentTooLarge'));

  const totalLarge = fixtureData();
  const totalMessages = totalLarge.localStorage.find(row => row.key === 'gx.msgs.math').value;
  for (let i = 0; i < 20; i++) totalMessages.push({ r: 'a', c: '图片' + i, s: 's1', img: 'data:image/png;base64,' + 'A'.repeat(100) });
  const totalLargeResult = await validator.validateBackup(await makeV2(totalLarge), {
    limits: { maxAttachmentTotalBytes: 1000 }
  });
  assert.equal(totalLargeResult.ok, false);
  assert.ok(totalLargeResult.errors.some(item => item.code === 'attachmentTotalTooLarge'));

  const v1 = {
    app: 'ai-study-buddy',
    ver: 1,
    at: '2026-11-29T00:00:00.000Z',
    data: {
      'gx.course': JSON.stringify('math'),
      'gx.msgs.math': JSON.stringify([{ r: 'user', c: 'V1 消息' }]),
      'gx.cfg': JSON.stringify({ prov: 'custom', model: 'old-model', key: 'do-not-restore' }),
      'gx.key': JSON.stringify('old-key')
    }
  };
  const v1Result = await validator.validateBackup(v1);
  assert.equal(v1Result.ok, true);
  assert.equal(v1Result.fullReplacementEligible, false);
  assert.equal(v1Result.internal.recoveryScope, 'unsupported-v1');
  assert.equal(v1Result.internal.recoverySupported, false);
  assert.equal(Object.prototype.hasOwnProperty.call(v1Result.internal.data, 'bookChapters'), false);
  assert.equal(Object.prototype.hasOwnProperty.call(v1Result.internal.data, 'videoCollections'), false);
  assert.ok(v1Result.internal.credentialExclusions.length >= 1);
  assert.ok(v1Result.internal.warnings.some(item => item.code === 'v1RecoveryUnsupported'));

  await expectError({ app: 'ai-study-buddy', ver: 1, at: 'x', data: { 'gx.msgs': '{bad' } }, 'invalidV1Json');
  await expectError({ app: 'ai-study-buddy', formatVersion: 3, dataSchemaVersion: 1 }, 'unsupportedVersion');
  await expectError({ app: 'ai-study-buddy', formatVersion: 2, dataSchemaVersion: 1 }, 'missingRequiredField');
  await expectError({ app: 'ai-study-buddy', formatVersion: 2, dataSchemaVersion: 1, data: BigInt(1) }, 'invalidJson');

  /* 阶段 9.2：校验器必须与导出器重收集规则一致，避免“校验通过→写入→写后复算失败”。 */
  const cfgExtra = fixtureData();
  cfgExtra.localStorage.find(row => row.key === 'gx.cfg').value = {
    prov: 'custom', model: 'fixture-model', base: 'https://api.example/v1'
  };
  await expectError(await makeV2(cfgExtra), 'invalidConfigField');
  const cfgBadType = fixtureData();
  cfgBadType.localStorage.find(row => row.key === 'gx.cfg').value = { prov: 'custom', model: 123 };
  await expectError(await makeV2(cfgBadType), 'invalidConfigField');
  const emptyChapterFile = fixtureData();
  emptyChapterFile.bookChapters = [{ id: '#0', file: '', title: 'x', level: 1, txt: '正文' }];
  await expectError(await makeV2(emptyChapterFile), 'invalidChapter');
  const emptyVideoId = fixtureData();
  emptyVideoId.videoCollections = [{ id: '', title: 'x', url: '', items: [] }];
  await expectError(await makeV2(emptyVideoId), 'invalidVideoCollection');

  console.log('通过：V1/V2 格式、双哈希、canonical JSON、counts、coverage、键名、引用、附件、凭证和大小验证');
})().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
