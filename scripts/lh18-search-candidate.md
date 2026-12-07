# Volume 18 global search — bounded candidate proof

Private search-only successor to `8db60e0115f8ad6ea9bdbf1fc3fa36a9f0d05549`. It does not authorize publication, historic fragment migration, or plain exports. The Reader projection remains byte-identical: SHA-256 `68f44714b4c76cfc6992a2a1fa266a6a671b77fc98c20a2356fbbfa8f19aa554`.

## Search inventory and identities

- `/reader/likutay-halachos/3/66`–`/3/80`: one document per existing route. Only the 316 numbered teaching paragraphs ([1]–[160], [182]–[337]) and 142 source headings/item markers are searchable as its text. Both language bodies and UTF-16 locations are projected from the same ordered records. A numbered hit uses the real `#seg-v18-ref-N` DOM row, with separate `lh18-ref-N` source identity and printed `[N]` location. Structural rows have edition-specific DOM IDs but no paragraph number. Historical chapter labels are aliases; whole-label searches go to the chapter rather than guessing a paragraph from partial words.
- `/reader/likutay-halachos/3/81`: a distinct search document and pathname, explicitly titled **Purim VI — Earlier Reader text**; its three numeric targets `#seg-3`, `#seg-4`, `#seg-6` and bilingual body stay unchanged. `/3/80` is the current Purim VI. No old pathname, numeric fragment, note key, or stored state is remapped. In particular the Omer/barley collision at the former `/3/66#seg-4` is searchable under the correct `/3/80#seg-v18-ref-333` when searching the corrected body; the historical link still opens the original context.
- No separately owned V18 study aid or whole-volume apparatus is admitted to the teaching search catalog: 15 chapter-aid groups (378 blocks), 16 supplements (including the distinct credited prose for [161]–[181], devotional material and six indexes), 8 ancillary routes, editorial note/marker text, and media remain Reader/catalogue content. No reviewed search-document/attribution contract was established for them. Independent `/chanuka/1/`–`/chanuka/6/` are not aliases or V18 corpus operands; their existing pages and fragments remain distinct.

The light writer refuses absent or changed edition/carrier bytes before writing. The shard writer requires exactly one fully matching light record for every scoped route in each language before resetting its outputs. The enhanced-search verifier checks the metadata and fetched doc's edition, numeric route, ID, labels, roster and bilingual ranges before showing a scoped result. This is scoped to these routes; no new behavior is applied to unrelated documents. Integrate the Reader, light assets, sharded assets and hydrated search page as one coherent release, not a mix of old and new files. A stale scoped hit is omitted; it must not fall back to an old numeric anchor on a corrected page.

## Reproduce without a full build

From the candidate worktree with existing Astro dependencies installed, run:

```sh
Q=$(mktemp -d "$TMPDIR/lh18-search-proof.XXXXXX")
export Q PYTHONDONTWRITEBYTECODE=1
python3 scripts/test-lh18-search.py --fixture "$Q/fixture"
python3 scripts/test-reader-search-coverage.py
python3 scripts/test-search-word-shards.py
```

The fixture uses Git bytes from the starting commit for the exact operands, runs both genuine builders (before and after) and the audit against 18 documents, and compares both language offsets against every source record. It checks that the Likutay Moharan and neighboring LH control documents are byte-equivalent and their memberships in the shared prefix/suffix, word, phrase and first/last-letter buckets unchanged. Expected: 461 bilingual locations, 316 numbered teaching rows, two byte-fixed controls, and 12 stale/incomplete/collision refusals without destroying previously accepted output. Gzip framing timestamps and shared buckets are not expected to be byte-identical as files.

For browser QA, start the genuine Astro dev server using the bounded recipe in `scripts/lh18-reader-candidate.md`. The sparse checkout needs the genuine generated `public/reader-plain/index.json` prerequisite for rendering the otherwise unmodified `/3/81` and the Reader legacy scripts for native navigation. The run used a temporary copy of an already-generated catalog from a local build, SHA-256 `3511b7fc4cd527a042b7bccf4e1616aac5dd28158e66db95d181f9d07218cfbf`; it did not rebuild or qualify its exports. Install Playwright Core in scratch rather than in the repository:

```sh
npm --prefix "$Q" install --no-audit --no-fund --ignore-scripts --no-package-lock playwright-core
LH18_FIXTURE="$Q/fixture" SEARCH_ORIGIN=http://127.0.0.1:48281 \
  PLAYWRIGHT_MODULE="$Q/node_modules/playwright-core/index.mjs" \
  SEARCH_EVIDENCE="$Q/evidence.json" node scripts/test-lh18-search-browser.mjs
node scripts/test-lh18-reader.mjs http://127.0.0.1:48281
```

Chromium drives the actual search page and clicks through to the actual Reader. The browser fetches fixture search assets from the two genuine builder outputs; optional external services are blocked. Passed: 33 HE/EN arrivals, old chapter-label routing, distinct results for `פורים ו`, five stale/malformed browser refusals, three representative historical fragments and all six independent festival pages at `#p-1`. The existing Reader proof also passed: 40 SSR pages and 111 earlier anchors. Seven existing Node search suites passed (185 tests). Another eight suites showed the identical 98 failures at baseline and candidate: their pre-existing VM shims omit `qualifiedSearchLocation`. With that already-imported production helper injected in scratch copies of the six affected shims, all 170 passed; no changes to those shared shims are part of this branch.

Not run: full corpus generation, deployed/cache-layer verification, native/mobile-client search, or export generation. A successful bounded search proof is not release approval.
