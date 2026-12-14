/* AI Study Buddy. V2 textbook image helpers.
   Pure functions only: markdown image reference parsing, stable IDs, record
   validation and size limits. Rendering and IndexedDB stay in index.html. */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.BookImages = factory();
})(typeof globalThis === 'object' ? globalThis : this, function () {
  'use strict';

  const MIME_BY_EXT = Object.freeze({
    png: 'image/png',
    jpg: 'image/jpeg',
    jpeg: 'image/jpeg',
    webp: 'image/webp',
    gif: 'image/gif',
    svg: 'image/svg+xml'
  });
  const SUPPORTED_MIME = new Set(Object.values(MIME_BY_EXT));
  const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
  const MAX_BOOK_BYTES = 10 * 1024 * 1024;
  const MAX_TOTAL_BYTES = 20 * 1024 * 1024;
  const MAX_CAPTION = 200;
  const MAX_SOURCE = 300;
  const MAX_FILE = 200;

  function text(value, limit) {
    return String(value === undefined || value === null ? '' : value).trim().slice(0, limit);
  }

  function normalizeMime(mime) {
    const value = text(mime, 60).toLowerCase();
    return value === 'image/jpg' ? 'image/jpeg' : value;
  }

  function normalizeSource(source) {
    let value = String(source === undefined || source === null ? '' : source).trim();
    if (value.charAt(0) === '<' && value.charAt(value.length - 1) === '>') {
      value = value.slice(1, -1);
    }
    try { value = decodeURIComponent(value); } catch (_) { /* keep raw text */ }
    value = value.replace(/\\/g, '/');
    const hash = value.indexOf('#');
    if (hash >= 0) value = value.slice(0, hash);
    const query = value.indexOf('?');
    if (query >= 0) value = value.slice(0, query);
    value = value.replace(/^\.\//, '').replace(/^\/+/, '').replace(/\/{2,}/g, '/');
    return value.slice(0, MAX_SOURCE);
  }

  function refKind(source) {
    const value = String(source === undefined || source === null ? '' : source).trim();
    if (/^data:/i.test(value)) return 'data';
    if (/^(?:https?:)?\/\//i.test(value)) return 'remote';
    /* A Windows drive path is not a URL scheme. */
    if (/^[a-z][a-z0-9+.-]*:/i.test(value) && !/^[a-z]:[\\/]/i.test(value)) return 'external';
    return 'local';
  }

  function isSupportedImageName(name) {
    const match = /\.([a-z0-9]+)$/i.exec(String(name || ''));
    return !!match && !!MIME_BY_EXT[match[1].toLowerCase()];
  }

  function mimeForName(name) {
    const match = /\.([a-z0-9]+)$/i.exec(String(name || ''));
    return match ? (MIME_BY_EXT[match[1].toLowerCase()] || '') : '';
  }

  /* Mask fenced code blocks without changing string length, so match indexes
     still point at the original markdown. */
  function maskFences(source) {
    const lines = String(source).split('\n');
    const out = [];
    let fence = '';
    for (const line of lines) {
      const match = /^ {0,3}(`{3,}|~{3,})/.exec(line);
      if (match) {
        if (!fence) fence = match[1].charAt(0);
        else if (match[1].charAt(0) === fence) fence = '';
        out.push(' '.repeat(line.length));
        continue;
      }
      out.push(fence ? ' '.repeat(line.length) : line);
    }
    return out.join('\n');
  }

  const IMAGE_REF = /!\[([^\]\n]*)\]\(\s*(?:<([^>\n]*)>|((?:[^()\s]|\([^()\n]*\))+))(?:\s+(?:"([^"\n]*)"|'([^'\n]*)'|\(([^)\n]*)\)))?\s*\)/g;

  function parseRefs(markdown) {
    const source = String(markdown === undefined || markdown === null ? '' : markdown);
    const masked = maskFences(source);
    const refs = [];
    let match;
    IMAGE_REF.lastIndex = 0;
    while ((match = IMAGE_REF.exec(masked))) {
      if (match.index > 0 && masked.charAt(match.index - 1) === '\\') continue;
      const rawSource = match[2] || match[3] || '';
      if (!rawSource || rawSource.charAt(0) === '#') continue;
      const ref = {
        start: match.index,
        end: match.index + match[0].length,
        raw: source.slice(match.index, match.index + match[0].length),
        alt: match[1] || '',
        source: rawSource,
        title: match[4] || match[5] || match[6] || ''
      };
      ref.normalized = normalizeSource(rawSource);
      ref.kind = refKind(rawSource);
      if (ref.normalized) refs.push(ref);
    }
    return refs;
  }

  function replaceRefs(markdown, replacer) {
    const source = String(markdown === undefined || markdown === null ? '' : markdown);
    const refs = parseRefs(source);
    if (!refs.length) return source;
    let out = '';
    let at = 0;
    refs.forEach(function (ref, index) {
      out += source.slice(at, ref.start);
      const replacement = replacer(ref, index);
      out += replacement === undefined || replacement === null ? ref.raw : String(replacement);
      at = ref.end;
    });
    return out + source.slice(at);
  }

  function hash32(value, seed) {
    let hash = seed >>> 0;
    const input = String(value);
    for (let i = 0; i < input.length; i++) {
      hash ^= input.charCodeAt(i);
      hash = Math.imul(hash, 16777619) >>> 0;
    }
    return hash >>> 0;
  }

  function imageId(file, source) {
    const key = text(file, MAX_FILE) + '\n' + normalizeSource(source);
    return 'gx-img-' + hash32(key, 2166136261).toString(36)
      + '-' + hash32(key, 2246822519).toString(36);
  }

  function captionOf(ref) {
    const caption = text(ref && ref.alt, MAX_CAPTION);
    if (caption) return caption;
    const normalized = normalizeSource(ref && ref.source);
    const base = normalized.split('/').pop() || '';
    return text(base.replace(/\.[a-z0-9]+$/i, ''), MAX_CAPTION);
  }

  function dataUrlInfo(value) {
    if (typeof value !== 'string') return null;
    const match = /^data:(image\/(?:png|jpeg|jpg|webp|gif|svg\+xml));base64,([A-Za-z0-9+/]*={0,2})$/i.exec(value);
    if (!match || match[2].length % 4 === 1) return null;
    const padding = (match[2].match(/=+$/) || [''])[0].length;
    const bytes = Math.max(0, Math.floor(match[2].length * 3 / 4) - padding);
    return { mime: normalizeMime(match[1]), bytes: bytes };
  }

  function makeRecord(input) {
    const record = {
      id: text(input && input.id, 120),
      file: text(input && input.file, MAX_FILE),
      source: normalizeSource(input && input.source),
      chapterId: text(input && input.chapterId, 300),
      caption: text(input && input.caption, MAX_CAPTION),
      mime: normalizeMime(input && input.mime),
      width: input && Number.isInteger(input.width) && input.width > 0 ? input.width : null,
      height: input && Number.isInteger(input.height) && input.height > 0 ? input.height : null,
      data: typeof (input && input.data) === 'string' ? input.data : '',
      createdAt: text(input && input.createdAt, 40)
    };
    return record;
  }

  function validateRecord(value) {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      return { ok: false, error: 'invalid_record' };
    }
    const id = text(value.id, 120);
    const file = text(value.file, MAX_FILE);
    const source = normalizeSource(value.source);
    const chapterId = text(value.chapterId, 300);
    const caption = text(value.caption, MAX_CAPTION);
    const mime = normalizeMime(value.mime);
    const info = dataUrlInfo(value.data);
    if (!id) return { ok: false, error: 'invalid_id' };
    if (!file) return { ok: false, error: 'invalid_file' };
    if (!source) return { ok: false, error: 'invalid_source' };
    if (!SUPPORTED_MIME.has(mime)) return { ok: false, error: 'unsupported_mime' };
    if (!info) return { ok: false, error: 'invalid_data_url' };
    if (info.mime !== mime) return { ok: false, error: 'mime_mismatch' };
    if (info.bytes > MAX_IMAGE_BYTES) return { ok: false, error: 'image_too_large' };
    const width = value.width === null || value.width === undefined ? null : value.width;
    const height = value.height === null || value.height === undefined ? null : value.height;
    if (width !== null && (!Number.isInteger(width) || width <= 0)) return { ok: false, error: 'invalid_width' };
    if (height !== null && (!Number.isInteger(height) || height <= 0)) return { ok: false, error: 'invalid_height' };
    const createdAt = text(value.createdAt, 40);
    if (!createdAt || Number.isNaN(Date.parse(createdAt))) return { ok: false, error: 'invalid_created_at' };
    if (chapterId && !chapterId.startsWith(file + '#')) return { ok: false, error: 'chapter_id_mismatch' };
    return {
      ok: true,
      bytes: info.bytes,
      record: {
        id: id, file: file, source: source, chapterId: chapterId,
        caption: caption, mime: mime, width: width, height: height,
        data: value.data, createdAt: createdAt
      }
    };
  }

  function manifestLine(record, chapterTitle) {
    if (!record) return '';
    const caption = text(record.caption, MAX_CAPTION)
      || text(normalizeSource(record.source).split('/').pop(), MAX_CAPTION);
    return text(record.id, 120) + ' · ' + caption
      + (chapterTitle ? ' · ' + text(chapterTitle, 120) : '');
  }

  return Object.freeze({
    MIME_BY_EXT: MIME_BY_EXT,
    SUPPORTED_MIME: SUPPORTED_MIME,
    MAX_IMAGE_BYTES: MAX_IMAGE_BYTES,
    MAX_BOOK_BYTES: MAX_BOOK_BYTES,
    MAX_TOTAL_BYTES: MAX_TOTAL_BYTES,
    MAX_CAPTION: MAX_CAPTION,
    MAX_SOURCE: MAX_SOURCE,
    MAX_FILE: MAX_FILE,
    normalizeMime: normalizeMime,
    normalizeSource: normalizeSource,
    refKind: refKind,
    isSupportedImageName: isSupportedImageName,
    mimeForName: mimeForName,
    parseRefs: parseRefs,
    replaceRefs: replaceRefs,
    imageId: imageId,
    captionOf: captionOf,
    dataUrlInfo: dataUrlInfo,
    makeRecord: makeRecord,
    validateRecord: validateRecord,
    manifestLine: manifestLine
  });
});
