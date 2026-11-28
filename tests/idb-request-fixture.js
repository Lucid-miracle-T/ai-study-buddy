/* The small legacy stores finish transactions on a timer. Deliver getAll
 * before that timer so code can queue further requests in the transaction. */
function getAll(records) {
  const request = { result: [...records.values()] };
  queueMicrotask(() => request.onsuccess?.());
  return request;
}

function add(records, row) {
  if (records.has(row.id)) throw new Error('Duplicate IndexedDB key ' + row.id);
  records.set(row.id, row);
  return {};
}

module.exports = { getAll, add };
