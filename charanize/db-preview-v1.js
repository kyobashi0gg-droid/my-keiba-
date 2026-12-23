/* Private forecast preparation. Reads only local IndexedDB; no network calls.
   Current card comes from MY KEIBA LAB; actual historical index values come only
   from CHARANIZE DB LAB. Known newer races without indices remain gaps. */
(function(root){
'use strict';
const VENUES={東:'東京',中:'中山',京:'京都',阪:'阪神',名:'中京',新:'新潟',小:'小倉',福:'福島',札:'札幌',函:'函館'};
const CODES=Object.fromEntries(Object.entries(VENUES).map(([k,v])=>[v,k]));
const KEYS=['nige','sen','tsui','ashi','gear'];
const norm=x=>String(x??'').normalize('NFKC').replace(/\s+/g,'');
function day(x){
 const m=norm(x).match(/^(\d{4})[-/年](\d{1,2})[-/月](\d{1,2})(?:日|$|[（(])/);
 if(!m)return '';
 const d=m[1]+'-'+m[2].padStart(2,'0')+'-'+m[3].padStart(2,'0'),n=Date.parse(d);
 return Number.isFinite(n)&&new Date(n).toISOString().slice(0,10)===d?d:'';
}
function cardDate(r,target,now){
 const labels=[r.date,r.v3DateLabel].filter(Boolean);
 const full=labels.map(day).filter(Boolean);
 if(full.length)return full.every(x=>x===target);
 if(Math.abs(now-Date.parse(target+'T12:00:00+09:00'))>30*86400000)return false;
 const dt=new Date(target+'T00:00:00Z');
 return labels.some(x=>{
  const m=norm(x).match(/^(\d{1,2})\/(\d{1,2})\(([日月火水木金土])\)$/);
  return m&&+m[1]===dt.getUTCMonth()+1&&+m[2]===dt.getUTCDate()&&m[3]==='日月火水木金土'[dt.getUTCDay()];
 });
}
const venue=x=>VENUES[norm(x)]||Object.values(VENUES).find(v=>norm(x).includes(v))||VENUES[norm(x).match(/^\d+([東京阪名中新福小函札])/)?.[1]]||'';
const positive=x=>Number.isInteger(Number(x))&&Number(x)>0?Number(x):null;
const metric=x=>typeof x==='number'&&Number.isFinite(x)?x:null;
const dateKey=r=>[r.date,r.venue,r.raceNo].join('|');
function cards(workspace,target,now=Date.now()){
 if(day(target)!==target)throw Error('開催日を指定してください');
 if(!Array.isArray(workspace?.races))throw Error('MY KEIBA LABの出馬表を確認できません');
 return workspace.races.filter(r=>cardDate(r,target,now));
}
function mapNames(items,getName){
 const map=new Map();
 for(const obj of items){const k=norm(getName(obj));if(!k)continue;const a=map.get(k)||[];a.push(obj);map.set(k,a);}
 return map;
}
function makeRuns(chara,known,target){
 const byDay=new Map();
 const add=(r,from)=>{
  const d=day(r.date);if(!d||d>=target)return;
  const v=venue(r.venue),sf=norm(r.surface),dist=positive(r.distance);
  if(!v||!['芝','ダ','障'].includes(sf)||!dist)return;
  const row={...r,date:d,venue:v,surface:sf,distance:dist,from};
  const rows=byDay.get(d)||[];rows.push(row);byDay.set(d,rows);
 };
 for(const r of chara||[])if(Array.isArray(r))add({date:r[0],venue:r[1],raceNo:positive(r[2]),surface:r[3],distance:r[4],going:r[5],finish:r[6],passing:r[7],final3f:r[8],values:r[9],className:r[10]},'index');
 for(const r of known||[])add(r,'history');
 return [...byDay.entries()].sort((a,b)=>b[0].localeCompare(a[0])).slice(0,5).map(([d,rows],i)=>{
  const signatures=new Set(rows.map(r=>[r.venue,r.surface,r.distance].join('|')));
  const indexed=rows.filter(r=>r.from==='index');
  const numbers=new Set(rows.map(r=>r.raceNo).filter(Boolean));
  const conflict=signatures.size!==1||numbers.size>1||indexed.length>1;
  const r=conflict?null:indexed[0]||rows[0];
  const vals=r&&Array.isArray(r.values)?r.values:[];
  const indices=Object.fromEntries(KEYS.map((k,j)=>[k,{rank:null,value:metric(vals[j])}]));
  const hasIndex=Object.values(indices).some(v=>v.value!==null);
  return {seq:i+1,date:d.replace(/-/g,'').slice(2),fullDate:d,where:r?CODES[r.venue]+(r.raceNo?r.raceNo+'R':''):null,
   surfaceDistance:r?r.surface+String(r.distance/100):null,distance:r?.distance??null,going:r?.going??null,
   finish:positive(r?.finish),margin:null,passing:r?.passing??'',final3f:metric(r?.final3f),
   raw:d+(conflict?' 照合不一致・指数保留':hasIndex?' DB登録指数':' 指数未登録'),
   summary:r?.className||'',indices,previewMissing:!hasIndex,previewConflict:conflict};
 });
}
function compile(workspace,pack,target,knownByName=new Map(),now=Date.now()){
 if(!pack?.horses||typeof pack.horses!=='object'||Array.isArray(pack.horses))throw Error('CHARANIZE DB LABの保存形式を確認できません');
 const current=cards(workspace,target,now),names=mapNames(Object.entries(pack.horses),x=>x[0]),out=[],skipped=[],used=new Set();
 for(const card of current){
  const v=venue(card.track),no=positive(card.raceNo),course=norm(card.v3Course||card.course||card.condition).match(/^(芝|ダ)(\d{3,4})(?:m|$)/);
  const label=(v||card.track||'不明')+String(card.raceNo||'?')+'R';
  if(!v||!no||no>12||!course||!Array.isArray(card.horses)||!card.horses.length){skipped.push(label+' 条件不明または対象外');continue;}
  const key=[target,v,no].join('|');
  if(used.has(key))throw Error(label+' の出馬表が重複しています。MY KEIBA LABで確認してください');
  used.add(key);
  const nset=new Set(),nrs=new Set();
  const horses=card.horses.map(h=>{
   const name=String(h.name||'').trim(),k=norm(name),number=positive(h.number);
   if(!k||nset.has(k))throw Error(label+' の馬名に重複・欠損があります');
   nset.add(k);
   if(number&&number<=18){if(nrs.has(number))throw Error(label+' の馬番が重複しています');nrs.add(number);}
   const matches=names.get(k)||[],known=knownByName.get(k);
   const ambiguous=matches.length>1||known?.ambiguous;
   const source=!ambiguous&&matches.length===1&&Array.isArray(matches[0][1]?.[2])?matches[0][1][2]:[];
   const runs=ambiguous?[]:makeRuns(source,known?.runs||[],target);
   const latestIndex=runs.find(z=>!z.previewMissing)?.fullDate||null;
   return {name,number:number&&number<=18?String(number):'未',age:h.age??null,sex:h.sex??'',rider:h.rider??'',flags:[],runs,
    previewInfo:{latestIndex,latestKnown:runs[0]?.fullDate||null,missing:runs.filter(z=>z.previewMissing).length,ambiguous:!!ambiguous}};
  });
  out.push({id:'db-preview|'+key,date:target,venue:v,raceNo:no,name:String(card.raceName||card.name||''),condition:course[1]+course[2]+'m',horses,sourcePages:[],source:'db-preview'});
 }
 return {races:out,skipped,matchedCards:current.length};
}
function openExisting(name){
 return new Promise((resolve,reject)=>{
  const q=indexedDB.open(name,1);
  q.onupgradeneeded=()=>q.transaction.abort();
  q.onerror=()=>reject(Error('端末に保存済みデータがありません'));
  q.onblocked=()=>reject(Error('別の画面を閉じてから再試行してください'));
  q.onsuccess=()=>resolve(q.result);
 });
}
function request(q){return new Promise((resolve,reject)=>{q.onsuccess=()=>resolve(q.result);q.onerror=()=>reject(q.error);});}
async function getLocal(dbName,store,key){
 const db=await openExisting(dbName);
 try{return await request(db.transaction(store,'readonly').objectStore(store).get(key));}finally{db.close();}
}
async function readHistory(current){
 let db;
 try{db=await openExisting('my-keiba-horse-db-v1');}catch(_){return new Map();}
 try{
  const roster=new Set(current.flatMap(r=>(r.horses||[]).map(h=>norm(h.name))));
  const all=await request(db.transaction('horses','readonly').objectStore('horses').getAll());
  const grouped=mapNames(all.filter(h=>roster.has(norm(h.name))),h=>h.name);
  const tx=db.transaction('runs','readonly'),idx=tx.objectStore('runs').index('horseKey');
  const pairs=await Promise.all([...grouped].map(async ([name,ls])=>{
   if(ls.length!==1)return [name,{ambiguous:true,runs:[]}];
   const rows=await request(idx.getAll(ls[0].key));
   return [name,{runs:rows.map(r=>({date:r.date,venue:r.track,surface:r.surface,distance:r.distance,going:r.going,finish:r.finish,passing:r.positions,final3f:r.agari,className:r.raceClass}))}];
  }));
  return new Map(pairs);
 }catch(_){return new Map();}finally{db.close();}
}
async function load(target){
 const [saved,pack]=await Promise.all([
  getLocal('my-keiba-race-workspace-v1','workspace','active').catch(()=>{throw Error('同じブラウザのMY KEIBA LABに出馬表を取り込んでください');}),
  getLocal('CHARANIZE_DB_LAB_PRIVATE_V1','settings','private-pack').catch(()=>{throw Error('同じブラウザのCHARANIZE DB LABに指数DBを登録してください');})
 ]);
 if(!saved?.raw)throw Error('MY KEIBA LABに出馬表がありません');
 if(!pack?.horses)throw Error('CHARANIZE DB LABに指数DBがありません');
 const workspace=JSON.parse(saved.raw),current=cards(workspace,target);
 return compile(workspace,pack,target,await readHistory(current));
}
function visible(formal,previews){
 const keys=new Set(formal.map(dateKey));
 return [...formal,...previews.filter(p=>!keys.has(dateKey(p)))];
}
root.CharaDBPreview={compile,load,visible,dateKey,makeRuns};
})(typeof window!=='undefined'?window:globalThis);
