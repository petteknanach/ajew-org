# Volume 20 plain exports

Integrate `src/data/lh20-plain-exports.json` together with the exact `src/data/lh20-reader.json` projection and its referenced media. The current binding covers only numeric teaching routes `/reader/likutay-halachos/4/19`–`/4/34`; the separate animal-signs teaching and other nonnumeric Volume routes remain discoverable from the volume contents, without claiming these numeric exports. The old plain `#segment-*` text remains in a labelled HTML-only history section, never in the current TXT, Markdown, JSON or aggregate text. The existing complete-work aggregates include the corrected numeric sections and order numeric Part 4 entries numerically. Other parts retain their ordering. V20 section proof does not advertise whole-work downloads on the edition Reader.

## Bind or adjust a reviewed scope

Run in the **integration worktree**, once its projection, legacy files and required media are present. Use independently reviewed projection and edition pins. The route list must be exactly the projected numeric owner set, in index order. Narrowing or expanding the export scope requires first reviewing a matching projection and the corresponding Reader selection; don't edit this manifest's route list in isolation.

```sh
candidate=$(mktemp)
python3 scripts/lh20_plain_exports.py \
  --projection-sha256 "$PROJECTION_SHA256" --edition-sha256 "$EDITION_SHA256" \
  --routes {19..34} > "$candidate"
# After reviewing the generated binding and on successful exit only:
# install -m 0644 "$candidate" src/data/lh20-plain-exports.json
```

Use `--projection-schema` for an explicitly reviewed schema successor, and `--prior-alias-pins <file>` only for older physical app alias copies independently authenticated against an immutable predecessor. Ordinary fresh alias copies use the selected legacy owner hash; unrecognized or linked copies stop the build before reset. The Python callable is `make_binding(root, producer, routes, projection_sha, edition_sha, projection_schema, prior_aliases=None)`.

In the numeric page, call the existing Layout edition prop with `lh20PlainEdition(binding, volume20, lh20ProjectionSHA256)` from `src/lib/reader-plain-availability.mjs` **only** when `volume20` is selected; keep the V18 branch unchanged. `binding` is the imported companion JSON, not the generated catalog. The companion carries independently expected hashes for all four served section bodies and the exact source, section and record count. A failed match withholds links, not the teaching.

## Replay

```sh
PYTHONDONTWRITEBYTECODE=1 python3 scripts/test-lh20-plain-exports.py \
  --epub "$GOOGLE_EPUB" --source-root "$INTEGRATION_OR_SOURCE_WORKTREE" \
  --projection-sha256 "$PROJECTION_SHA256" --edition-sha256 "$EDITION_SHA256"
```

The replay executes the real exporter against earlier Git data and the supplied edition, compares all fixture artifact paths and unchanged bytes, verifies old fragments, current bodies, real alias generation and negative preflights, and calls the actual resolver against swapped/mixed bodies in one process. `--binding-out` optionally retains the verified binding at a fresh absolute path. The Layout tests compile and execute the real template in isolated Astro SSR; neither replay is a site build or a deployment.
