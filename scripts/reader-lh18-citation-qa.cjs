'use strict';
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');

const selector = '.lh18-reader[data-lh-publication]';
const initializer = `  const lh18 = document.querySelector('${selector}');`;

// Reuse the actual closure initializer in the VM slice. The historical runtime
// operand predates this binding; leave its original scope alone.
function createCitationContext(source, edition = null) {
  const ctx = vm.createContext({});
  if (!source.includes(initializer)) return ctx;
  assert.equal(source.split(initializer).length, 2, 'LH18 citation initializer is unique');
  ctx.document = { querySelector(actual) {
    assert.equal(actual, selector);
    return edition;
  } };
  vm.runInContext(initializer, ctx);
  delete ctx.document;
  return ctx;
}

const sha = bytes => createHash('sha256').update(bytes).digest('hex');

// Undo only the already-reviewed Volume 18 edits before historical comparison.
// This is never the source used for the live-behavior VM tests.
function beforeLh18Reader(relative, bytes) {
  if (relative !== 'public/reader-script.js' &&
      relative !== 'src/pages/reader/likutay-halachos/[part]/[torah].astro') return bytes;
  const raw = fs.readFileSync(path.join(__dirname, 'fixtures/reader-lh18-citation-delta.json'));
  assert.equal(sha(raw), '587ce5f9f30069bcc86afc7ccc89f60aff50bbf870fb872ebbae32aaa3cd1f73', 'LH18_CITATION_DELTA_PIN');
  const row = JSON.parse(raw).paths[relative];
  if (sha(bytes) !== row.afterSHA256) return bytes;
  const lines = bytes.toString('utf8').split('\n');
  for (const [start, after, before] of row.edits.slice().reverse()) {
    assert.deepEqual(lines.slice(start, start + after.length), after, 'LH18_CITATION_EXACT_HUNK');
    lines.splice(start, after.length, ...before);
  }
  const before = Buffer.from(lines.join('\n'));
  assert.equal(sha(before), row.beforeSHA256, 'LH18_CITATION_WHOLE_INVERSE');
  return before;
}

module.exports = { createCitationContext, beforeLh18Reader };
