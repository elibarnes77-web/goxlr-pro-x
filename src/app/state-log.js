'use strict';

function createStateLog(log) {
  let last = '';
  return function note(key, message) {
    const next = String(key);
    if (next === last) return false;
    last = next;
    log(message || next);
    return true;
  };
}

module.exports = { createStateLog };
