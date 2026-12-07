// Store rollback snapshots outside localStorage; keep the main transaction alive
// until the backup transaction has durably completed. Never write if backup fails.
async function saveKeibaImportBackup(kind,tx,hs,horses,runs,plan,batch,apply){
 const horseKeys=new Set(plan.horseWrites.map(h=>h.key)),runIds=new Set(plan.writes.map(r=>r.id));
 const snapshot={kind,at:new Date().toISOString(),batch,
  horses:horses.filter(h=>horseKeys.has(h.key)),runs:runs.filter(r=>runIds.has(r.id)),
  newHorseKeys:plan.horseWrites.filter(h=>!horses.some(x=>x.key===h.key)).map(h=>h.key),
  newRunIds:plan.writes.filter(r=>!runs.some(x=>x.id===r.id)).map(r=>r.id)};
 let active=true,db,ready=false,resolveApply,rejectApply;
 const applied=new Promise((ok,no)=>{resolveApply=ok;rejectApply=no;});applied.catch(()=>{});
 const keepAlive=()=>{if(!active)return;try{const q=hs.get('__keiba_backup_keepalive__');q.onsuccess=()=>{if(!active)return;if(ready){try{apply();resolveApply();}catch(e){rejectApply(e);}return;}keepAlive();};q.onerror=()=>rejectApply(q.error);}catch(e){rejectApply(e);}};
 keepAlive();
 try{
  db=await new Promise((ok,no)=>{const q=indexedDB.open('my-keiba-import-backups-v1',1);q.onupgradeneeded=()=>{q.result.createObjectStore('snapshots',{keyPath:'kind'});};q.onsuccess=()=>ok(q.result);q.onerror=()=>no(q.error);q.onblocked=()=>no(Error('バックアップDBが使用中です'));});
  await new Promise((ok,no)=>{const t=db.transaction('snapshots','readwrite');t.oncomplete=ok;t.onabort=()=>no(t.error||Error('バックアップ保存中止'));t.onerror=()=>no(t.error||Error('バックアップ保存失敗'));t.objectStore('snapshots').put(snapshot);});
  ready=true;await applied;
 }finally{active=false;db?.close();}
}
(()=>{
 const $=id=>document.getElementById(id),button=$('batchImport'),status=$('batchStatus');let feed;
 const reqP=r=>new Promise((resolve,reject)=>{r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error)});

 const PRIVATE_ORIGIN='https://my-keiba-private-batch.kyobashi0-gg.chatgpt.site';
 function load(){
  const nonce=crypto.randomUUID();
  const popup=window.open(PRIVATE_ORIGIN+'/bridge','_blank');
  if(!popup)throw Error('本人用の受け取り画面を開けません。ブラウザでこのサイトのポップアップを許可してください。');
  return new Promise((resolve,reject)=>{
   let timer, poll, requested=false;
   function done(error,data){
    clearTimeout(timer);clearInterval(poll);window.removeEventListener('message',receive);
    try{if(!popup.closed)popup.close();}catch{}
    if(error)reject(error);else resolve(data);
   }
   function receive(e){
    if(e.origin!==PRIVATE_ORIGIN||e.source!==popup)return;
    if(e.data?.type==='keiba-private-ready'&&!requested){
     requested=true;popup.postMessage({type:'keiba-private-request',nonce},PRIVATE_ORIGIN);return;
    }
    if(e.data?.type!=='keiba-private-response'||e.data.nonce!==nonce||!requested)return;
    if(e.data.error){done(Error(String(e.data.error)));return;}
    try{done(null,KeibaBatchCore.validate(e.data.payload));}catch(err){done(err);}
   }
   window.addEventListener('message',receive);
   poll=setInterval(()=>{if(popup.closed)done(Error('本人用の受け取り画面が閉じられました。DBは変更していません。'));},800);
   timer=setTimeout(()=>done(Error('本人用の応答がありません。ChatGPTで本人確認後、もう一度お試しください。')),240000);
  });
 }
 function planWithoutOverwrite(data,horses,runs,at){
  const original=KeibaBatchCore.plan(data,horses,runs,at);
  const existing=new Set(runs.map(r=>r.id));
  const writes=original.writes.filter(r=>!existing.has(r.id));
  const additions=new Set(writes.map(r=>r.horseKey));
  const summary=original.summary.map(h=>({...h,kind:h.addedRuns?h.kind:'same',existingUpdatedRuns:0}));
  return {writes,horseWrites:original.horseWrites.filter(h=>additions.has(h.key)),summary};
 }
 function preview(data){
 const n=data.horses.reduce((sum,h)=>sum+h.runs.length,0);
 $('batchPreview').textContent=`${data.label}：取り込み可能 ${data.horses.length}頭・${n}走`+(data.unavailable?.length?` / 原本未取得 ${data.unavailable.length}頭`:'')+(data.note?`。${data.note}`:'');
 let details=$('batchDetails');if(!details){details=document.createElement('details');details.id='batchDetails';details.className='note';$('batchPreview').after(details);}
 details.replaceChildren();const title=document.createElement('summary');title.textContent='対象馬・未取得の内訳';details.append(title);
 const list=document.createElement('div');list.style.whiteSpace='pre-wrap';
 list.textContent=[...(data.races||[]).map(r=>`${r.track}${r.raceNo}R：${r.horses.length}頭`),'',...data.horses.map(h=>`${h.name}：${h.runs.length}走`),...(data.unavailable||[]).map(h=>`${(h.races||[]).join('/')} ${h.name}：${h.reason}`)].join('\n');details.append(list);
 }
 button.onclick=async()=>{
  button.disabled=true;status.textContent='本人用データを確認しています。ログイン画面が出た場合は、ChatGPTで本人確認してください。';let db;
  try{
   feed=await load();preview(feed);
   db=await reqP(indexedDB.open('my-keiba-horse-db-v1',1));
   const tx=db.transaction(['horses','runs'],'readwrite');
   const done=new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error('登録を中止しました'));});done.catch(()=>{});
   let plan,total;
   try{
    const hs=tx.objectStore('horses'),rs=tx.objectStore('runs');
    const [horses,runs]=await Promise.all([reqP(hs.getAll()),reqP(rs.getAll())]);
    plan=planWithoutOverwrite(feed,horses,runs,new Date().toISOString());total=horses.length+plan.summary.filter(h=>h.kind==='new').length;
    if(plan.horseWrites.length||plan.writes.length){
     await saveKeibaImportBackup('batch',tx,hs,horses,runs,plan,feed.id,()=>{for(const h of plan.horseWrites)hs.put(h);for(const r of plan.writes)rs.put(r);});
    }
   }catch(e){try{tx.abort()}catch{}await done.catch(()=>{});throw e;}
   await done;
   try{const old=JSON.parse(localStorage.getItem('my-keiba-db-import-audit-v1')||'[]');localStorage.setItem('my-keiba-db-import-audit-v1',JSON.stringify([...plan.summary,...old.filter(h=>!plan.summary.some(n=>n.key===h.key))].slice(0,80)));}catch{}
   $('horseImportStatus').textContent=`MY KEIBA LABと共通DB：${total}頭登録済み`;
   const s=plan.summary;status.textContent=`登録完了：新規 ${s.filter(h=>h.kind==='new').length}頭 / 更新 ${s.filter(h=>h.kind==='update').length}頭 / 変更なし ${feed.horses.length-s.filter(h=>h.kind!=='same').length}頭。${s.length===1?s.map(h=>`${h.name} ${h.afterRuns}走（追加${h.addedRuns}走）`).join('、'):`過去走追加 ${s.reduce((n,h)=>n+h.addedRuns,0)}走・既存走更新 ${s.reduce((n,h)=>n+h.existingUpdatedRuns,0)}走`}`;
   window.dispatchEvent(new CustomEvent('mykeiba:horse-db-updated'));
   $('loadDb').click();
  }catch(e){status.textContent='取り込みできませんでした：'+e.message;}
  finally{db?.close();button.disabled=false;}
 };
 $('batchPreview').textContent='本人用の追加データを取り込みます。ファイルの選択は不要です。';
 button.disabled=false;
 status.textContent='ボタンを押すと、既存の戦績を上書きせずにこのブラウザの馬DBに登録します。';
})();

