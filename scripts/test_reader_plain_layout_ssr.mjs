// Isolated real Layout compiler/runtime test. Navigation/Yahrzeit/CSS are inert
// import fixtures; this is not a canonical build or full-site rendering proof.
import test from 'node:test';
// The static top-of-Reader purchase component has its own real Astro SSR checks.
import { PurchaseComponent } from './test-amazon-books.mjs';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync, mkdirSync, writeFileSync, mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { createReaderPlainAvailability, readerPlainAlternates } from '../src/lib/reader-plain-availability.mjs';

const requireDeps = createRequire(process.env.READER_PLAIN_TEST_DEPS || new URL('../package.json', import.meta.url));
const compiler = requireDeps('@astrojs/compiler');
const ts = requireDeps('typescript');
const runtime = requireDeps('astro/runtime/server/index.js');
const { experimental_AstroContainer: Container } = requireDeps('astro/container');
const { load } = requireDeps('cheerio');
const layoutSource = readFileSync(new URL('../src/layouts/Layout.astro', import.meta.url), 'utf8');
const origin = 'https://ajew.org';
const normal = '/reader/likutay-moharan/1/1';
const volume = '/reader/likutay-nanach/4/16';
const locked = '/reader/chayey-moharan/1/hashmata-162';
const missing = ['/reader/saba-tape-transcripts/1/23-b', '/reader/saba-tape-transcripts/1/9-b'];
let transformed;
try {
  transformed = await compiler.transform(layoutSource, { filename: 'src/layouts/Layout.astro', internalURL: 'astro/runtime/server/index.js', astroGlobalArgs: JSON.stringify(origin), resultScopedSlot: true });
} finally { compiler.teardown(); }
assert.equal(transformed.diagnostics.filter(d => d.severity === 1).length, 0);
// Unlike a normal Astro render, this CommonJS harness does not run Vite's
// import.meta.env transform. Bind just the one compiled DEV operand here.
const devExpression = 'import.meta.env.DEV';
const fixtureDev = '__readerPlainFixtureDev';
assert.equal(transformed.code.split(devExpression).length, 2);
assert.ok(!transformed.code.includes(fixtureDev));
const js = ts.transpileModule(transformed.code.replace(devExpression, fixtureDev), { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022, esModuleInterop: true } }).outputText;
const inertComponent = runtime.createComponent(() => runtime.render``);
function compileLayout(get, dev = false) {
  const mod = { exports: {} };
  const imports = specifier => {
    if (specifier === 'astro/runtime/server/index.js') {
      // Installed compiler 2.13 emits legacy metadata; Astro 5.18 has removed
      // its constructor. This inert metadata-only adapter does not render links.
      return { ...runtime, createMetadata: (_name, metadata) => metadata };
    }
    if (specifier === '../components/Navigation.astro' || specifier === '../components/CompactYahrzeit.astro') return { default: inertComponent, __esModule: true };
    if (specifier === '../components/ReaderAmazonBooks.astro') return { default: PurchaseComponent, __esModule: true };
    if (specifier === '../lib/reader-plain-availability.mjs') return { getReaderPlainAvailability: get, readerPlainAlternates };
    if (specifier.endsWith('.css')) return {};
    throw new Error('Unexpected Layout import: ' + specifier);
  };
  new Function('require', 'module', 'exports', fixtureDev, js)(imports, mod, mod.exports, dev);
  const Layout = mod.exports.default;
  // Container has no site option; supply only the declared production site in
  // a per-render context adapter. Do not modify the actual template or globals.
  return runtime.createComponent((result, props, slots) => {
    const context = Object.create(result);
    context.createAstro = (...args) => {
      const astro = result.createAstro(...args);
      Object.defineProperty(astro, 'site', { value: new URL(origin) });
      return astro;
    };
    return Layout(context, props, slots);
  });
}

// Layout calls the build wrapper with a site followed by an optional edition;
// a resolver for a fixture directory is already site-bound.
function bindFixtureCatalog(get) {
  return (pathname, site, edition) => {
    assert.equal(new URL(site).origin, origin);
    return get(pathname, edition);
  };
}

