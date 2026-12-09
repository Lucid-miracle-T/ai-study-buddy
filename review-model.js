/* AI Study Buddy. V2 knowledge state and review-center summaries.
   KnowledgeState is derived from evidence at read time; it is not persisted. */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) {
    module.exports = factory(require('./teaching-engine.js'));
  } else {
    root.ReviewModel = factory(root.TeachingEngine);
  }
})(typeof globalThis === 'object' ? globalThis : this, function (TeachingEngine) {
  'use strict';
  if (!TeachingEngine || TeachingEngine.ENGINE_VERSION !== 'teaching-engine-v1') {
    throw new Error('ReviewModel 需要先加载 teaching-engine.js');
  }

  const STATE_LABELS = Object.freeze({
    unseen: '未开始',
    learning: '学习中',
    practicing: '练习中',
    mastered: '已掌握',
    decaying: '待复习',
    qualitative: '待定性'
  });

  function nowMs(now) {
    if (now === undefined || now === null) return Date.now();
    const value = now instanceof Date ? now.getTime() : new Date(now).getTime();
    return Number.isFinite(value) ? value : Date.now();
  }

  function recentEvidenceFor(evidenceItems, nodeId, limit) {
    const max = limit === undefined ? 3 : limit;
    return (Array.isArray(evidenceItems) ? evidenceItems : [])
      .filter(record => record && record.evidence && record.evidence.knowledgeNodeId === nodeId)
      .sort((a, b) => (Date.parse(a.evidence.createdAt) || 0) - (Date.parse(b.evidence.createdAt) || 0))
      .slice(-max)
      .reverse();
  }

  function reviewItemFor(reviewItems, nodeId) {
    return (Array.isArray(reviewItems) ? reviewItems : [])
      .filter(item => item && item.nodeId === nodeId)[0] || null;
  }

  function knowledgeState(node, evidenceItems, reviewItem, now) {
    if (!node || !node.id) throw new Error('knowledgeState 需要知识节点');
    const at = nowMs(now);
    const mastery = TeachingEngine.masteryFor(evidenceItems, node);
    const recent = recentEvidenceFor(evidenceItems, node.id, 3);
    const dueAt = reviewItem && reviewItem.card && reviewItem.card.due ? reviewItem.card.due : null;
    const due = !!dueAt && Date.parse(dueAt) <= at;
    let status;
    if (node.type === 'procedure') {
      if (!mastery.count) status = 'unseen';
      else if (mastery.mastered && due) status = 'decaying';
      else if (mastery.mastered) status = 'mastered';
      else if (mastery.count >= TeachingEngine.MASTERY_WINDOW) status = 'practicing';
      else status = 'learning';
    } else {
      status = mastery.count ? 'qualitative' : 'unseen';
    }
    return Object.freeze({
      nodeId: node.id,
      node: node,
      type: node.type,
      status: status,
      label: STATE_LABELS[status],
      mastery: mastery,
      recent: Object.freeze(recent),
      lastEvidenceAt: recent.length ? recent[0].evidence.createdAt : null,
      dueAt: dueAt,
      due: due
    });
  }

  function courseStates(model, courseId, evidenceItems, reviewItems, now) {
    const course = model && model.courses ? model.courses[courseId] : null;
    if (!course) return [];
    return course.topoOrder.map(id => {
      const node = model.byId[id];
      return knowledgeState(node, evidenceItems, reviewItemFor(reviewItems, id), now);
    });
  }

  function summary(states) {
    const counts = { unseen: 0, learning: 0, practicing: 0, mastered: 0, decaying: 0, qualitative: 0 };
    (Array.isArray(states) ? states : []).forEach(state => {
      if (Object.prototype.hasOwnProperty.call(counts, state.status)) counts[state.status] += 1;
    });
    return Object.freeze(counts);
  }

  function nextSuggestion(states, dueReviewItems, nodes) {
    const byId = {};
    (Array.isArray(states) ? states : []).forEach(state => { byId[state.nodeId] = state; });
    const due = (Array.isArray(dueReviewItems) ? dueReviewItems : []).filter(item => byId[item.nodeId]);
    if (due.length) {
      const earliest = due.slice().sort((a, b) => Date.parse(a.card.due) - Date.parse(b.card.due))[0];
      const state = byId[earliest.nodeId];
      return Object.freeze({
        kind: 'review',
        nodeId: earliest.nodeId,
        title: state.node.name,
        text: '先复习「' + state.node.name + '」（已到期）',
        state: state
      });
    }
    const practice = (Array.isArray(states) ? states : [])
      .filter(state => state.status === 'learning' || state.status === 'practicing')
      .sort((a, b) => (Date.parse(b.lastEvidenceAt) || 0) - (Date.parse(a.lastEvidenceAt) || 0))[0];
    if (practice) {
      return Object.freeze({
        kind: 'practice',
        nodeId: practice.nodeId,
        title: practice.node.name,
        text: '继续练「' + practice.node.name + '」',
        state: practice
      });
    }
    const order = Array.isArray(nodes) && nodes.length
      ? nodes
      : (Array.isArray(states) ? states.map(state => state.node) : []);
    const unseen = order.filter(node => byId[node.id] && byId[node.id].status === 'unseen')[0];
    if (unseen) {
      return Object.freeze({
        kind: 'start',
        nodeId: unseen.id,
        title: unseen.name,
        text: '开始「' + unseen.name + '」',
        state: byId[unseen.id]
      });
    }
    const qualitative = (Array.isArray(states) ? states : [])
      .filter(state => state.status === 'qualitative')[0];
    if (qualitative) {
      return Object.freeze({
        kind: 'qualitative',
        nodeId: qualitative.nodeId,
        title: qualitative.node.name,
        text: '「' + qualitative.node.name + '」需要定性评定',
        state: qualitative
      });
    }
    return null;
  }

  /* Read-only textbook hint. It never writes to V1 progress or chapters. */
  function chapterHint(node, chapters, progress) {
    if (!node || !node.textbook_mapping) return null;
    const mapping = node.textbook_mapping;
    const list = Array.isArray(chapters) ? chapters : [];
    const section = String(mapping.section || '');
    const chapter = String(mapping.chapter || '');
    const found = list.filter(item => {
      if (!item || typeof item.title !== 'string') return false;
      return (section && item.title.indexOf(section) >= 0)
        || (chapter && item.title.indexOf(chapter) >= 0)
        || (chapter && typeof item.file === 'string' && item.file.indexOf(chapter) >= 0);
    })[0];
    if (!found) return null;
    const value = progress && Object.prototype.hasOwnProperty.call(progress, found.id)
      ? progress[found.id] : 1;
    return Object.freeze({
      chapterId: found.id,
      title: found.title,
      status: value
    });
  }

  return Object.freeze({
    STATE_LABELS: STATE_LABELS,
    recentEvidenceFor: recentEvidenceFor,
    reviewItemFor: reviewItemFor,
    knowledgeState: knowledgeState,
    courseStates: courseStates,
    summary: summary,
    nextSuggestion: nextSuggestion,
    chapterHint: chapterHint
  });
});
