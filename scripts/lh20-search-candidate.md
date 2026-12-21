# Bind Volume 20 to Search

Start from the combined checkout with the approved `src/data/lh20-reader.json`, its Reader routes, and the original numeric route carriers in `public/reader/likutay-halachos/part-4/`. The search-only candidate leaves `src/data/lh20-search-binding.json` as `{}`; that is valid only before the projection exists. No ordinary build regenerates or relaxes the binding.

Set `PROJECTION_PIN` and `EDITION_PIN` to the independently approved SHA-256s, not values silently inferred during a build. From the combined checkout:

```sh
binding=$(mktemp "${TMPDIR:-/tmp}/lh20-search-binding.XXXXXX")
python scripts/lh20_search.py \
  --projection-sha256 "$PROJECTION_PIN" --edition-sha256 "$EDITION_PIN" \
  --references 100-547 \
  --route 19=YD1-H020 --route 20=YD1-H021 --route 21=YD1-H022 \
  --route animal-signs-2=YD1-H023 \
  --route 22=YD1-H024 --route 23=YD1-H024-products \
  --route 24=YD1-H025 --route 25=YD1-H027 --route 26=YD1-H028 \
  --route 27=YD1-H029 --route 28=YD1-H030 --route 29=YD1-H031 \
  --route 30=YD1-H032 --route 31=YD1-H033 --route 32=YD1-H034 \
  --route 33=YD1-H035 --route 34=YD1-H036 > "$binding" && \
  mv "$binding" src/data/lh20-search-binding.json
```

The standalone teaching is additional; it does not replace any of the 604 numeric Likutay Halachos documents. `/4/22` and `/4/23` share a publication chapter but have distinct source-owned rows; the standalone teaching falls between `/4/21` and `/4/22` in source order. A numeric document retains its earlier Hebrew label for title lookup only; prior prose, study aids, editorial notes, diagrams, and signoff are not promoted into the new teaching index.

Run `python scripts/test-lh20-search.py --source-root "$PWD" --fixture "$FIXTURE"` with an empty fixture path to replay the approved binding and compare genuine old and current writers. Or pass both `--projection-sha256` and `--edition-sha256` to validate available Reader bytes into the private fixture without changing the checkout. Run the usual light/shard/index builds and coverage/regression guards on the combined checkout. With the combined Astro app serving locally, `LH20_FIXTURE="$FIXTURE" SEARCH_ORIGIN=http://127.0.0.1:48320 PLAYWRIGHT_MODULE=/path/to/playwright-core/index.mjs node scripts/test-lh20-search-browser.mjs` exercises the actual Search-to-Reader links and mixed cache refusals.