test('genuine Layout SSR template: catalog destinations, unavailable AI/head omission, unchanged slot holds and YouTube', { timeout: 15000 }, async t => {
  const root = mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'plain-layout-ssr-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const file = (path, bytes = 'Synthetic export fixture\n') => {
    const full = join(root, path); mkdirSync(join(full, '..'), { recursive: true }); writeFileSync(full, bytes);
  };
  const entries = [
    { sourceUrl: normal, url: '/reader-plain/likutay-moharan/1/1/' },
    { sourceUrl: volume, url: '/reader-plain/likutay-nanach/volume-4/16/' },
  ];
  file('reader-plain/index.json', JSON.stringify({ total: entries.length, entries }));
  for (const row of entries) for (const ext of ['html', 'txt', 'md', 'json']) file(row.url.slice(1) + 'index.' + ext);
  for (const book of ['likutay-moharan', 'likutay-nanach']) for (const name of ['index.html', 'full.txt', 'full.md']) file('reader-plain/' + book + '/' + name);
  // Individually absent full Markdown must not suppress a genuine section/TXT.
  rmSync(join(root, 'reader-plain/likutay-nanach/full.md'));
  const get = createReaderPlainAvailability({ publicDir: root });
  const Layout = compileLayout(bindFixtureCatalog(get));
  const container = await Container.create();
  const slot = '<p id="exact-source">אין שינוי — EXACT SOURCE</p><p id="true-status">Source unavailable</p><button id="hold" disabled>Locked</button><script src="/reader-v2.js?v=UNCHANGED" defer></script>';
  for (const path of [normal, volume, locked, ...missing, '/reader/chayey-moharan/siman/14', '/reader/sichos-haran/reviewed/271-280/']) {
    const html = await container.renderToString(Layout, { request: new Request(origin + path), props: { title: 'Attribute " <test> & source' }, slots: { default: slot } });
    const $ = load(html);
    const access = get(path), available = access?.state === 'available';
    assert.equal($('meta[name="ajew-reader-plain-access"]').length, access ? 1 : 0, path);
    if (access) assert.equal($('meta[name="ajew-reader-plain-access"]').attr('data-state'), access.state, path);
    const alternates = $('head link[rel="alternate"]').filter((_i, el) => ($(el).attr('href') || '').includes('/reader-plain/'));
    assert.equal(alternates.length, readerPlainAlternates(access).length, path);
    assert.deepEqual(alternates.map((_i, el) => $(el).attr('href')).get(), readerPlainAlternates(access).map(([, , href]) => href), path);
    assert.equal($('.ai-reader-access').length, available ? 1 : 0, path);
    if (available) {
      assert.equal($('.ai-reader-access a').first().attr('href'), access.section.html);
      assert.equal($('meta[name="ajew-reader-plain-access"]').attr('data-section'), access.section.html);
    }
    assert.equal($('#exact-source').text(), 'אין שינוי — EXACT SOURCE');
    assert.equal($('#true-status').text(), 'Source unavailable'); assert.equal($('#hold').attr('disabled'), 'disabled');
    assert.ok(html.includes(slot), 'slot template/core/body/hold exact byte conservation');
    assert.equal($('script[src="/reader-v2.js?v=UNCHANGED"]').length, 1);
    const script = $('script[src="/reader-plain-access.js?v=20261023-1"]');
    assert.equal(script.length, access ? 1 : 0); if (access) { assert.ok(script.is('[defer]')); assert.equal(script.attr('type'), undefined); }
    assert.equal($('script[src^="/reader-youtube-links.js"]').length, path.includes('/reviewed/') ? 0 : 1, 'YouTube remains independent');
    assert.equal($('title').text(), 'Attribute " <test> & source | ajew.org', 'HTML attributes/text are escaped by actual runtime');
    assert.equal($('test').length, 0);
  }
});

test('optional noindexFollow emits noindex/follow only when selected; legacy noindex defaults remain exact', async () => {
  const Layout = compileLayout(bindFixtureCatalog(createReaderPlainAvailability()));
  const container = await Container.create();
  for (const [flags, expected] of [
    [{}, 'index, follow'],
    [{ noindex: true }, 'noindex, nofollow'],
    [{ noindexFollow: false, noindex: true }, 'noindex, nofollow'],
    [{ noindexFollow: true }, 'noindex, follow'],
    [{ noindexFollow: true, noindex: true }, 'noindex, follow'],
  ]) {
    const html = await container.renderToString(Layout, { request: new Request(origin + '/about'), props: { title: 'Robots fixture', ...flags } });
    const $ = load(html);
    assert.equal($('meta[name="robots"]').attr('content'), expected);
    assert.equal($('meta[name="googlebot"]').attr('content'), expected);
  }
});

