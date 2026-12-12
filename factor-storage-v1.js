/* Independent factor results: one record per race. Never rewrite the localStorage aggregate. */
(() => {
  'use strict';
  const DB='my-keiba-lapkun-factor-results-v1', STORE='results', LEGACY='my-keiba-lapkun-factors-v2';
  const norm=v=>String(v||'').normalize('NFKC').replace(/[\s　・･]/g,'').trim();
  const key=r=>[r.v3DateLabel||r.date||'',r.track,r.raceNo,r.raceName].map(norm).join('|');
  const valid=v=>v?.version===2&&Array.isArray(v.horses)&&Array.isArray(v.scenarios);
  const newer=(a,b)=>valid(a)&&(!valid(b)||(Date.parse(a.updatedAt)||0)>(Date.parse(b.updatedAt)||0));
  let db, ready;
  const cache=new Map(), pending=new Map();
  function open(){
    return new Promise((resolve,reject)=>{
      const q=indexedDB.open(DB,1);let blocked=false;
      q.onupgradeneeded=()=>q.result.createObjectStore(STORE);
      q.onerror=()=>reject(q.error);
      q.onblocked=()=>{blocked=true;reject(Error('別のMY KEIBA画面を閉じて再読み込みしてください'));};
      q.onsuccess=()=>{if(blocked){q.result.close();return;}resolve(q.result);};
    });
  }
  function tx(mode,work){
    return new Promise((resolve,reject)=>{
      const t=db.transaction(STORE,mode),s=t.objectStore(STORE);
      let failure;
      t.oncomplete=()=>resolve();
      t.onabort=()=>reject(failure||t.error||Error('分析結果の保存が中断されました'));
      const safe=fn=>{try{fn();}catch(e){failure=e;t.abort();}};
      safe(()=>work(s,safe));
    });
  }
  async function migrate(){
    const raw=localStorage.getItem(LEGACY);
    if(raw==null)return;
    let old;
    try{old=JSON.parse(raw);}catch{throw Error('旧分析データの形式を確認できません。元データは保持しています');}
    if(!old||typeof old!=='object'||Array.isArray(old)||Object.values(old).some(v=>!valid(v)))throw Error('旧分析データの形式を確認できません。元データは保持しています');
    await tx('readwrite',(s,safe)=>{
      // Keep an exact copy as well as independently addressable race records.
      const archive=s.get('migration:original');
      archive.onsuccess=()=>safe(()=>{if(archive.result===undefined)s.put(raw,'migration:original');});
      for(const [k,v] of Object.entries(old)){
        const q=s.get('race:'+k);
        q.onsuccess=()=>safe(()=>{if(newer(v,q.result))s.put(v,'race:'+k);});
      }
    });
    // Only release the old quota after the committed migration. If another tab
    // changed the aggregate during migration, leave it untouched.
    if(localStorage.getItem(LEGACY)===raw)localStorage.removeItem(LEGACY);
  }
  function init(){
    if(!ready)ready=(async()=>{
      db=await open();
      db.onversionchange=()=>{db.close();ready=null;cache.clear();};
      await migrate();
    })().catch(e=>{db?.close();db=null;ready=null;throw e;});
    return ready;
  }
  function read(k){
    if(cache.has(k))return Promise.resolve(cache.get(k));
    if(pending.has(k))return pending.get(k);
    const p=init().then(async()=>{
      let value;
      await tx('readonly',s=>{const q=s.get('race:'+k);q.onsuccess=()=>{value=q.result;};});
      if(!cache.has(k))cache.set(k,valid(value)?value:null);
      return cache.get(k);
    }).finally(()=>pending.delete(k));
    pending.set(k,p);return p;
  }
  async function preload(races){
    await init();
    const keys=new Set(races.map(key));
    await Promise.all([...keys].map(read));
    // Only current races are preloaded; historical records stay on disk.
  }
  async function save(r,v){
    if(!valid(v))throw Error('独立4評価データの形式が不正です');
    const k=key(r);
    await init();
    await tx('readwrite',s=>{s.put(v,'race:'+k);});
    cache.set(k,v);
  }
  function peek(r){
    const v=cache.get(key(r)),embedded=r.v76Factors;
    return valid(v)&&!newer(embedded,v)?v:valid(embedded)?embedded:null;
  }
  window.MyKeibaFactorStore={init,preload,save,peek,ensure:r=>read(key(r)),has:r=>cache.has(key(r))};
})();
