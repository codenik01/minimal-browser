const fs=require('fs'), os=require('os'), path=require('path');
const { History, isSearchPage } = require('../src/history');
const { SessionStore } = require('../src/session');
const dir = fs.mkdtempSync(path.join(os.tmpdir(),'mb-')); let ok=0, bad=0;
const t=(n,c)=>{ c?ok++:bad++; console.log(c?'PASS':'FAIL', n); };
let h = new History(dir); h.load();
const a = h.visit('https://github.com/anthropics', 'Anthropic · GitHub'); h.visit('https://news.ycombinator.com/', 'Hacker News'); h.visit('https://github.com/anthropics','');
h.setTitle(a,'Anthropic on GitHub'); h.addSearch('rust napi tutorial'); h.addSearch('Rust NAPI tutorial'); h.addSearch('best pizza');
t('search pages not stored as visits', h.visit('https://duckduckgo.com/?q=secret','x')===0 && h.visit('https://www.google.com/search?q=secret','x')===0 && !isSearchPage('https://github.com/search?q=x'));
t('searches dedupe case-insensitively w/ count', h.list('searches').total===2 && h.list('searches',{q:'rust'}).items[0].c===2);
t('visits are separate from searches', h.list('visits').total===3 && !JSON.stringify(h.list('visits')).includes('secret'));
h.flush();
h = new History(dir); h.load();
t('round-trip after restart', h.list('visits').total===3 && h.list('searches').total===2);
t('title update persisted (latest line wins)', h.list('visits',{q:'on github'}).total===1);
const sg = h.suggest('git'); t('suggest page', sg.pages[0] && sg.pages[0].u==='https://github.com/anthropics');
t('suggest search', h.suggest('rust').searches[0]==='rust napi tutorial');
t('typeAhead data', h.typeAheadData().includes('github.com\t2'));
// deletion really removes from disk
const id = h.list('visits',{q:'hacker'}).items[0].id; h.remove('visits',[id]);
t('delete item removed from file', !fs.readFileSync(path.join(dir,'history.jsonl'),'utf8').includes('Hacker News'));
// range clear
h.visit('https://old.example/','old'); const rec=[...h.v.map.values()].pop(); rec.ts=Date.now()-3*864e5;
h.clear('visits', Date.now()-3600e3); t('range clear keeps older', h.list('visits',{q:'old.example'}).total===1 && h.list('visits',{q:'github'}).total===0);
h.clear('searches'); t('clear searches leaves visits', h.list('searches').total===0 && h.list('visits').total===1);
// torn last line
fs.appendFileSync(path.join(dir,'history.jsonl'),'{"id":99,"ts":1,"u":"https://torn'); h = new History(dir); h.load(); t('survives torn last line', h.list('visits').total===1);
// persist=false never touches disk; purge removes
const d2=fs.mkdtempSync(path.join(os.tmpdir(),'mb-')); const p=new History(d2); p.setPersist(false); p.visit('https://a.example/','a'); p.flush(); p.v.rewrite(); t('persist=false writes nothing', fs.readdirSync(d2).length===0 && p.list('visits').total===1);
p.setPersist(true); t('enable persist writes current memory', fs.readFileSync(path.join(d2,'history.jsonl'),'utf8').includes('a.example')); p.purge(); t('purge deletes files', fs.readdirSync(d2).length===0);
// session
const s=new SessionStore(dir); s.save({tabs:[{u:'https://a.example/x',t:'A'},{u:'',t:'New'},{u:'javascript:alert(1)',t:'bad'}],cur:1}); s.pushClosed('https://c.example/','C'); s.pushClosed('file:///etc/passwd','x'); s.flush();
const s2=new SessionStore(dir); const ld=s2.load(); t('session round-trip + sanitises URLs', ld.tabs.length===3 && ld.tabs[2].u==='' && ld.cur===1 && s2.closed.length===1 && s2.popClosed().u==='https://c.example/');
// scale
const d3=fs.mkdtempSync(path.join(os.tmpdir(),'mb-')); const big=new History(d3); big.setPersist(false);
const T0=Date.now(); for(let i=0;i<50000;i++){ big.visit(`https://site${i%3000}.example/path/${i}`,`Page title number ${i} about topic${i%97}`); big.v.put; } for(let i=0;i<3000;i++) big.addSearch('query '+i);
console.log('insert 50k visits (cap):', Date.now()-T0,'ms; stored', big.v.map.size);
big.setPersist(true); big.flush();
let a0=Date.now(); const big2=new History(d3); big2.load(); console.log('load 50k from disk:', Date.now()-a0,'ms', 'file KB', Math.round(fs.statSync(path.join(d3,'history.jsonl')).size/1024));
a0=process.hrtime.bigint(); for(let i=0;i<20;i++) big2.list('visits',{q:'topic'+(i%97)+' page'}); console.log('history search (avg of 20):', (Number(process.hrtime.bigint()-a0)/1e6/20).toFixed(1),'ms');
a0=process.hrtime.bigint(); for(let i=0;i<50;i++) big2.suggest('topic'+(i%97)); console.log('bar suggest (avg of 50):', (Number(process.hrtime.bigint()-a0)/1e6/50).toFixed(1),'ms');
console.log(`\n${ok} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
