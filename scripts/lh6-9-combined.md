# Likutay Halachos volumes 6–9: combined Reader

Base: `d91b6df79c10afe13dddd10987bd1aa3b7bebff1`. Source receipts and lane-specific replay: [Volumes 6–7](lh06-07-reader.md) (`318e374a8bf94853fec0507db0986c8a942956b5`), [Volumes 8–9](lh89-reader-handoff.md) (`4a1bcab7199e36ce517b837b37f9c96eac1a09b5`). Both are preserved as authored. This integration owns only Part 2 `/1`–`/37`: volume endpoints are `/8`, `/18`, `/28`, and `/37`. The online Reader does not import print indices; its numeric navigation, publication references, and search indexes are independent.

## Earlier summaries

`src/data/lh6-9-earlier-summaries.json` contains editorial material, not source teaching. The generic Reader summary index at the base had no Part 2 rows. An earlier importer had embedded summary material (sometimes split or on an unrelated chapter) in legacy English body rows, so those rows establish historical presence but not ownership. The witnesses are the original translator HTMLs under `Documents/Translations/Likutay Halachos/Likutay Halachos - Orach Chaim - 2`. Read the `ts`, `translator-summary` and `summary-box` blocks and the separately marked inline underlying-teaching summary in `255`, with owner determined by subject/section. Do not infer ownership from the old Reader number or import the next topic after the stated fence.

| Part 2 route | Earlier translator HTML file prefixes |
|---|---|
| 1–2 | `010` split by heading |
| 3 | `030`, `040`, `045` |
| 4–5 | `060`; `065` |
| 6 | `070`, `075` |
| 7 | `080`, `085`, `087` |
| 8 | `090`, `095`, `100`, `110`, `115`, `120`, `125`, `130` |
| 9–11 | `140` split by heading |
| 12 | `150`, `155` |
| 13 | `165`, `170`, `175`, `180` |
| 14–15 | `190` split by heading |
| 16 | `200` |
| 17 | `210`, `225`, `235` |
| 18 | `245` |
| 19–20 | `250` split by heading |
| 21 | `255`, `260` |
| 22 | `280` |
| 23–37 | No distinct earlier blocks; current source study aids remain on each route |

`087` repeats earlier teaching prose but has its own distinct summary; conserve only that summary here. `130` summarizes the embedded Fruit/Fragrance section in the longer source of `/2/8`, not its separately numbered later namesakes. The 41 groups retain 200 paragraphs or chart text lines, of which 173 match earlier Reader text after ignoring typography. The Reader and all four section formats keep this layer separate from the bilingual teaching and current aids. Search indexes only the current teaching. Old saved links and annotations remain in their isolated historical context; old blocks are not reassigned by copying that historical context.

## Verification

The lane tests above verify upstream source conservation and pinned history. To replay the combined artifact audit, generate both real search indexes and plain exports, then build the Astro routes and run `python scripts/test-lh6-9-combined.py <astro-dist> <builder-root>` with Beautiful Soup available. It checks all 37 active routes plus adjacent route `/2/38`, reference labels, ordered study aids, local image files, earlier summary text and links, both language search bodies/UTF-16 destinations, the four section formats, and legacy annotation anchor isolation. `scripts/audit-reader-search-coverage.py` checks postings independently.
