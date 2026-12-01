'use strict';
// Invert only the exact Sichos Reader successor. Historical query/audio/navigation pins stay fixed.
const assert = require('node:assert/strict');
const { createHash } = require('node:crypto');
const sha = bytes => createHash('sha256').update(bytes).digest('hex');
const relativePath = "src/pages/reader/sichos-haran/[part]/[torah].astro";
const beforeSHA256 = "5095cf9fe8f2fad5cdc1901c3f213f4bc1d5e612d5ab964563b6c946fc64b317";
const afterSHA256 = "1323798b3fde91dd62eb1d94cfff2ef57292a3e6dd9f8d77682bb55adb29faed";
const operations = [
  [
    273,
    "import { sichosCommentaryEntry } from '../../../../lib/sichos-commentary.mjs';\nimport chanukaVideos from '../../../../data/chanuka-videos.json';\nimport siman40References from '../../../../data/sichos-siman40-references.json';\n",
    ""
  ],
  [
    2104,
    "// Only show Likutay Nanach commentary that belongs to this siman.\nconst commentaryEntry = torahData ? sichosCommentaryEntry(torahNum) : null;\nconst dreidelVideo = torahNum === 40 ? chanukaVideos.find(video => video.source === 'sichos-haran-40') : null;\nconst references = torahNum === 40 ? siman40References : {};\n",
    "// LN commentary entry\nconst commentaryEntry = torahData ? {\n  related_commentaries: [\n    {\n      book: \"likutay-nanach\",\n      section: torahNum === 122 ? \"sichos-122-debt\" : \"sichos-combined\",\n      label: \"Likutay Nanach\",\n      sectionTitle: torahNum === 122 ? `מתי יש ללוות` : `שיחות הר״ן`,\n      url: torahNum === 122\n        ? \"/reader/likutay-nanach/volume-4/sichos-122.json\"\n        : \"/reader/likutay-nanach/volume-4/sichos.json\"\n    }\n  ]\n} : null;\n"
  ],
  [
    16500,
    "      <div class={`reader-content ${torahNum === 40 ? 'mode-both' : 'mode-hebrew'}`}>\n",
    "      <div class=\"reader-content mode-hebrew\">\n"
  ],
  [
    16880,
    "              <p data-nikud={torahNum === 40 ? seg.he_nikud || seg.he : seg.he} data-xref-done={torahNum === 40 ? 'manual' : undefined}>{seg.he}</p>\n",
    "              <p data-nikud={seg.he}>{seg.he}</p>\n"
  ],
  [
    17233,
    "              <p data-xref-done={torahNum === 40 ? 'manual' : undefined}>{seg.en || 'Translation not yet available'}</p>\n",
    "              <p>{seg.en || 'Translation not yet available'}</p>\n"
  ],
  [
    17373,
    "            {references[seg.index] && (\n              <details class=\"sichos-sources\">\n                <summary>Sources and parallels</summary>\n                <ul>{references[seg.index].map(ref => <li><a href={ref.href}>{ref.label}</a></li>)}</ul>\n              </details>\n            )}\n            {dreidelVideo && seg.index === 15 && (\n              <aside class=\"sichos-companion\" aria-label=\"Related video\">\n                <a href={`https://www.youtube.com/watch?v=${dreidelVideo.id}`}>Watch on YouTube: {dreidelVideo.title}</a>\n              </aside>\n            )}\n",
    ""
  ],
  [
    24900,
    "      {torahNum === 40 && <script is:inline>\n        (() => {\n          const hash = location.hash;\n          // Search arrivals have their own destination within the paragraph.\n          if (!/^#seg-\\d+$/.test(hash) || new URLSearchParams(location.search).has('q')) return;\n          const pair = document.getElementById(hash.slice(1));\n          if (!pair?.matches('.reader-content-original .reader-segment-pair')) return;\n          const controller = new AbortController();\n          const cancel = () => controller.abort();\n          for (const event of ['wheel', 'touchstart', 'pointerdown', 'keydown', 'hashchange', 'pagehide']) {\n            window.addEventListener(event, cancel, { capture: true, passive: true, signal: controller.signal });\n          }\n          const settle = async () => {\n            // The common Reader centers the whole segment on startup. Long\n            // paired paragraphs need to open at their beginning instead.\n            await Promise.all([document.fonts?.ready, new Promise(done => setTimeout(done, 450))]);\n            requestAnimationFrame(() => requestAnimationFrame(() => {\n              if (controller.signal.aborted || location.hash !== hash || !pair.getClientRects().length) return cancel();\n              const chrome = document.querySelectorAll('.mobile-header, .navbar, .reader-toolbar, .reader-progress');\n              let edge = 0;\n              for (const bar of chrome) {\n                const rect = bar.getBoundingClientRect();\n                const { position, top } = getComputedStyle(bar);\n                if (!rect.height) continue;\n                if (position === 'sticky' && Number.isFinite(parseFloat(top))) edge = Math.max(edge, parseFloat(top) + rect.height);\n                else if (position === 'fixed' && rect.top <= edge && rect.bottom > edge) edge = rect.bottom;\n              }\n              window.scrollTo({ top: scrollY + pair.getBoundingClientRect().top - edge - 12, behavior: 'instant' });\n              cancel();\n            }));\n          };\n          if (document.readyState === 'complete') settle();\n          else window.addEventListener('load', settle, { once: true, signal: controller.signal });\n        })();\n      </script>}\n",
    ""
  ],
  [
    27142,
    "<style>\n  .sichos-companion {\n    grid-column: 1 / -1;\n    padding: .25rem 1rem;\n    border-inline-start: .2rem solid var(--reader-accent, #a36b23);\n    background: var(--reader-bg-secondary, #f8f5f0);\n  }\n  .sichos-companion a {\n    display: inline-flex;\n    align-items: center;\n    min-height: 44px;\n    color: var(--reader-text, #232b34);\n    font-weight: 650;\n  }\n  .sichos-sources { grid-column: 1 / -1; padding-inline: 1rem; font-size: .85em; line-height: 1.5; }\n  .sichos-sources summary { cursor: pointer; }\n  .sichos-sources ul { margin: .4rem 0 0; padding-inline-start: 1.35em; }\n  .sichos-sources a, .sichos-companion a { text-decoration: underline; text-underline-offset: .15em; }\n</style>\n",
    ""
  ]
];

function restore(relative, bytes) {
  if (relative !== relativePath || !Buffer.isBuffer(bytes) || sha(bytes) !== afterSHA256) return bytes;
  for (const [offset, after, before] of [...operations].reverse()) {
    const afterBytes = Buffer.from(after), end = offset + afterBytes.length;
    assert.deepEqual(bytes.subarray(offset, end), afterBytes, 'SICHOS_READER_SUCCESSOR_EXACT_SLICE');
    bytes = Buffer.concat([bytes.subarray(0, offset), Buffer.from(before), bytes.subarray(end)]);
  }
  assert.equal(sha(bytes), beforeSHA256, 'SICHOS_READER_SUCCESSOR_EXACT_PREIMAGE');
  return bytes;
}
module.exports = { restore };
