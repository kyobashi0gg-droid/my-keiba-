/* CHARANIZE LAB only: local device storage, never uploaded. */
(() => {
 'use strict';
 const DB='charanize-lab-workspace-v1', STORE='workspace';
 const ACTIVE='active', PREVIOUS='previous';
 let db, revision, ready;
 const validRaces=races=>Array.isArray(races)&&races.every(r=>r&&Array.isArray(r.horses)&&r.horses.every(h=>h&&Array.isArray(h.runs)));
 function validate(x){
  if(!x||!Number.isSafeInteger(x.revision)||x.revision<0||!validRaces(x.races)||!Array.isArray(x.bench)||(x.previews!==undefined&&(!validRaces(x.previews)||x.previews.some(r=>r.source!=='db-preview'))))
   throw Error('保存データの形式を確認できません。元のデータは変更していません');
  return x;
 }
 function legacy(key){
  const raw=localStorage.getItem(key);
  return raw===null?[]:JSON.parse(raw);
 }
 function open(){
  return new Promise((resolve,reject)=>{
   const request=indexedDB.open(DB,1);
   let blocked=false;
   request.onupgradeneeded=()=>request.result.createObjectStore(STORE);
   request.onerror=()=>reject(request.error);
   request.onblocked=()=>{blocked=true;reject(Error('別のCHARANIZE LAB画面を閉じ、再読み込みしてください'));};
   request.onsuccess=()=>{if(blocked)request.result.close();else resolve(request.result);};
  });
 }
 function transact(change){
  return new Promise((resolve,reject)=>{
   const tx=db.transaction(STORE,'readwrite',{durability:'strict'});
   const store=tx.objectStore(STORE), get=store.get(ACTIVE);
   let result, failure;
   tx.oncomplete=()=>resolve(result);
   tx.onabort=()=>reject(failure||tx.error||Error('端末保存が中断されました'));
   get.onsuccess=()=>{
    try{
     const existing=get.result;
     result=change(existing===undefined?undefined:validate(existing));
     if(result!==existing){
      // Preserve the last committed snapshot atomically; never use it during startup.
      if(existing!==undefined)store.put(existing,PREVIOUS);
      store.put(result,ACTIVE);
     }
    }catch(error){failure=error;tx.abort();}
   };
  });
 }
 function init(){
  if(!ready)ready=(async()=>{
   db=await open();
   db.onversionchange=()=>db.close();
   const saved=await transact(existing=>{
    if(existing!==undefined)return existing;
    // Copy once. Even on failure, leave the original values intact.
    return validate({revision:0,races:legacy('charanize-lab-races-v11'),bench:legacy('charanize-bench-v2')});
   });
   revision=saved.revision;
   return saved;
  })();
  return ready;
 }
 async function write(fields){
  const expected=revision;
  const saved=await transact(existing=>{
   if(!existing||existing.revision!==expected)
    throw Error('別の画面で保存データが更新されました。再読み込みしてからやり直してください');
   return validate({...existing,...fields,revision:existing.revision+1});
  });
  revision=saved.revision;
  return saved;
 }
 function raceKey(r){
  const norm=v=>String(v??'').normalize('NFKC').trim();
  const [date,venue,no]=[norm(r.date),norm(r.venue),Number(norm(r.raceNo))];
  if(/^\d{4}-\d{2}-\d{2}$/.test(date)&&venue&&Number.isInteger(no)&&no>=1&&no<=12)
   return JSON.stringify([date,venue,no]);
  if(!norm(r.id))throw Error('識別できないレースが含まれています');
  return JSON.stringify([norm(r.id)]);
 }
 function merge(existing,incoming,replace=false){
  if(!validRaces(incoming)||!incoming.length||incoming.some(r=>r.source==='db-preview'))throw Error('正式な解析JSONのレース形式が違います。予習データはDBから再作成してください');
  const races=existing.slice(), positions=new Map(), ids=new Map();
  races.forEach((r,i)=>{
   const key=raceKey(r);
   if(!positions.has(key))positions.set(key,i);
   const id=String(r.id??'');
   if(id)ids.set(id,key);
  });
  const seen=new Set();
  let added=0, updated=0, conflicts=0;
  for(const r of incoming){
   const key=raceKey(r), id=String(r.id??'');
   if(seen.has(key)||(id&&ids.has(id)&&ids.get(id)!==key))
    throw Error('重複または不一致のレース識別子があるため取り込みを中止しました');
   seen.add(key);
   if(id)ids.set(id,key);
   if(!positions.has(key)){positions.set(key,races.length);races.push(r);added++;continue;}
   const i=positions.get(key);
   if(JSON.stringify(races[i])===JSON.stringify(r))continue;
   conflicts++;
   if(replace){
    // Do not replace ambiguous legacy duplicates or a fuller race with partial data.
    if(existing.some((old,j)=>j!==i&&raceKey(old)===key)||r.horses.length<races[i].horses.length)
     continue;
    races[i]=r;updated++;
   }
  }
  return {races,added,updated,conflicts};
 }
 window.CharanizeStorage={init,write,merge,validRaces};
})();
