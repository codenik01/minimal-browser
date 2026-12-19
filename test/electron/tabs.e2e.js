// End-to-end test of tab management. Run: MODE=a electron --no-sandbox test/electron/tabs.e2e.js  (then MODE=b to check restore). Needs a display (xvfb-run on Linux).
const { app, BrowserWindow, ipcMain, Menu, webContents } = require('electron'); const http=require('http'), fs=require('fs'), path=require('path');
const MODE=process.env.MODE||'a', UD='/tmp/ud8', PORT=18083;
app.setPath('userData',UD); app.commandLine.appendSwitch('no-sandbox'); app.commandLine.appendSwitch('autoplay-policy','no-user-gesture-required');
app.commandLine.appendSwitch('host-resolver-rules','MAP *.test 127.0.0.1');
fs.mkdirSync(UD,{recursive:true}); if (MODE==='a') fs.writeFileSync(path.join(UD,'settings.json'), JSON.stringify({httpsOnly:false, layout:'top', startup:'restore'}));
let menu=null; Menu.buildFromTemplate = t => { menu=t; return { popup(){} }; };
const sleep=ms=>new Promise(r=>setTimeout(r,ms)), log=(...a)=>console.log(...a);
http.createServer((q,r)=>{ r.setHeader('Content-Type','text/html'); r.end(`<title>Page ${q.url.replace(/\W/g,'')}</title><h1>x</h1>`); }).listen(PORT);
const U=p=>`http://one.test:${PORT}/${p}`;
const by=f=>webContents.getAllWebContents().find(w=>w.getURL().endsWith(f));
const key=(k,o={})=>{ const t=webContents.getAllWebContents().find(w=>w.getURL().startsWith('http://one.test')||w.getURL().includes('home.html')); t.emit('before-input-event',{preventDefault(){}},{type:'keyDown',key:k,control:true,shift:false,alt:false,meta:false,...o}); };
const tabWc=u=>webContents.getAllWebContents().filter(w=>w.getURL().startsWith(U(u)));
const order=async()=>by('rail.html').executeJavaScript(`[...document.querySelectorAll('#r > .t')].filter(d=>!['</>','+','⚙'].includes(d.textContent.replace(/[♪⊘]/g,''))).map(d=>d.title.replace('Page ','').replace(' (pinned)','*').replace(/ \\((muted|playing audio|pinned, [a-z ]+)\\)/,m=>m.includes('pinned')?'*':m)).join(' ')`);
const W=()=>BrowserWindow.getAllWindows()[0];
const goNew=async(p,t)=>{ ipcMain.emit('go',{},U(p),true); for(let i=0;i<50;i++){ await sleep(100); if(tabWc(p).some(w=>w.getTitle()===t)) break; } await sleep(200); };
app.whenReady().then(async()=>{ await sleep(1800);
 try {
  if (MODE==='a') {
   ipcMain.emit('go',{},U('a'),false); await sleep(900); await goNew('b','Page b'); await goNew('c','Page c');
   log('1 three tabs →', await order());
   key('p',{shift:true}); await sleep(300); log('2 pin current (C) → order (* = pinned):', await order(), '| title:', W().getTitle().split(' · ').slice(-1)[0]);
   ipcMain.emit('tab',{},1); key('p',{shift:true}); await sleep(300); log('3 pin A too →', await order());
   ipcMain.emit('tab',{},0); await goNew('d','Page d'); log('4 new tab opened while a pinned tab is current → D lands after the pinned group:', await order());
   ipcMain.emit('ui:move',{},0,3); await sleep(200); log('5a drag pinned C far right → clamped inside pinned group:', await order());
   ipcMain.emit('ui:move',{},2,0); await sleep(200); log('5b drag unpinned D to the far left → clamped after pinned group:', await order());
   ipcMain.emit('tab',{},2); key('PageDown',{shift:true}); await sleep(200); log('6a Ctrl+Shift+PageDown moves D right:', await order());
   key('PageUp',{shift:true}); key('PageUp',{shift:true}); key('PageUp',{shift:true}); await sleep(200); log('6b ×3 Ctrl+Shift+PageUp (stops at the pinned boundary):', await order());
   // rail drag & drop via real DOM events
   const rail=by('rail.html');
   await rail.executeJavaScript(`(()=>{const t=[...document.querySelectorAll('#r > .t')]; const dt=new DataTransfer(); const f=(el,n)=>el.dispatchEvent(new DragEvent(n,{dataTransfer:dt,bubbles:true,cancelable:true})); f(t[3],'dragstart'); f(t[2],'dragover'); f(t[2],'drop'); f(t[3],'dragend');})()`); await sleep(300);
   log('7 rail drag-and-drop (drag last tab onto the one before):', await order());
   // pinned tabs ignore Ctrl+W
   ipcMain.emit('tab',{},0); const n0=(await order()).split(' ').length; key('w'); await sleep(300);
   log('8 Ctrl+W on a pinned tab → tabs', n0, '→', (await order()).split(' ').length, '|', W().getTitle().split(' · ').slice(-1)[0]);
   key('p',{shift:true}); await sleep(200); key('w'); await sleep(400); log('   unpin then Ctrl+W closes it →', await order());
   // duplicate keeps history
   ipcMain.emit('tab',{},2); ipcMain.emit('go',{},U('d2'),false); await sleep(1000); ipcMain.emit('go',{},U('e'),false); await sleep(1000);
   key('d',{shift:true}); await sleep(1500);
   const copies=tabWc('e'); const dup=copies.find(w=>w.navigationHistory.canGoBack());
   log('9a duplicate (Ctrl+Shift+D): tabs showing /e:', copies.length, '| copy can go back:', !!dup, '| back target:', dup && dup.navigationHistory.getAllEntries().map(e=>e.url.replace(U(''),'/')).join(' ← '), '|', await order());
   ipcMain.emit('tab',{},0); const before=await order(); key('d',{shift:true}); await sleep(1500); log('9b duplicating a pinned tab → copy is unpinned and sits right after the pinned group:', await order());
   ipcMain.emit('tab',{},9999); ipcMain.emit('tab',{},-1); ipcMain.emit('tab',{},'x'); ipcMain.emit('ui:tab',{},null); log('9c bogus tab indexes ignored (no crash)');
   // mute
   const idx=(await rail.executeJavaScript(`[...document.querySelectorAll('#r > .t')].findIndex(d=>d.title.startsWith('Page e'))`)); ipcMain.emit('tab',{},idx);
   key('m',{shift:true}); await sleep(300); const target=tabWc('e').find(w=>w.isAudioMuted());
   log('10a Ctrl+Shift+M → exactly one /e tab muted:', tabWc('e').filter(w=>w.isAudioMuted()).length===1, '| tooltip:', await rail.executeJavaScript(`document.querySelectorAll('#r > .t')[${idx}].title`), '| badge:', await rail.executeJavaScript(`(document.querySelectorAll('#r > .t')[${idx}].querySelector('.bd')||{}).textContent`));
   key('m',{shift:true}); await sleep(200); log('10b again → none muted:', tabWc('e').every(w=>!w.isAudioMuted()), '| badge gone:', !(await rail.executeJavaScript(`!!document.querySelectorAll('#r > .t')[${idx}].querySelector('.bd')`)));
   // real audio
   await target.executeJavaScript(`(()=>{const c=new AudioContext(); const o=c.createOscillator(); o.frequency.value=440; o.connect(c.destination); o.start(); c.resume(); return c.state})()`, true);
   let aud=false; for(let i=0;i<40&&!aud;i++){ await sleep(150); aud=target.isCurrentlyAudible(); }
   await sleep(600); log('11a page playing sound → isCurrentlyAudible:', aud, '| badge in rail:', await rail.executeJavaScript(`(document.querySelectorAll('#r > .t')[${idx}].querySelector('.bd')||{}).textContent`));
   await rail.executeJavaScript(`document.querySelectorAll('#r > .t')[${idx}].querySelector('.bd').click()`); await sleep(500);
   log('11b click the ♪ badge → muted:', target.isAudioMuted(), '| badge now:', await rail.executeJavaScript(`(document.querySelectorAll('#r > .t')[${idx}].querySelector('.bd')||{}).textContent`), '| audible:', target.isCurrentlyAudible());
   fs.writeFileSync('/tmp/rail-top.png',(await rail.capturePage()).toPNG());
   // tab menu
   ipcMain.emit('ui:tabmenu',{},0); log('12 tab menu for the pinned tab:', menu.filter(m=>m.label).map(m=>m.label).join(' | '));
   const before2=await order(); menu.find(m=>m.label==='Close other tabs').click(); await sleep(500); log('   "Close other tabs" →', before2, '⇒', await order());
   await sleep(1500); log('13 session.json:', fs.readFileSync(path.join(UD,'session.json'),'utf8').replace(/"t":"[^"]*"/g,'').replace(/http:\/\/one.test:18083/g,''));
   app.quit();
  } else {
   const rail=by('rail.html'); await sleep(800);
   log('B1 after restart: order', await order(), '| pinned flags kept:', await rail.executeJavaScript(`[...document.querySelectorAll('#r > .t.pin')].length`), 'pinned tab(s)');
   app.quit();
  }
 } catch(e){ log('TEST ERROR', e); app.exit(1); }
});
require(require('path').join(__dirname, '..', '..', 'main.js'));
