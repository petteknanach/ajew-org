import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createHash } from 'node:crypto';
const root = new URL('../', import.meta.url);
const read = path => fs.readFileSync(new URL(path, root));
const json = path => JSON.parse(read(path));

export function originalLHArtifact(path) {
  let bytes = read(path);
  if (path === 'public/reader/likutay-halachos/part-1/index.json') {
    // fc873ce706 and 7009382ad4 changed only Volume 1 paragraph counts.
    // Pin the successor, verify the counts and reverse them for the original hash.
    assert.equal(createHash('sha256').update(bytes).digest('hex'),
      '03ad6cc0f6c20a0f7c486ddeaf776e449430e5262037376a97f055c50b78d627');
    const index = JSON.parse(bytes);
    for (const [number, before] of [[2,22],[3,7],[4,12],[5,42],[6,22],[7,12],[8,46],
      [9,43],[10,66],[11,10],[12,27],[13,96],[15,73],[17,27]]) {
      const row = index.torahs[number - 1];
      assert.equal(row.number, number);
      assert.equal(row.paragraphs, json(`public/reader/likutay-halachos/part-1/halacha-${number}.json`).segments.length);
      row.paragraphs = before;
    }
    bytes = Buffer.from(JSON.stringify(index, null, 2) + (bytes.at(-1) === 10 ? '\n' : ''));
  }
  return bytes;
}
