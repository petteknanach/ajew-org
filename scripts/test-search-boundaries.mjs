import test from 'node:test';
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import vm from 'node:vm';
import {normalizeSearchText, booleanMatch, acronymTargetLetters, acronymMatch} from '../src/lib/search-mode-core.mjs';
const cases=[['כָּל־הָעוֹלָם','כל העולם'],['שלום׃אמת','שלום אמת'],['שלום׀אמת','שלום אמת'],['שלום׆אמת','שלום אמת'],['בְּרֵאשִׁ֖ית','בראשית'],['joy—prayer','joy prayer'],['רַבִּי נַחְמָן','רבי נחמן'],['רמב״ם','רמבם']];
for(const [input,expected] of cases) test(`boundary normalization ${input}`,()=>assert.equal(normalizeSearchText(input),expected));
test('word lookup through maqaf',()=>assert.equal(booleanMatch('כָּל־הָעוֹלָם','העולם'),true));
test('spaced acronym contributes one letter per part',()=>assert.deepEqual(acronymTargetLetters('נ נח נחמ נחמן מאומן'),['נ','נ','נ','נ','מ']));
test('single-token acronym keeps per-character letters',()=>assert.deepEqual(acronymTargetLetters('רמבם'),['ר','מ','ב','ם']));
test('end-letters mode takes the regularized last letter per part',()=>assert.deepEqual(acronymTargetLetters('שלום אמת',true),['מ','ת']));
test('sacred acronym verifies against matching word run',()=>{
  const hit=acronymMatch(['נ','נח','נחמ','נחמן','מאומן'],'נ נח נחמ נחמן מאומן');
  assert.equal(hit.match,true);
  assert.deepEqual(hit.matchedWords,['נ','נח','נחמ','נחמן','מאומן']);
});
test('spaced acronym no longer demands the concatenated char sequence',()=>{
  assert.equal(acronymMatch(['נ','נח','נחמ','נחמן','מאומן','התחלה'],'נ נח נחמ נחמן מאומן').match,true);
});
test('Python index and JavaScript query normalization agree',()=>{
 const code=`import importlib.util,json,sys\ns=importlib.util.spec_from_file_location('builder','scripts/build-reader-search-shards.py')\nm=importlib.util.module_from_spec(s);s.loader.exec_module(m)\nprint(json.dumps([m.normalize(x) for x in json.loads(sys.stdin.read())]))`;
 const actual=JSON.parse(execFileSync('python3',['-B','-c',code],{cwd:new URL('../',import.meta.url),input:JSON.stringify(cases.map(c=>c[0])),encoding:'utf8'}));
 assert.deepEqual(actual,cases.map(c=>c[1]));
});
test('light-index stripping retains Hebrew boundaries upstream',()=>{
 const code=`import ast,re,json,sys\nfrom pathlib import Path\nt=ast.parse(Path('scripts/build-light-search-index.py').read_text())\nf=next(n for n in t.body if isinstance(n,ast.FunctionDef) and n.name=='strip_nikud')\nns={'re':re};exec(compile(ast.Module(body=[f],type_ignores=[]),'light-normalizer','exec'),ns)\nprint(json.dumps([ns['strip_nikud'](x) for x in json.loads(sys.stdin.read())]))`;
 const actual=JSON.parse(execFileSync('python3',['-B','-c',code],{cwd:new URL('../',import.meta.url),input:JSON.stringify(cases.map(c=>c[0])),encoding:'utf8'}));
 assert.deepEqual(actual.map(normalizeSearchText),cases.map(c=>c[1]));
 assert.equal(actual[0],'כל־העולם');
});
const page=readFileSync(new URL('../src/pages/search-enhanced.astro',import.meta.url),'utf8');
const extract=(name,next)=>page.slice(page.indexOf(`function ${name}(`),page.indexOf(`function ${next}(`));
// Explicitly bounded extraction, fail closed if the page structure changes.
const norm=page.match(/function normalizeForSearch\(text\) \{[\s\S]*?\n      \}/)?.[0];
assert.ok(norm);
const range=extract('normalizedRange','readerReference');
const ctx=vm.createContext({});
vm.runInContext(norm+'\n'+range,ctx);
test('actual client normalizer agrees with index fixtures',()=>{
 for(const [input,expected] of cases) assert.equal(ctx.normalizeForSearch(input),expected);
});
test('match-centered offsets cross maqaf without fusing words',()=>{
 const raw='לפני כָּל־הָעוֹלָם אחרי';
 const match=ctx.normalizedRange(raw,'כל העולם');
 assert.ok(match);
 assert.equal(normalizeSearchText(raw.slice(match.start,match.end)),'כל העולם');
 assert.equal(ctx.normalizedRange(raw,'כלהעולם'),null);
});
test('highlight mark class never consumes Hebrew punctuation',()=>{
 const literal=page.match(/const NIKUD_RANGE = ('[^']+');/)?.[1];
 assert.ok(literal);
 const mark=new RegExp(vm.runInNewContext(literal),'u');
 for(const c of '־׀׃׆') assert.equal(mark.test(c),false);
 for(const c of 'ְָּ֖') assert.equal(mark.test(c),true);
});

test('search introduction does not hard-code a changing corpus size',()=>{
 const markup=page.slice(0,page.indexOf('<script type="application/json"'));
 assert.doesNotMatch(markup,/\b\d[\d,]*\+?\s+(?:pages of Torah|pages in Hebrew|sacred Jewish texts)\b/i);
 assert.match(markup,/Search the library in Hebrew and English/);
});

test('actual result renderer prints only literal title duplicates once',()=>{
 const block=page.match(/      function displayResults\([^\n]+\) \{([\s\S]*?)\n      \}\n\n      \/\/ Nikud/)?.[1];
 assert.ok(block,'the real result rendering body is needed');
 const resultsList={innerHTML:''};
 const region={classList:{remove(){},add(){}}};
 const sandbox={resultsList,resultsCount:{},resultsContainer:region,noResults:region,welcomeMessage:region,
  resultsSection:{scrollIntoView(){}},applyJevOrder:r=>r,effectiveSearch:query=>({query}),
  highlightQuery:s=>s,escapeAttr:s=>s,displayBookLabel:()=>'',bookLabels:{},bindShareButtons(){},
  resultLink:(url,query)=>url.replace('#','?q='+encodeURIComponent(query)+'#')};
 const render=vm.runInNewContext(`(function(results,query,total,hasMore=false,checked=0,candidateTotal=0){${block}})`,sandbox);
 const link='/reader/test/1/1#seg-9';
 const fixtures=[['קלג','קלג','קלג'],['Aitzoas Yesharoas — Sections 25–35','Aitzoas Yesharoas — Sections 25–35','Aitzoas Yesharoas — Sections 25–35'],
  ['Prayer','תְּפִלָּה','Prayer <span class="result-he-title">תְּפִלָּה</span>'],
  ['שלום','שָׁלוֹם','שלום <span class="result-he-title">שָׁלוֹם</span>'],['English only','','English only']];
 render(fixtures.map(([title,hebrewTitle])=>({title,hebrewTitle,link,snippet:'Original snippet'})),'test',fixtures.length);
 assert.deepEqual([...resultsList.innerHTML.matchAll(/<h4 class="result-title">\s*<a href="([^"]+)">([^\n]+)<\/a>/g)].map(r=>[r[1],r[2]]),
  fixtures.map(f=>['/reader/test/1/1?q=test#seg-9',f[2]]));
 assert.equal((resultsList.innerHTML.match(/<p class="result-snippet">Original snippet<\/p>/g)||[]).length,fixtures.length);
});
