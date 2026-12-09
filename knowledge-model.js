/* AI Study Buddy. Static knowledge model: Subject -> Course -> KnowledgeNode.
   See LICENSE for terms. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  root.KnowledgeModel = api;
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';

  const VERSION = 'knowledge-model-v1';
  const NODE_TYPES = Object.freeze(['concept', 'procedure']);
  const ASSESSMENT_TYPES = Object.freeze(['quantitative', 'qualitative']);
  const ITEM_TYPES = Object.freeze(['mcq', 'numeric', 'symbolic', 'free_response']);
  const VERIFICATIONS = Object.freeze(['deterministic', 'model', 'none']);

  function fail(code, message) {
    const e = new Error(message);
    e.code = code;
    return e;
  }
  function obj(value, name) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw fail('invalid_' + name, name + ' 必须是对象');
    return value;
  }
  function str(value, name) {
    if (typeof value !== 'string' || !value.trim()) throw fail('invalid_' + name, name + ' 必须是非空字符串');
    return value;
  }
  function optStr(value, name) {
    if (value === undefined || value === null || value === '') return '';
    return str(value, name);
  }
  function num(value, name, min, max) {
    if (typeof value !== 'number' || !Number.isFinite(value)) throw fail('invalid_' + name, name + ' 必须是数字');
    if (min !== undefined && value < min) throw fail('invalid_' + name, name + ' 太小');
    if (max !== undefined && value > max) throw fail('invalid_' + name, name + ' 太大');
    return value;
  }
  function oneOf(value, allowed, name) {
    if (allowed.indexOf(value) < 0) throw fail('invalid_' + name, name + ' 只能是 ' + allowed.join(' / '));
    return value;
  }
  function arrStr(value, name, min) {
    if (value === undefined) value = [];
    if (!Array.isArray(value) || value.some(v => typeof v !== 'string' || !v.trim())) {
      throw fail('invalid_' + name, name + ' 必须是非空字符串数组');
    }
    if (min !== undefined && value.length < min) throw fail('invalid_' + name, name + ' 至少 ' + min + ' 项');
    return value.slice();
  }

  function validateCourse(input) {
    const o = obj(input, 'course');
    return Object.freeze({
      id: str(o.id, 'course_id'),
      name: str(o.name, 'course_name'),
      description: str(o.description, 'course_description'),
      node_file: str(o.node_file, 'node_file')
    });
  }

  function validateSubject(input) {
    const o = obj(input, 'subject');
    if (o.version !== 1) throw fail('unsupported_version', 'Subject 只支持 version 1');
    const courses = Array.isArray(o.courses) ? o.courses.map(validateCourse) : [];
    if (!courses.length) throw fail('missing_courses', 'Subject 至少需要一个 Course');
    const seen = new Set();
    courses.forEach(course => {
      if (seen.has(course.id)) throw fail('duplicate_course', 'Course ID 重复：' + course.id);
      seen.add(course.id);
    });
    return Object.freeze({
      version: 1,
      id: str(o.id, 'subject_id'),
      name: str(o.name, 'subject_name'),
      stage: str(o.stage, 'stage'),
      grade: str(o.grade, 'grade'),
      curriculum: str(o.curriculum, 'curriculum'),
      textbook: str(o.textbook, 'textbook'),
      courses: Object.freeze(courses),
      unsupported_topics: Object.freeze(arrStr(o.unsupported_topics, 'unsupported_topics')),
      license: str(o.license, 'license'),
      created_at: str(o.created_at, 'created_at')
    });
  }

  function validateNode(input) {
    const o = obj(input, 'node');
    const id = str(o.id, 'node_id');
    if (!/^[A-Z]{2,10}-[A-Z]{2,10}-\d{2}$/.test(id)) {
      throw fail('invalid_node_id', '节点 ID 必须像 CAL-INT-01 / LIN-SYS-01：' + id);
    }
    const prerequisiteIds = arrStr(o.prerequisite_ids, 'prerequisite_ids');
    if (prerequisiteIds.indexOf(id) >= 0) throw fail('self_prerequisite', '节点不能依赖自己：' + id);
    const mapping = obj(o.textbook_mapping, 'textbook_mapping');
    return Object.freeze({
      id: id,
      course_id: str(o.course_id, 'course_id'),
      name: str(o.name, 'node_name'),
      type: oneOf(o.type, NODE_TYPES, 'node_type'),
      module: str(o.module, 'module'),
      prerequisite_ids: Object.freeze(prerequisiteIds),
      external_prerequisites: Object.freeze(arrStr(o.external_prerequisites, 'external_prerequisites')),
      learning_objective: str(o.learning_objective, 'learning_objective'),
      assessment_type: oneOf(o.assessment_type, ASSESSMENT_TYPES, 'assessment_type'),
      source_refs: Object.freeze(arrStr(o.source_refs, 'source_refs', 1)),
      textbook_mapping: Object.freeze({
        chapter: str(mapping.chapter, 'textbook_chapter'),
        section: str(mapping.section, 'textbook_section')
      }),
      difficulty: num(o.difficulty, 'difficulty', 1, 3),
      tags: Object.freeze(arrStr(o.tags, 'tags'))
    });
  }

  function validateItem(input) {
    const o = obj(input, 'item');
    const type = oneOf(o.type, ITEM_TYPES, 'item_type');
    const verification = oneOf(o.verification, VERIFICATIONS, 'verification');
    const options = arrStr(o.options, 'options');
    if (type === 'mcq' && options.length < 2) throw fail('invalid_options', '选择题至少两个选项');
    const expected = optStr(o.expected_answer, 'expected_answer');
    if (verification === 'deterministic' && !expected) {
      throw fail('missing_answer', '确定性判分题必须有 expected_answer：' + o.id);
    }
    return Object.freeze({
      id: str(o.id, 'item_id'),
      course_id: str(o.course_id, 'course_id'),
      node_id: str(o.node_id, 'node_id'),
      type: type,
      prompt: str(o.prompt, 'prompt'),
      options: Object.freeze(options),
      expected_answer: expected,
      rubric: optStr(o.rubric, 'rubric'),
      difficulty: num(o.difficulty, 'difficulty', 1, 3),
      source: str(o.source, 'source'),
      license: str(o.license, 'license'),
      verification: verification
    });
  }

  function validateDiagnostic(input) {
    const o = obj(input, 'diagnostic');
    const type = oneOf(o.type, ITEM_TYPES, 'diagnostic_type');
    const options = arrStr(o.options, 'options');
    if (type === 'mcq' && options.length < 2) throw fail('invalid_options', '诊断选择题至少两个选项');
    if (o.verification !== 'deterministic') {
      throw fail('invalid_verification', '诊断题必须能确定性判分：' + o.id);
    }
    const expected = str(o.expected_answer, 'expected_answer');
    if (type === 'mcq' && options.indexOf(expected) < 0) {
      throw fail('invalid_answer', '诊断选择题答案必须是选项之一：' + o.id);
    }
    if (type === 'numeric' && !/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:\s*\/\s*[+-]?(?:\d+(?:\.\d*)?|\.\d+))?$/.test(expected.trim())) {
      throw fail('invalid_answer', '诊断数值题答案无法解析：' + o.id);
    }
    return Object.freeze({
      id: str(o.id, 'diagnostic_id'),
      course_id: str(o.course_id, 'course_id'),
      prerequisite: str(o.prerequisite, 'prerequisite'),
      type: type,
      prompt: str(o.prompt, 'prompt'),
      options: Object.freeze(options),
      expected_answer: expected,
      rubric: optStr(o.rubric, 'rubric'),
      difficulty: num(o.difficulty, 'difficulty', 1, 3),
      source: str(o.source, 'source'),
      license: str(o.license, 'license'),
      verification: 'deterministic'
    });
  }

  function topoSort(nodes) {
    const byId = {};
    const indegree = {};
    const children = {};
    nodes.forEach(node => {
      byId[node.id] = node;
      indegree[node.id] = 0;
      children[node.id] = [];
    });
    nodes.forEach(node => {
      node.prerequisite_ids.forEach(pid => {
        if (!byId[pid]) throw fail('missing_prerequisite', node.id + ' 依赖不存在的节点：' + pid);
        indegree[node.id] += 1;
        children[pid].push(node.id);
      });
    });
    const queue = nodes.filter(node => indegree[node.id] === 0).map(node => node.id).sort();
    const order = [];
    while (queue.length) {
      const id = queue.shift();
      order.push(id);
      children[id].slice().sort().forEach(next => {
        indegree[next] -= 1;
        if (indegree[next] === 0) {
          queue.push(next);
          queue.sort();
        }
      });
    }
    if (order.length !== nodes.length) throw fail('cycle', '前置关系成环：' + nodes.map(n => n.id).join(', '));
    return order;
  }

  function createModel(subjectInput, nodesByCourse, itemsInput, diagnosticsInput) {
    const subject = validateSubject(subjectInput);
    const courses = {};
    const allNodes = [];
    const byId = {};
    subject.courses.forEach(course => {
      const raw = nodesByCourse && nodesByCourse[course.id];
      if (!Array.isArray(raw) || !raw.length) throw fail('missing_nodes', 'Course 没有节点：' + course.id);
      const nodes = raw.map(validateNode);
      const ownIds = new Set();
      nodes.forEach(node => {
        if (node.course_id !== course.id) {
          throw fail('course_mismatch', node.id + ' 的 course_id 必须是 ' + course.id);
        }
        if (ownIds.has(node.id)) throw fail('duplicate_node', '节点 ID 重复：' + node.id);
        ownIds.add(node.id);
      });
      const order = topoSort(nodes);
      nodes.forEach(node => {
        if (byId[node.id]) throw fail('duplicate_node', '节点 ID 重复：' + node.id);
        byId[node.id] = node;
        allNodes.push(node);
      });
      courses[course.id] = Object.freeze({
        id: course.id,
        name: course.name,
        description: course.description,
        node_file: course.node_file,
        nodes: Object.freeze(nodes),
        topoOrder: Object.freeze(order)
      });
    });

    const rawItems = Array.isArray(itemsInput) ? itemsInput : (itemsInput && itemsInput.items) || [];
    const items = rawItems.map(validateItem);
    const itemIds = new Set();
    const itemsByNode = {};
    items.forEach(item => {
      if (itemIds.has(item.id)) throw fail('duplicate_item', '题目 ID 重复：' + item.id);
      itemIds.add(item.id);
      const node = byId[item.node_id];
      if (!node) throw fail('missing_node', item.id + ' 引用了不存在的节点：' + item.node_id);
      if (item.course_id !== node.course_id) throw fail('course_mismatch', item.id + ' 的 course_id 与节点不一致');
      if (!itemsByNode[node.id]) itemsByNode[node.id] = [];
      itemsByNode[node.id].push(item);
    });

    const hasDiagnostics = diagnosticsInput !== undefined && diagnosticsInput !== null;
    const rawDiagnostics = Array.isArray(diagnosticsInput)
      ? diagnosticsInput
      : (diagnosticsInput && diagnosticsInput.items) || [];
    const diagnostics = rawDiagnostics.map(validateDiagnostic);
    const diagnosticIds = new Set();
    const diagnosticsByPrereq = {};
    diagnostics.forEach(diagnostic => {
      if (diagnosticIds.has(diagnostic.id)) {
        throw fail('duplicate_diagnostic', '诊断题 ID 重复：' + diagnostic.id);
      }
      diagnosticIds.add(diagnostic.id);
      const course = courses[diagnostic.course_id];
      if (!course) throw fail('missing_course', '诊断题引用了不存在的课程：' + diagnostic.course_id);
      const prerequisites = new Set();
      course.nodes.forEach(node => node.external_prerequisites.forEach(p => prerequisites.add(p)));
      if (!prerequisites.has(diagnostic.prerequisite)) {
        throw fail('unknown_prerequisite', diagnostic.id + ' 的前置不在节点中：' + diagnostic.prerequisite);
      }
      if (!diagnosticsByPrereq[diagnostic.course_id]) diagnosticsByPrereq[diagnostic.course_id] = {};
      if (!diagnosticsByPrereq[diagnostic.course_id][diagnostic.prerequisite]) {
        diagnosticsByPrereq[diagnostic.course_id][diagnostic.prerequisite] = [];
      }
      diagnosticsByPrereq[diagnostic.course_id][diagnostic.prerequisite].push(diagnostic);
    });
    if (hasDiagnostics) {
      Object.keys(courses).forEach(courseId => {
        const prerequisites = new Set();
        courses[courseId].nodes.forEach(node => node.external_prerequisites.forEach(p => prerequisites.add(p)));
        prerequisites.forEach(prerequisite => {
          if (!diagnosticsByPrereq[courseId] || !diagnosticsByPrereq[courseId][prerequisite]) {
            throw fail('missing_diagnostic', '外部前置没有诊断题：' + courseId + ' / ' + prerequisite);
          }
        });
      });
    }

    return Object.freeze({
      version: VERSION,
      subject: subject,
      courses: Object.freeze(courses),
      nodes: Object.freeze(allNodes),
      items: Object.freeze(items),
      diagnostics: Object.freeze(diagnostics),
      diagnosticsByPrereq: Object.freeze(diagnosticsByPrereq),
      byId: Object.freeze(byId),
      itemsByNode: Object.freeze(itemsByNode),
      unsupportedTopics: subject.unsupported_topics
    });
  }

  return Object.freeze({
    VERSION: VERSION,
    NODE_TYPES: NODE_TYPES,
    ASSESSMENT_TYPES: ASSESSMENT_TYPES,
    ITEM_TYPES: ITEM_TYPES,
    VERIFICATIONS: VERIFICATIONS,
    validateCourse: validateCourse,
    validateSubject: validateSubject,
    validateNode: validateNode,
    validateItem: validateItem,
    validateDiagnostic: validateDiagnostic,
    createModel: createModel
  });
});
