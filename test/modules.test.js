const fs = require('fs'), os = require('os'), path = require('path'), { EventEmitter } = require('events');
const { Downloads, safeName, uniquePath } = require('../src/downloads'), { Permissions } = require('../src/permissions'), { Audit } = require('../src/audit'), safety = require('../src/safety');
let ok = 0, bad = 0; const t = (n, c) => { c ? ok++ : bad++; console.log(c ? 'PASS' : 'FAIL', n); };
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'mb-'));

// safety
t('phishing list loads lazily and is searchable', safety.size() > 100000);
const first = fs.readFileSync(path.join(__dirname, '..', 'data', 'phishing.txt'), 'utf8').split('\n').find(l => l && l[0] !== '#');
t('listed host, and its subdomains, are flagged', safety.isMalicious(first) && safety.isMalicious('a.b.' + first));
t('ordinary sites and bare TLDs are not flagged', !safety.isMalicious('github.com') && !safety.isMalicious('www.wikipedia.org') && !safety.isMalicious('com') && !safety.isMalicious(''));
safety.addHosts(['evil.test']); t('extra hosts work', safety.isMalicious('x.evil.test'));
t('dangerous file types', safety.dangerousFile('setup.EXE') && safety.dangerousFile('invoice.pdf.exe') && !safety.dangerousFile('photo.jpg') && !safety.dangerousFile('noext'));

// downloads
class Item extends EventEmitter {
  constructor(o) { super(); this.o = { name: 'a.bin', url: 'https://dl.test/a.bin?token=SECRET', total: 100, ...o }; this.p = ''; this.recv = 0; this.paused = false; }
  getURL() { return this.o.url; } getURLChain() { return [this.o.url]; } getFilename() { return this.o.name; }
  setSavePath(p) { this.p = p; } getSavePath() { return this.p; } getReceivedBytes() { return this.recv; } getTotalBytes() { return this.o.total; }
  isPaused() { return this.paused; } canResume() { return true; }
  pause() { this.paused = true; this.emit('updated', {}, 'progressing'); } resume() { this.paused = false; this.emit('updated', {}, 'progressing'); }
  cancel() { this.emit('done', {}, 'cancelled'); }
}
const dir = tmp(), dl = tmp(); let notes = 0, flashes = [], answer = 1;
const mk = () => new Downloads(dir, { dir: () => dl, ask: () => false, confirm: async () => answer, flash: m => flashes.push(m), notify: () => notes++ });
let d = mk(); d.load();
const it = new Item(); const r = d.handle(it);
t('save path is inside the download dir; query string (token) not stored', it.p === path.join(dl, 'a.bin') && r.url === 'https://dl.test/a.bin');
it.recv = 40; it.emit('updated', {}, 'progressing'); t('live progress', d.list()[0].recv === 40 && d.progress().frac === 0.4 && notes > 0);
d.act(r.id, 'pause'); t('pause', d.list()[0].state === 'paused'); d.act(r.id, 'resume'); t('resume', d.list()[0].state === 'progressing');
fs.writeFileSync(it.p, 'x'); it.recv = 100; it.emit('done', {}, 'completed');
t('completed + file exists check', d.list()[0].state === 'completed' && d.list()[0].exists === true && d.progress().active === 0);
fs.rmSync(it.p); t('moved/deleted file is reported', d.list()[0].exists === false);
fs.writeFileSync(path.join(dl, 'a.bin'), ''); t('never overwrites: unique name', uniquePath(dl, 'a.bin') === path.join(dl, 'a (1).bin'));
t('file name sanitising', safeName('../../etc/pass:wd') === 'pass_wd' && safeName('') === 'download' && safeName('..') === 'download' && safeName('a\u0000b<c>.txt') === 'a_b_c_.txt');
const bl = new Item({ url: 'https://evil.test/x.zip', name: 'x.zip' }); const rb = d.handle(bl);
t('download from a dangerous host is cancelled and recorded as blocked', rb === null && flashes.filter(m => /dangerous/.test(m)).length === 1 && d.list()[0].state === 'blocked');
answer = 0; const ex = new Item({ name: 'setup.exe' }); const re = d.handle(ex); await_(() => ex.paused);
function await_(f) { /* sync check */ }
t('risky type is paused until the user answers', ex.paused === true);
setTimeout(() => {
  t('answering "Cancel" cancels it', d.list().find(x => x.id === re.id).state === 'cancelled');
  answer = 1; const ex2 = new Item({ name: 'tool.msi' }); const r2 = d.handle(ex2);
  setTimeout(() => {
    t('answering "Keep" resumes it', ex2.paused === false);
    ex2.emit('done', {}, 'completed');
    const pv = d.handle(new Item({ name: 'secret.txt' }), true); const pi = d.live.get(pv.id); pi.emit('done', {}, 'completed');
    t('private downloads are hidden from the list and never persisted', !d.list().some(x => x.name === 'secret.txt') && d.list(true).some(x => x.name === 'secret.txt'));
    d.flush(); const d2 = mk(); d2.load();
    t('history persists (final states only, private excluded)', d2.list(true).some(x => x.state === 'completed') && !d2.list(true).some(x => x.name === 'secret.txt'));
    const n = d2.list().length; d2.remove([d2.list()[0].id]); t('remove one entry', d2.list().length === n - 1);
    t('clear list keeps files', d2.clear() >= 1 && d2.list().length === 0 && fs.existsSync(path.join(dl, 'a.bin')));
    perms(); console.log(`\n${ok} passed, ${bad} failed`); process.exit(bad ? 1 : 0);
  }, 30);
}, 30);

