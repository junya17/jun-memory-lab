import assert from 'node:assert/strict';
import {terms,categories,searchTerms} from './dist/glossary-engine.mjs';
assert.equal(new Set(terms.map(t=>t.id)).size,terms.length);
for(const t of terms){assert.ok(categories.includes(t.category));for(const k of ['term','en','meaning','example','observe'])assert.ok(t[k].length>0);for(const id of t.related)assert.ok(terms.some(r=>r.id===id));}
assert.ok(searchTerms('RSS').some(t=>t.id==='rss'));
assert.ok(searchTerms('Resident Set').some(t=>t.id==='rss'));
assert.ok(searchTerms('ページテーブル','仮想メモリ').some(t=>t.id==='table'));
assert.ok(searchTerms('PAC','セキュリティ').some(t=>t.id==='pac'));
assert.equal(searchTerms('存在しない検索1234').length,0);
assert.equal(searchTerms().length,terms.length);
console.log('PASS: '+terms.length+' glossary entries, categories, cross-references and search');
