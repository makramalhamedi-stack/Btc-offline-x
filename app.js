/* BTC Hybrid — Neon build (offline-first with update/manual modes) */
(() => {
  const LIBS = [
    { key: 'secp256k1.js', url: 'https://unpkg.com/@noble/secp256k1@3.0.0/index.js' },
    { key: 'sha256.js',    url: 'https://unpkg.com/@noble/hashes@1.4.0/sha256.js' },
    { key: 'ripemd160.js', url: 'https://unpkg.com/@noble/hashes@1.4.0/ripemd160.js' }
  ];
  const DB = 'btcHybridPro', STORE = 'files';
  const $ = id => document.getElementById(id);

  const splash = $('splash');
  const setupCard = $('setupCard');
  const appCard = $('appCard');

  const cpuRange = $('cpuRange'), cpuLabel = $('cpuLabel');
  cpuRange.addEventListener('input', () => cpuLabel.textContent = cpuRange.value + '%');

  // Online badge
  const nb = $('netBadge');
  function setNet() { nb.textContent = navigator.onLine ? 'الحالة: متصل' : 'الحالة: غير متصل'; }
  addEventListener('online', setNet); addEventListener('offline', setNet); setNet();

  // Theme toggle
  const themeBtn = $('themeBtn');
  const root = document.documentElement;
  const memTheme = localStorage.getItem('theme') || 'dark';
  if (memTheme === 'light') root.classList.add('light');
  themeBtn.onclick = () => {
    root.classList.toggle('light');
    localStorage.setItem('theme', root.classList.contains('light') ? 'light' : 'dark');
  };

  /* IndexedDB helpers */
  function idbOpen(){
    return new Promise((res, rej)=>{
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = e => e.target.result.createObjectStore(STORE);
      req.onsuccess = () => res(req.result);
      req.onerror = () => rej(req.error);
    });
  }
  function idbGet(db, key){ return new Promise((res, rej)=>{
    const tx=db.transaction(STORE,'readonly').objectStore(STORE).get(key);
    tx.onsuccess=()=>res(tx.result||null); tx.onerror=()=>rej(tx.error);
  }); }
  function idbSet(db, key, val){ return new Promise((res, rej)=>{
    const tx=db.transaction(STORE,'readwrite').objectStore(STORE).put(val,key);
    tx.onsuccess=()=>res(); tx.onerror=()=>rej(tx.error);
  }); }
  async function libsAvailable(){ const db=await idbOpen(); for (const l of LIBS) if(!(await idbGet(db,l.key))) return false; return true; }
  async function clearLibs(){ const db=await idbOpen(); const tx=db.transaction(STORE,'readwrite').objectStore(STORE); await Promise.all(LIBS.map(l=>new Promise((res)=>{ tx.delete(l.key).onsuccess=res; }))); }

  /* Setup controls */
  const libState = $('libState'), setupLog = $('setupLog'), p1 = $('p1');
  function slog(s){ setupLog.textContent = s; }
  function setP1(v){ p1.style.width = Math.max(0,Math.min(100,v)) + '%'; }

  $('btnManual').onclick = () => $('manualBox').classList.toggle('hidden');

  $('btnDownload').onclick = async () => {
    try{
      slog('بدء التنزيل…'); const db=await idbOpen(); let i=0;
      for (const lib of LIBS){
        i++; slog(`تحميل: ${lib.key} (${i}/${LIBS.length})`);
        const txt = await fetch(lib.url, {cache:'no-store'}).then(r=>r.text());
        await idbSet(db, lib.key, txt); setP1(i/LIBS.length*100);
      }
      libState.textContent = 'الحالة: مُحمّلة محليًا'; $('btnEnter').disabled=false; slog('تم التحميل. يمكنك الدخول.');
    }catch(e){ slog('خطأ: '+e.message); }
  };

  $('btnSaveLibs').onclick = async () => {
    const files = $('libFiles').files; if(!files.length){slog('اختر الملفات أولًا'); return;}
    const db=await idbOpen(); let i=0;
    for (const f of files){ i++; const txt=await f.text(); await idbSet(db,f.name,txt); setP1(i/files.length*100); }
    libState.textContent='الحالة: مُحمّلة محليًا'; $('btnEnter').disabled=false; slog('تم الحفظ اليدوي.');
  };

  $('btnClearLibs').onclick = async () => { await clearLibs(); libState.textContent='الحالة: غير مُحمّلة'; slog('تم حذف المكتبات.'); setP1(0); $('btnEnter').disabled=true; };

  $('btnEnter').onclick = () => { setupCard.classList.add('hidden'); appCard.classList.remove('hidden'); };

  (async()=>{
    libState.textContent = (await libsAvailable())? 'الحالة: مُحمّلة محليًا' : 'الحالة: غير مُحمّلة';
    $('btnEnter').disabled = !(await libsAvailable());
    setTimeout(()=>splash.classList.remove('show'), 400);
  })();

  /* App logic */
  const p2=$('p2'), logEl=$('log'), s_total=$('s_total'), s_rem=$('s_rem'), s_rate=$('s_rate'), s_cd=$('s_cd');
  function setP2(v){ p2.style.width = Math.max(0,Math.min(100,v)) + '%'; }
  function log(t){ logEl.textContent = t; }

  async function buildWorker(){
    const db=await idbOpen(); let bundle='';
    for (const l of LIBS){ const src=await idbGet(db,l.key); if(!src) throw new Error('مكتبة مفقودة: '+l.key); bundle += '\n/* ===== '+l.key+' ===== */\n'+src+'\n'; }
    const core = `
      const secp = self.secp256k1 || (self.exports && self.exports.secp256k1);
      const { sha256 } = self; const { ripemd160 } = self;
      const ALPH="123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
      function base58(b){ let x=0n; for(const v of b)x=(x<<8n)+BigInt(v); let o=''; while(x>0n){const m=Number(x%58n);x/=58n;o=ALPH[m]+o;} for(const v of b){if(v===0)o='1'+o;else break;} return o; }
      function b58check(p){ const c1=sha256(p); const c2=sha256(c1).slice(0,4); const a=new Uint8Array(p.length+4); a.set(p); a.set(c2,p.length); return base58(a); }
      function hexToBig(h){ h=h.trim().toLowerCase().replace(/^0x/,''); if(h.length>64) throw new Error('hex>64'); while(h.length<64) h='0'+h; return BigInt('0x'+h); }
      function bigToPriv(i){ let h=i.toString(16); while(h.length<64) h='0'+h; const out=new Uint8Array(32); for(let k=0;k<32;k++) out[k]=parseInt(h.slice(k*2,k*2+2),16); return out; }
      function pubCompressed(priv){ const hex=[...priv].map(b=>b.toString(16).padStart(2,'0')).join(''); return secp.getPublicKey(hex,true); }
      function addressFromPriv(priv){ const pub=pubCompressed(priv); const h1=sha256(pub); const h2=ripemd160(h1); const payload=new Uint8Array(h2.length+1); payload[0]=0x00; payload.set(h2,1); return b58check(payload); }
      class IntervalSet{ constructor(){ this.iv=[]; } addRange(s,e){ if(e<s){const t=s;s=e;e=t;} let i=0; while(i<this.iv.length && this.iv[i][1]+1n<s) i++; let ns=s,ne=e; while(i<this.iv.length && this.iv[i][0]-1n<=ne){ ns=ns<this.iv[i][0]?ns:this.iv[i][0]; ne=ne>this.iv[i][1]?ne:this.iv[i][1]; this.iv.splice(i,1);} this.iv.splice(i,0,[ns,ne]); } addSingle(x){this.addRange(x,x);} total(){return this.iv.reduce((a,[s,e])=>a+(e-s+1n),0n);} isChecked(x){ let lo=0,hi=this.iv.length-1; while(lo<=hi){ const m=(lo+hi)>>1,[s,e]=this.iv[m]; if(x<s)hi=m-1; else if(x>e)lo=m+1; else return true;} return false; } toText(){return this.iv.map(([s,e])=>\`\${s}:\${e}\`).join('\\n');} load(t){this.iv=[]; if(!t)return; for(const ln of t.split(/\\r?\\n/)){const u=ln.trim(); if(!u)continue; const[a,b]=u.split(':'); this.addRange(BigInt(a),BigInt(b));}} }
      class Sampler{ constructor(st,en){ this.start=st; this.N=Number(en-st+1n); this.remaining=this.N; this.sw=new Map(); } draw(){ if(this.remaining<=0) throw new Error('exhausted'); const r=Math.floor(Math.random()*this.remaining); const val=this.sw.has(r)?this.sw.get(r):r; const last=this.remaining-1; const tail=this.sw.has(last)?this.sw.get(last):last; this.sw.set(r,tail); this.remaining--; return this.start+BigInt(val); } }
      let running=false,_dq=[];
      function waitDecision(ms){ return new Promise(res=>{ const t0=performance.now(); const tick=()=>{ if(_dq.length) return res(_dq.shift()); if(performance.now()-t0>=ms) return res(null); setTimeout(tick,50); }; tick(); }); }
      onmessage = async (e)=>{
        const {type,cfg,saved}=e.data;
        if(type==='decision'){ _dq.push(e.data.value); return; }
        if(type==='stop'){ running=false; return; }
        if(type==='start'){
          const st=hexToBig(cfg.startHex), en=hexToBig(cfg.endHex);
          const sampler=new Sampler(st,en); const intervals=new IntervalSet(); intervals.load(saved||'');
          const targets=new Set(cfg.targets);
          running=true; let phase=0, autosaveEvery=5000, ops=0;
          outer: while(running && sampler.remaining>0){
            phase++; let checked=0; const toCheck=Math.min(cfg.phaseLimit, sampler.remaining); const t0=performance.now();
            while(checked<toCheck && running){
              const batch=Math.min(cfg.blockSize, toCheck-checked); const w0=performance.now();
              for(let i=0;i<batch && running;i++){
                const idx=sampler.draw(); if(intervals.isChecked(idx)) continue;
                const priv=bigToPriv(idx); const addr=addressFromPriv(priv);
                intervals.addSingle(idx); ops++; checked++;
                if(targets.has(addr)){
                  const hexPriv=[...priv].map(b=>b.toString(16).padStart(2,'0')).join('');
                  postMessage({type:'notify', data: {addr,hexPriv}}); postMessage({type:'finalsave', data: intervals.toText()});
                  running=false; break outer;
                }
              }
              const dt=(performance.now()-t0)/1000, rate=checked/dt||0;
              postMessage({type:'progress', data:{phaseChecked:checked, toCheck, totalSaved:Number(intervals.total()), remaining:sampler.remaining, rate}});
              if(ops>=autosaveEvery){ ops=0; postMessage({type:'autosave', data: intervals.toText()}); }
              const util=Math.max(.05, Math.min(1.0, cfg.cpuUtil)); const work=performance.now()-w0; const sleep=work*(1-util)/util; if(sleep>0) await new Promise(r=>setTimeout(r,sleep));
            }
            postMessage({type:'autosave', data: intervals.toText()}); postMessage({type:'phase-end'});
            let decision='y'; for(let s=cfg.timeoutSec; s>0; s--){ if(!running) break; postMessage({type:'countdown', data:s}); const got=await waitDecision(1000); if(got){ decision=got; break; } }
            if(!running) break; if(decision!=='y'){ running=false; break; }
          }
          postMessage({type:'done'});
        }
      };
    `;
    const blob = new Blob([bundle + '\n/* ===== worker core ===== */\n' + core], {type:'text/javascript'});
    return new Worker(URL.createObjectURL(blob));
  }

  let worker=null, rangeKey=null;

  $('btnUpdateLibs').onclick = () => { setupCard.classList.remove('hidden'); appCard.classList.add('hidden'); };

  $('btnStart').onclick = async () => {
    if(!await libsAvailable()){ alert('حمّل المكتبات أولًا'); return; }
    const cfg = {
      startHex: $('startHex').value.trim(),
      endHex: $('endHex').value.trim(),
      targets: $('targets').value.split(/\\r?\\n/).map(s=>s.trim()).filter(Boolean),
      phaseLimit: Number($('phaseLimit').value||2000000),
      blockSize: Number($('blockSize').value||10000),
      timeoutSec: Number($('timeoutSec').value||900),
      cpuUtil: Number($('cpuRange').value)/100,
      mainnet: true, compressed: true
    };
    if(!cfg.startHex || !cfg.endHex || cfg.targets.length===0){ log('أدخل البداية/النهاية والعناوين'); return; }
    rangeKey = `ranges:${cfg.startHex}:${cfg.endHex}`;
    const saved = localStorage.getItem(rangeKey)||'';
    $('btnStart').disabled=true; $('btnStop').disabled=true; setTimeout(()=>{$('btnStop').disabled=false;}, 300); // small delay
    setP2(0); log('تشغيل العامل…');
    worker = await buildWorker();
    worker.postMessage({type:'start', cfg, saved});
    worker.onmessage = e => {
      const {type, data} = e.data;
      if(type==='progress'){
        const {phaseChecked,toCheck,totalSaved,remaining,rate} = data;
        setP2(phaseChecked/toCheck*100);
        $('s_total').textContent = totalSaved; $('s_rem').textContent = remaining; $('s_rate').textContent = rate?rate.toFixed(1)+'/ث':'—';
      } else if(type==='phase-end'){ $('btnContinue').disabled=false; }
      else if(type==='countdown'){ $('s_cd').textContent = data; }
      else if(type==='autosave' || type==='finalsave'){ localStorage.setItem(rangeKey, data); }
      else if(type==='notify'){
        const {addr,hexPriv} = data;
        log('✅ تطابق!\\nالعنوان: '+addr+'\\nالمفتاح: 0x'+hexPriv);
        const beep=$('beep'); beep.currentTime=0; beep.play().catch(()=>{});
        if(navigator.vibrate) navigator.vibrate([150,80,150]);
        if('Notification' in window && Notification.permission==='granted') new Notification('مفتاح مطابق', {body: addr});
      } else if(type==='done'){ finish(); }
    };
  };

  $('btnContinue').onclick = ()=>{ if(worker) worker.postMessage({type:'decision', value:'y'}); $('btnContinue').disabled=true; $('s_cd').textContent='—'; };
  $('btnStop').onclick = ()=>{ if(worker){ worker.postMessage({type:'stop'}); worker.terminate(); finish(); } };

  function finish(){
    $('btnStart').disabled=false; $('btnStop').disabled=true; $('btnContinue').disabled=true;
    setP2(0); $('s_cd').textContent='—';
    log('انتهى التشغيل / توقّف.');
  }

  // Ask for Notification permission (optional)
  if('Notification' in window && Notification.permission==='default'){ try{ Notification.requestPermission(); }catch(e){} }
})();