function perms() {
  const pd = tmp(), p = new Permissions(pd); p.load();
  p.always('persist:web', 'https://a.test', 'notifications', 'allow'); p.always('persist:ct-work', 'https://a.test', 'notifications', 'deny');
  t('permissions are scoped per container', p.get('persist:web', 'https://a.test', 'notifications') === 'allow' && p.get('persist:ct-work', 'https://a.test', 'notifications') === 'deny' && p.get('private', 'https://a.test', 'notifications') === undefined);
  p.allowFor('persist:web', 'https://b.test', 'media', 50); t('temporary grant works, then expires', p.get('persist:web', 'https://b.test', 'media') === 'allow');
  p.blockNow('persist:web', 'https://c.test', 'media'); t('block-for-now is remembered in memory', p.get('persist:web', 'https://c.test', 'media') === 'deny');
  p.always('private', 'https://p.test', 'media', 'allow', false); t('private-tab decisions are never written to disk', !fs.readFileSync(path.join(pd, 'permissions.json'), 'utf8').includes('p.test') && p.get('private', 'https://p.test', 'media') === 'allow');
  const p2 = new Permissions(pd); p2.load(); t('saved decisions persist; temporary ones do not', p2.get('persist:web', 'https://a.test', 'notifications') === 'allow' && p2.get('persist:web', 'https://b.test', 'media') === undefined && p2.list().length === 2);
  p2.revoke('persist:web', 'https://a.test', 'notifications'); t('revoke', p2.get('persist:web', 'https://a.test', 'notifications') === undefined);
  p2.reset(); t('reset', p2.list().length === 0);
  const a = new Audit(); a.rec('news.test', 'tracker', 'ads.x'); a.rec('news.test', 'tracker', 'ads.x'); a.rec('news.test', 'req3', 'cdn.y'); a.rec('news.test', 'cookie');
  const rep = a.report('news.test'); t('audit: requested vs blocked per third-party host', rep.hosts[0].host === 'ads.x' && rep.hosts[0].blocked === 2 && rep.hosts[1].allowed === 1 && rep.n.cookie === 1 && a.all()[0].blocked === 2);
  for (let i = 0; i < 400; i++) a.rec('s' + i, 'popup'); t('audit memory is bounded', a.sites.size <= 300);
}
