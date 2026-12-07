import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
const css=fs.readFileSync(new URL('../public/reader-mobile.css',import.meta.url),'utf8');
const layout=fs.readFileSync(new URL('../src/layouts/Layout.astro',import.meta.url),'utf8');
test('initialized mobile Reader reserves the existing calendar gutter without changing desktop controls',()=>{
 const mobile=css.indexOf('@media (max-width: 768px)');
 const rule=css.indexOf('.reader-mobile-ready .reader-toolbar {',mobile);
 assert(mobile>=0&&rule>mobile);
 const declarations=css.slice(rule,css.indexOf('}',rule));
 assert.match(declarations,/padding:\s*6px 6px 6px 56px;/);
 assert.match(declarations,/flex-wrap:\s*wrap;/);
 assert.match(declarations,/overflow-y:\s*auto;/);
 assert(!css.slice(0,mobile).includes('56px'));
});
test('phone Share escapes the scrollable toolbar’s blur only while the menu is open',()=>{
 const start=css.indexOf('@media (max-width: 768px) {');
 const end=css.indexOf('/* Keep the label out',start);
 assert(start>=0&&end>start);
 const mobile=css.slice(start,end);
 assert.match(mobile,/\.reader-mobile-ready \.reader-toolbar:has\(\.share-dropdown\)\s*\{\s*backdrop-filter: none;\s*\}/);
 assert.match(mobile,/\.reader-mobile-ready \.reader-toolbar \.share-dropdown\s*\{[^}]*position: fixed;[^}]*inset: auto 12px calc\(76px \+ env\(safe-area-inset-bottom\)\) 56px;[^}]*overflow: auto;/);
 assert.match(mobile,/\.reader-mobile-ready \.reader-toolbar \.share-option\s*\{[^}]*min-height: 44px;/);
 assert.doesNotMatch(css.slice(0,start)+css.slice(end),/\.share-dropdown/);
});
test('phone download-strip spacing participates in layout only when the strip does',()=>{
 const mobileScreen=css.split('@media screen and (max-width: 768px) {');
 assert.equal(mobileScreen.length,2);
 const rule=mobileScreen[1].split('@media print')[0];
 assert.match(rule,/body > details\.ai-reader-access:not\(\[hidden\]\)\s*\{\s*padding-left: 56px !important;\s*margin-bottom: -56px;\s*\}/);
 assert.doesNotMatch(css,/\.ai-reader-access[^\n{]*~\s*main/);
 assert.match(layout,/@media \(max-width: 1023px\)[\s\S]*?main\s*\{[^}]*padding-top: 56px;/);
});
test('Layout versions the exact mobile stylesheet bytes for returning Readers',()=>{
 const token=crypto.createHash('sha256').update(css).digest('hex').slice(0,12);
 assert.equal(layout.split('/reader-mobile.css?v='+token).length,2);
 assert(!layout.includes('/reader-mobile.css?v=3531cfb47def'));
});
test('desktop fitting only wraps standard ready toolbar groups and retains side rails and control visibility',()=>{
 const rule=css.split('@media screen and (min-width: 1024px) {');
 assert.equal(rule.length,2);
 const desktop=rule[1].split('/* Keep the 281-290')[0];
 assert.match(desktop,/\.reader-container\.reader-mobile-ready > \.reader-toolbar\s*\{\s*padding-block: 7px;\s*row-gap: 7px;\s*\}/);
 assert.match(desktop,/\.reader-container\.reader-mobile-ready > \.reader-toolbar > \.reader-toolbar-group\s*\{\s*min-width: 0;\s*max-width: 100%;\s*flex-wrap: wrap;\s*\}/);
 assert.match(desktop,/\.reader-container\.reader-mobile-ready > \.reader-header\s*\{\s*padding-block: 18px 10px;\s*\}/);
 assert.doesNotMatch(desktop,/display\s*:|visibility\s*:|padding-inline|font-size|overflow|order\s*:/);
});