;(()=>{
 const $=id=>document.getElementById(id), anchor=$('batchImport').closest('section');
 const section=document.createElement('section');section.className='card db-import';
 section.innerHTML='<div class="db-import-head"><div><small>AI JSON IMPORT</small><strong>AI取得JSON取り込み</strong></div></div><p class="note">ミューズ・ドッツ等のJSON。既存走は上書きせず、新しい日付のみ追加します。</p><input id="aiJsonFiles" type="file" accept=".json,application/json" multiple><textarea id="aiJsonText" rows="5" placeholder="JSONを直接貼り付け（ファイルとの併用不可）" style="width:100%;box-sizing:border-box"></textarea><button id="aiJsonPreview" type="button">登録前確認</button> <button id="aiJsonCommit" class="primary" type="button" disabled>確認済みデータを登録</button><pre id="aiJsonStatus" role="status" aria-live="polite" style="white-space:pre-wrap;overflow-wrap:anywhere"></pre>';
 anchor.after(section);
 const status=$('aiJsonStatus'), commit=$('aiJsonCommit'), preview=$('aiJsonPreview');
 const map={'日付':'date','レース名':'raceName','着順':'finish','頭数':'fieldSize','33ラップ':'lap33','開催':'track','芝ダ':'surface','距離':'distance','状':'going','枠番':'frame','オッズ':'odds','タイム':'time','上り':'agari','通過':'positions','ペース':'pace','レース総評':'review','体重':'weight','斤':'carriedWeight','騎手名':'jockey','印':'sex','調教採点':'trainingScore','着差':'margin'};
 const date=v=>String(v??'').replace(/\s/g,'').replace(/^(\d{4})[.\/-](\d{1,2})[.\/-](\d{1,2})$/,(_,y,m,d)=>y+'-'+m.padStart(2,'0')+'-'+d.padStart(2,'0'));
 const norm=v=>String(v??'').replace(/[\s　・･]/g,'');
 function convert(inputs){
  const horses=inputs.flatMap(x=>Array.isArray(x)?x:Array.isArray(x.horses)?x.horses:Array.isArray(x['競走馬'])?x['競走馬']:[x]).map(h=>{
   if(!Array.isArray(h['戦績']))throw Error('戦績配列がありません');
   const runs=h['戦績'].map(raw=>{
    const r={};for(const [a,b] of Object.entries(map))if(raw[a]!=null&&String(raw[a]).trim()!=='')r[b]=raw[a];
    r.date=date(r.date);if(!/^\d{4}-\d{2}-\d{2}$/.test(r.date)||new Date(r.date+'T00:00:00Z').toISOString().slice(0,10)!==r.date)throw Error('日付不正');
    if(!r.distance||Number(r.distance)<=0||!r.finish||!r.surface||!r.track)throw Error('必須戦績項目不足');
    r.going=({'稍':'稍重','不':'不良'})[r.going]||r.going;
    const cls=String(r.raceName||'').match(/新馬|未勝利|[123１１２３]勝|オープン|OP|[GＧ][123１２３]|[LＬ]$/);if(cls)r.raceClass=cls[0].normalize('NFKC');
    return r;
   });return {name:h['馬名'],registrationNo:String(h['血統登録番号']??''),sourceUrl:h['取得元URL']||'',runs};
  });return KeibaBatchCore.validate({format:'MYKEIBA_HORSE_BATCH_V1',id:'ai-json-'+new Date().toISOString(),horses});
 }
 const req=r=>new Promise((ok,no)=>{r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)});
 let pending=null, signature='';
 function safePlan(data,horses,runs){
  const notes=[],fresh=[];
  for(const h of data.horses){
   const matches=horses.filter(x=>x.registrationNo===h.registrationNo),names=horses.filter(x=>norm(x.nameKey||x.name)===norm(h.name));
   if(matches.length>1||names.length>1||names.some(x=>x.registrationNo&&x.registrationNo!==h.registrationNo)||matches.some(x=>norm(x.name)!==norm(h.name)))throw Error(h.name+'：馬名・登録番号の照合要確認');
   const old=matches[0]||names[0];const existing=runs.filter(r=>r.horseKey===old?.key);const next=[];
   for(const r of h.runs){const same=existing.filter(x=>date(x.date)===r.date);if(same.length>1)throw Error(h.name+'：既存同日重複 '+r.date);
    if(same.length){const diff=Object.keys(r).filter(k=>k!=='date'&&String(same[0][k]??'')!==String(r[k]??''));notes.push(h.name+' '+r.date+' 既存保持'+(diff.length?'（差異・欠損: '+diff.join(', ')+'）':''));}
    else next.push(r);
   }if(next.length)fresh.push({...h,runs:next});
  }
  const p=fresh.length?KeibaBatchCore.plan({...data,horses:fresh},horses,runs,new Date().toISOString()):{writes:[],horseWrites:[],summary:[]};
  return {...p,notes};
 }
 async function inspect(data,write=false){
  const db=await req(indexedDB.open('my-keiba-horse-db-v1',1));
  try{
   const tx=db.transaction(['horses','runs'],write?'readwrite':'readonly'),hs=tx.objectStore('horses'),rs=tx.objectStore('runs');
   const done=new Promise((ok,no)=>{tx.oncomplete=ok;tx.onabort=()=>no(tx.error||Error('登録中止'));tx.onerror=()=>no(tx.error)});done.catch(()=>{});
   try{
    const [horses,runs]=await Promise.all([req(hs.getAll()),req(rs.getAll())]);const p=safePlan(data,horses,runs);
    const sig=JSON.stringify([p.writes.map(({importedAt,...r})=>r),p.notes,p.summary.map(h=>[h.key,h.beforeRuns,h.afterRuns])]);
    if(write){if(sig!==signature)throw Error('DBが変更されました。再確認してください');
     if(p.writes.length){await saveKeibaImportBackup('ai',tx,hs,horses,runs,p,data.id,()=>{for(const h of p.horseWrites)hs.put(h);for(const r of p.writes)rs.put(r);});}
    }else signature=sig;
    await done;return p;
   }catch(e){try{tx.abort()}catch{}await done.catch(()=>{});throw e;}
  }finally{db.close()}
 }
 const reset=()=>{pending=null;commit.disabled=true};$('aiJsonFiles').onchange=reset;$('aiJsonText').oninput=reset;
 preview.onclick=async()=>{reset();preview.disabled=true;try{const files=[...$('aiJsonFiles').files],str=$('aiJsonText').value.trim();if(files.length&&str)throw Error('ファイルか貼り付けの一方を選択');const inputs=files.length?await Promise.all(files.map(async f=>JSON.parse(await f.text()))):[JSON.parse(str)];const data=convert(inputs),p=await inspect(data);pending=data;status.textContent=['確認：'+data.horses.length+'頭・'+data.horses.reduce((n,h)=>n+h.runs.length,0)+'件','新規 '+p.summary.filter(h=>h.kind==='new').length+'頭／追加 '+p.writes.length+'件／既存保持 '+p.notes.length+'件',...data.horses.map(h=>h.name+' '+h.runs.length+'件'),...p.notes].join('\n');commit.disabled=!p.writes.length;}catch(e){status.textContent='確認失敗：'+e.message;}finally{preview.disabled=false}};
 commit.onclick=async()=>{if(!pending)return;commit.disabled=true;preview.disabled=true;try{const p=await inspect(pending,true);status.textContent='登録完了：追加 '+p.writes.length+'件／既存保持 '+p.notes.length+'件';window.dispatchEvent(new CustomEvent('mykeiba:horse-db-updated'));$('loadDb').click();}catch(e){status.textContent='登録失敗：'+e.message;}finally{reset();preview.disabled=false}};
})();
