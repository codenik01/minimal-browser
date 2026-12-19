const fs = require('fs'), os = require('os'), path = require('path');
const { Bookmarks } = require('../src/bookmarks');
let ok = 0, bad = 0; const t = (n, c) => { c ? ok++ : bad++; console.log(c ? 'PASS' : 'FAIL', n); };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'bm-'));

const dir = tmp(); let b = new Bookmarks(dir); b.load();
const a = b.add({ u: 'https://example.com', t: 'Example' });
t('URL normalised so it matches the page URL', a.u === 'https://example.com/' && b.findUrl('https://example.com/') && b.findUrl('https://example.com'));
t('rejects javascript:/file:/data: and junk', !b.add({ u: 'javascript:alert(1)' }) && !b.add({ u: 'file:///etc/passwd' }) && !b.add({ u: 'data:text/html,x' }) && !b.add({ u: 'nonsense' }) && !b.add({ u: 'https://' + 'a'.repeat(3000) }));
t('control chars stripped from titles, empty title falls back to host', b.add({ u: 'https://x.test/', t: '  \u0000\n ' }).t === 'x.test');
const work = b.addFolder('Work'), sub = b.addFolder('Docs', work.id), c = b.add({ u: 'https://docs.test/a', t: 'Doc A', p: sub.id });
t('nested folders + path', JSON.stringify(b.path(c.id).map(x => x.t)) === '["Work","Docs","Doc A"]' && b.children(work.id).length === 1);
t('add into a non-folder goes to root', b.add({ u: 'https://r.test/', p: 9999 }).p === 0);
t('cannot move a folder into itself or its child', b.update(work.id, { p: sub.id }) === null && b.update(work.id, { p: work.id }) === null && b.get(work.id).p === 0);
t('cannot move into a bookmark', b.update(sub.id, { p: c.id }) === null);
t('move bookmark to another folder', b.update(a.id, { p: sub.id }).p === sub.id && b.children(sub.id).length === 2);
t('rename + change url validated', b.update(a.id, { t: 'Renamed', u: 'https://example.org/x' }).u === 'https://example.org/x' && b.update(a.id, { u: 'javascript:1' }) === null && b.get(a.id).t === 'Renamed');
t('folders list excludes a subtree', JSON.stringify(b.folders(work.id)) === '[]' && b.folders().length === 2);
// reorder
const x1 = b.add({ u: 'https://o1.test/', t: 'one', p: work.id }), x2 = b.add({ u: 'https://o2.test/', t: 'two', p: work.id });
let order = () => b.children(work.id).map(r => r.t).join(',');
const before = order(); b.reorder(x2.id, -1); const after = order();
t('reorder up/down', before.endsWith('one,two') && after.endsWith('two,one') && b.reorder(x1.id, 1) === false);
// search
t('search matches title and url, shows folder path', b.search('docs a').length === 1 && b.search('docs a')[0].folder === 'Work › Docs' && b.search('o2.test').length === 1);
t('suggest ranks title-prefix first', b.suggest('doc')[0].t === 'Doc A');
// persistence + delete + undo
b.flush(); b = new Bookmarks(dir); b.load();
t('round-trip after restart (folders, order, urls)', b.count === 6 && b.children(work.id).map(r => r.t).join(',').startsWith('Docs,two,one') && !!b.findUrl('https://o2.test/'));
const rm = b.remove(work.id);
t('deleting a folder removes its contents, from disk too', rm.folder && rm.removed === 6 && b.count === 2 && !fs.readFileSync(path.join(dir, 'bookmarks.jsonl'), 'utf8').includes('o2.test'));
t('undo restores the whole folder tree', b.undo() === 6 && b.count === 6 && b.path(c.id).length === 3 && b.undo() === 0);
// export/import
b.add({ u: 'https://evil.test/?a=1&b=2"><script>alert(1)</script>', t: '<img src=x onerror=alert(1)> & "quotes"', p: work.id });
const html = b.exportHTML();
t('export escapes titles and URLs (no raw tags)', !/<script|<img/i.test(html) && html.includes('&lt;img src=x') && html.includes('NETSCAPE-Bookmark-file-1'));
const d2 = tmp(), b2 = new Bookmarks(d2); b2.load(); const r1 = b2.importHTML(html);
t('export → import round-trip (counts, nesting, hostile title preserved as text)', r1.added === 7 && r1.folders === 2 && r1.skipped === 0 && b2.path(b2.findUrl('https://docs.test/a').id).map(x => x.t).join('/') === 'Work/Docs/Doc A' && b2.search('onerror')[0].t === '<img src=x onerror=alert(1)> & "quotes"');
const n0 = b2.count, r1b = b2.importHTML(html);
t('re-importing the same file is idempotent (folders merge, no duplicates)', r1b.added === 0 && r1b.folders === 0 && b2.count === n0 && b2.folders().length === 2);
// Chrome-style file
const chrome = `<!DOCTYPE NETSCAPE-Bookmark-file-1>
<META HTTP-EQUIV="Content-Type" CONTENT="text/html; charset=UTF-8"><TITLE>Bookmarks</TITLE><H1>Bookmarks</H1>
<DL><p>
  <DT><H3 ADD_DATE="1600000000" PERSONAL_TOOLBAR_FOLDER="true">Bookmarks bar</H3>
  <DL><p>
    <DT><A HREF="https://news.ycombinator.com/" ADD_DATE="1600000001" ICON="data:image/png;base64,AAAA">Hacker News &amp; Co</A>
    <DT><H3>Dev &#x2F; Tools</H3>
    <DL><p>
      <DT><A HREF='https://github.com/' >GitHub</A>
      <DT><A HREF="javascript:void(window.open('x'))">bookmarklet</A>
      <DT><A HREF="ftp://files.test/">ftp</A>
      <DT><A>no href</A>
    </DL><p>
  </DL><p>
  <DT><H3>Other bookmarks</H3>
  <DL><p><DT><A HREF=https://unquoted.test/page>Unquoted</A></DL><p>
</DL><p>`;
const d3 = tmp(), b3 = new Bookmarks(d3); b3.load(); const r3 = b3.importHTML(chrome);
t('Chrome-style import: folders, entities, quotes styles', r3.added === 3 && r3.folders === 3 && r3.skipped === 2 && b3.search('hacker')[0].t === 'Hacker News & Co' && b3.search('github')[0].folder === 'Bookmarks bar › Dev / Tools' && b3.search('unquoted')[0].folder === 'Other bookmarks');
// robustness
const d4 = tmp(), b4 = new Bookmarks(d4); b4.load();
let deep = '<DL>'; for (let i = 0; i < 200; i++) deep += `<DT><H3>f${i}</H3><DL>`; deep += '<DT><A HREF="https://deep.test/">deep</A>'; deep += '</DL>'.repeat(200) + '</DL>';
const rd = b4.importHTML(deep); t('absurd nesting is flattened, not crashed', rd.added === 1 && rd.folders <= 20 && b4.path(b4.findUrl('https://deep.test/').id).length <= 22);
t('garbage input is harmless', JSON.stringify(b4.importHTML('<<<>>> <a href=><dl></dl></dl></dl> \u0000 <h3>')) && b4.importHTML('').added === 0);
const T0 = Date.now(), big = '<DL>' + Array.from({ length: 20000 }, (_, i) => `<DT><A HREF="https://s${i % 500}.test/p/${i}">Title ${i}</A>`).join('\n') + '</DL>';
const rb = new Bookmarks(tmp()); const ri = rb.importHTML(big); console.log(`import 20k bookmarks: ${Date.now() - T0} ms (added ${ri.added})`);
t('large import works', ri.added === 20000);
let s0 = process.hrtime.bigint(); for (let i = 0; i < 50; i++) rb.search('title 1' + i); console.log('search 20k (avg):', (Number(process.hrtime.bigint() - s0) / 1e6 / 50).toFixed(1), 'ms');
console.log(`\n${ok} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
