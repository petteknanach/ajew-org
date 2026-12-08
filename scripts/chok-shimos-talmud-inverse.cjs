'use strict';
// QA-only outer inverse. Unrecognized paths/bodies are never projected.
const assert = require('node:assert/strict');
const {readFileSync} = require('node:fs');
const {join} = require('node:path');
const {createHash} = require('node:crypto');
const sha = b => createHash('sha256').update(b).digest('hex');
const targets = ['public/chok.js', 'src/pages/reader/chok.astro'];
let admitted;
function rowFor(relative) {
  if (!targets.includes(relative)) return undefined;
  if (!admitted) {
    const raw = readFileSync(join(__dirname, 'chok-shimos-talmud-delta.json'));
    assert.equal(sha(raw), '11e33ab28f01e4564fde8a1a3fd1e8d16bc10e15f10c15474f732b29610a123b', 'SHIMOS_TALMUD_DELTA_PIN');
    const bank = JSON.parse(raw);
    assert.equal(bank.schema, 'chok-shimos-talmud-literal-inverse-v1');
    assert.deepEqual(Object.keys(bank.paths), targets);
    admitted = bank.paths;
  }
  return admitted[relative];
}
function accepts(row, bytes) {
  return row && Buffer.isBuffer(bytes) && bytes.length === row.afterBytes && sha(bytes) === row.afterSHA256;
}
function invert(relative, row, bytes) {
  let limit = bytes.length;
  for (const [offset, after, before] of row.operations) {
    const span = Buffer.from(after);
    assert(Number.isSafeInteger(offset) && offset >= 0 && offset + span.length <= limit, 'SHIMOS_TALMUD_INVERSE_OFFSET:' + relative);
    assert(bytes.subarray(offset, offset + span.length).equals(span), 'SHIMOS_TALMUD_INVERSE_SPAN:' + relative);
    bytes = Buffer.concat([bytes.subarray(0, offset), Buffer.from(before), bytes.subarray(offset + span.length)]);
    limit = offset;
  }
  assert.equal(bytes.length, row.beforeBytes, 'SHIMOS_TALMUD_PARENT_LENGTH:' + relative);
  assert.equal(sha(bytes), row.beforeSHA256, 'SHIMOS_TALMUD_PARENT_PIN:' + relative);
  return bytes;
}
function restore(relative, bytes) {
  const row = rowFor(relative);
  return accepts(row, bytes) ? invert(relative, row, bytes) : bytes;
}
function requireCurrent(relative, bytes) {
  const row = rowFor(relative);
  assert(accepts(row, bytes), 'SHIMOS_TALMUD_REQUIRED_CURRENT:' + relative);
  return invert(relative, row, bytes);
}
module.exports = {restore, requireCurrent};