// The isolated harness must exercise both sides of the actual edition branch.
test('real Layout passes the edition intact and selects the site or request origin', async () => {
  const path = '/reader/likutay-halachos/3/66/';
  const requestOrigin = 'http://localhost:4321';
  const edition = Object.freeze({ projectionSHA256: 'a'.repeat(64), segments: 1,
    sectionPath: '/reader-plain/likutay-halachos/3/66/' });
  const container = await Container.create();
  for (const [dev, expectedOrigin] of [[false, origin], [true, requestOrigin]]) {
    const calls = [];
    const Layout = compileLayout((...args) => { calls.push(args); }, dev);
    const render = props => container.renderToString(Layout, { request: new Request(requestOrigin + path), props });
    await render({ title: 'Edition fixture', readerPlainEdition: edition });
    await render({ title: 'Ordinary fixture' });
    assert.equal(calls.length, 2);
    assert.equal(calls[0][2], edition);
    assert.deepEqual(calls.map(args => [args.length, args[0], String(args[1]).replace(/\/$/, '')]),
      [[3, path, expectedOrigin], [2, path, origin]]);
  }
});

test('real Layout labels Volume 20 section access separately and leaves the reading slot on refusal', async () => {
  const path = '/reader/likutay-halachos/4/19';
  const sectionPath = '/reader-plain/likutay-halachos/4/19/';
  const container = await Container.create();
  const section = Object.fromEntries(Object.entries({ html: '', txt: 'index.txt', markdown: 'index.md', json: 'index.json' })
    .map(([kind, suffix]) => [kind, origin + sectionPath + suffix]));
  const slot = '<article id="verified-teaching">Reading survives</article>';
  for (const available of [true, false]) {
    const Layout = compileLayout(() => ({ state: available ? 'available' : 'unavailable', source: origin + path,
      section: available ? section : null, work: { html: null, txt: null, markdown: null } }));
    const html = await container.renderToString(Layout, { request: new Request(origin + path),
      props: { title: 'Volume 20 fixture', readerPlainEdition: { volume: 20, sectionPath } }, slots: { default: slot } });
    const $ = load(html);
    assert.equal($('#verified-teaching').text(), 'Reading survives');
    assert.equal($('details[data-lh18-plain-access]').length, 0);
    assert.equal($('details[data-lh20-plain-access] > summary').text(), available ? 'Volume 20 text downloads & AI access' : '');
    assert.equal($('head link[rel="alternate"][href^="' + origin + sectionPath + '"]').length, available ? 4 : 0);
    assert.equal($('a[href$="/full.txt"]').length, 0);
  }
});

test('real Layout renders the Volume 10, legacy Volume 18 and ordinary download labels', async () => {
  const path = '/reader/likutay-halachos/2/38';
  const sectionPath = '/reader-plain/likutay-halachos/2/38/';
  const section = Object.fromEntries(Object.entries({ html: '', txt: 'index.txt', markdown: 'index.md', json: 'index.json' })
    .map(([kind, suffix]) => [kind, origin + sectionPath + suffix]));
  const container = await Container.create();
  const Layout = compileLayout(() => ({ state: 'available', source: origin + path, section,
    work: { html: null, txt: null, markdown: null } }));
  for (const [edition, expected] of [[{ volume: 10, sectionPath }, 'Volume 10'], [{ sectionPath }, 'Volume 18'], [undefined, '']]) {
    const html = await container.renderToString(Layout, { request: new Request(origin + path),
      props: { title: 'Download label fixture', readerPlainEdition: edition } });
    const $ = load(html);
    const summary = $('details.ai-reader-access > summary');
    assert.equal(summary.length, 1);
    assert.equal(summary.text(), expected + (expected ? ' text' : 'Text') + ' downloads & AI access');
    assert.equal($('details.ai-reader-access a').first().attr('href'), section.html);
    assert.equal($('head link[rel="alternate"][href^="' + origin + sectionPath + '"]').length, 4);
    assert.equal($('details.ai-reader-access a[href$="/full.txt"]').length, 0);
  }
});

// The missing generated catalog remains a hard SSR prerequisite failure.
test('real Layout numeric SSR propagates catalog prerequisite error instead of advertising guessed paths', async t => {
  const root = mkdtempSync(join(process.env.TMPDIR || tmpdir(), 'plain-layout-missing-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const Layout = compileLayout(bindFixtureCatalog(createReaderPlainAvailability({ publicDir: root })));
  const container = await Container.create();
  await assert.rejects(() => container.renderToString(Layout, { request: new Request(origin + normal), props: { title: 'No catalog fixture' } }), /Plain reader prerequisite/);
});
