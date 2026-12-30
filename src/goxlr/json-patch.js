'use strict';

function decode(token) {
  return String(token).replace(/~1/g, '/').replace(/~0/g, '~');
}

function parts(path) {
  if (!path || path === '/') return [];
  return path.split('/').slice(1).map(decode);
}

function parentOf(root, path) {
  const keys = parts(path);
  if (!keys.length) return { parent: null, key: null };
  let parent = root;
  for (let i = 0; i < keys.length - 1; i += 1) {
    if (parent == null) return { parent: null, key: null };
    parent = parent[keys[i]];
  }
  return { parent, key: keys[keys.length - 1] };
}

function applyPatch(document, patch) {
  const next = document;
  for (const op of patch || []) {
    if (!op || !op.op) continue;
    if ((op.op === 'replace' || op.op === 'add') && (op.path === '' || op.path === '/')) {
      if (op.value && typeof op.value === 'object') {
        for (const key of Object.keys(next)) delete next[key];
        Object.assign(next, op.value);
      }
      continue;
    }
    if (op.op === 'replace' || op.op === 'add') {
      const { parent, key } = parentOf(next, op.path);
      if (parent == null || key == null) continue;
      if (Array.isArray(parent) && key !== '-') parent[Number(key)] = op.value;
      else parent[key] = op.value;
    } else if (op.op === 'remove') {
      const { parent, key } = parentOf(next, op.path);
      if (parent == null || key == null) continue;
      if (Array.isArray(parent)) parent.splice(Number(key), 1);
      else delete parent[key];
    }
  }
  return next;
}

module.exports = { applyPatch };
