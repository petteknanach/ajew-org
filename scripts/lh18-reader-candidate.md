# Likutay Halachos Volume 18 — Reader candidate

Local candidate only, based on `858b76ef42e1dd921efa33d4e21ddb283f0072d5`. The accepted `edition.json` SHA-256 is `7509a25f56ab0450fc3f71e5d5f37dfac2d9cc2729b1d01e28f28a08dc206d32`. The projection is `src/data/lh18-reader.json`; the server rejects any mismatched projection or earlier numeric-route input. The archive pins are checked by the pinned extraction verifier, and the projection carries them without local input paths.

## Placement and scope

- `/reader/likutay-halachos/3/66`–`/3/80`: Hoshana Rabbah 1–2, Chanuka 1–6, Four Special Torah Readings, Purim 1–6. Each section keeps its earlier numeric `#seg-*` targets and note keys in an explicitly earlier context; current `#seg-v18-*` and source-reference anchors use disjoint identities. No old-to-new text equivalence is claimed. Purim 4 has [266] and its bookmarks but no fabricated item-2 heading.
- `/reader/likutay-halachos/volume-18/`: the full published-order catalogue, including direct links to all 15 chapter aids. The supplement introduction and its five readings (Likutay Tefilos I:14, Sichos HaRan 40, and Ebay HaNachal I:30, I:59, II:8) have independent attributed pages. Their original credits and carrier relationships stay separate; two English-only Sichos rows remain unpaired.
- The same edition namespace carries Tikun HaKlali (10 psalms, 164 Hebrew/transliteration/English triplets, with original preface and postscript), Short Prayer, Holy Yearning Soul Factory, Rabbi Nachman’s Personal Attention, and the six published indexes (Scripture, Likutay Moharan, other Breslov works, rabbinic works, prayer and liturgy, topics). None overwrites a different Reader work, the independent Tikun Reader, or `/chanuka`.
- All eight edition apparatus members have separate destinations: cover, original EPUB navigation, English and Hebrew front matter, English and Hebrew contents, and the two source-note collections. Notes, backlinks, source bookmarks and published index links are rebound to their own language/member address, not inferred from the numeric route. Exact external hrefs are conserved but not visited. All 4,279 EPUB physical blocks are represented; the 18 Hebrew middle markers split their carriers into display slices. Independent DOCX print-only folios and empty print layouts remain extraction evidence; they are not invented web paragraphs. The Kindle ornament, print signoff component and Petek facsimile are separate from the 30 original study diagrams.
- Numeric route 81 and all legacy teaching JSON, the part index bank, and the independent `/chanuka` corpus/route are unchanged. Legacy text selections stored only by pathname and text are shown read-only under earlier context, not repainted onto corrected text. The unscoped Reader v2 painter is not loaded on the 15 corrected routes; V18 uses the actual authenticated LH transport v2 for source Copy/Save and the same collection storage service.

## Reproduction

Run from the candidate repository root (`EXTRACTION` is the exact accepted extraction directory):

```sh
(cd "$EXTRACTION" && sha256sum -c SHA256SUMS && python3 verify-v18.py)
python3 scripts/lh18-reader.py "$EXTRACTION"
npm run verify:lh-publication-reader
node scripts/test-lh18-reader.mjs
```

For bounded real Astro SSR, start the installed Astro using the existing native MJS config, with isolated caches and telemetry disabled:

```sh
ASTRO_TELEMETRY_DISABLED=1 node --input-type=module -e '
import {dev} from "astro";
import config from "./astro.config.mjs";
const cache=process.env.TMPDIR+"/lh18-dev-cache";
await dev({...config,configFile:false,cacheDir:cache,
  server:{host:"127.0.0.1",port:48281},
  vite:{...config.vite,cacheDir:cache+"/vite",optimizeDeps:{noDiscovery:true,include:[]}}});'
```

From a second shell: `node scripts/test-lh18-reader.mjs http://127.0.0.1:48281`. This checks genuine responses for 40 edition pages, the ordered corpora, complete internal source-link graph, notes and downloaded diagram bytes, plus the actual collection serializer/loader in isolated memory. It does not require the ungenerated site-wide plain catalog. V18 deliberately does not advertise stale legacy plain files as the corrected edition.

## Before release

This is a local Reader composition, not a release-ready replacement of all consumers. Global search, plain/whole-book exports, in-page search and device speech/audio are not qualified against the rich V18 projection. The inferred old-text selection painter remains withheld; a new occurrence-bound text-highlight/Prayer UX, client language-mode/anchor interactions, Copy/Save UI, print and native image paint still need bounded review. SSR and the storage roundtrip are not that review. Parent owns the 81 duplicate, the independent `/chanuka` decision, any reuse of earlier-to-current navigation, and every integration/publication gate.
