const assert=require('node:assert/strict'),{test}=require('node:test'),{createServer}=require('node:http'),{once}=require('node:events'),{readFileSync}=require('node:fs'),path=require('node:path'),{chromium}=require('playwright');
const target='2026-12-26';
test('mobile preview, consultation, reload and official import are isolated', {timeout:60000},async()=>{
 const dir=path.resolve(__dirname,'..');
 const server=createServer((req,res)=>{
  const p=new URL(req.url,'http://localhost').pathname;
  if(p==='/seed'){res.setHeader('Content-Type','text/html');res.end('<!doctype html><title>fixture</title>');return;}
  let f=path.join(dir,p.endsWith('/')?p+'index.html':p);
  try{res.setHeader('Content-Type',f.endsWith('.js')?'text/javascript':f.endsWith('.html')?'text/html; charset=utf-8':'application/octet-stream');res.end(readFileSync(f));}catch{res.writeHead(404);res.end();}
 });
 server.listen(0,'127.0.0.1');await once(server,'listening');const url='http://127.0.0.1:'+server.address().port;
 let browser;
 try{
 browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,headless:true,args:['--no-sandbox']});
 const context=await browser.newContext({viewport:{width:390,height:844},isMobile:true,hasTouch:true});
 const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message)); await page.goto(url+'/seed');
 const fixtures=await page.evaluate(async()=>{
  const row=(date,v)=>[date,'中山',9,'芝',1600,'良',3,'3-3',35,[v,v+2,null,v+5,v+6],'1勝',1,null];
  const horses=Object.fromEntries(Array.from({length:6},(_,i)=>['テスト'+i,['牡',4,Array.from({length:5},(_,j)=>row('2026-11-'+String(29-j*5).padStart(2,'0'),60+i*3+j))]]));
  const pack={horses,meta:{},races:{}};
  const current={id:'main',track:'中山',raceNo:'9',date:'2026-12-26',v3DateLabel:'12/26(土)',v3Course:'芝1600',raceName:'1勝クラス',horses:[...Array.from({length:6},(_,i)=>({number:String(i+1),name:'テスト'+i})),{number:'7',name:'未登録馬'}]};
  const workspace={revision:1,raw:JSON.stringify({races:[current]})};
  const run={seq:1,date:'261129',where:'中9R',surfaceDistance:'芝16',going:'良',finish:3,indices:{nige:{rank:'B',value:88},sen:{rank:'B',value:88},tsui:{rank:'/',value:null},ashi:{rank:'B',value:88},gear:{rank:'B',value:88}},summary:'1勝'};
  const old={id:'2026-12-20|中山|9',date:'2026-12-20',venue:'中山',raceNo:9,name:'1勝クラス',condition:'芝1600m',horses:[{number:'1',name:'既存馬',runs:[run]}]};
  const nov={...old,id:'2026-11-29|阪神|9',date:'2026-11-29',venue:'阪神',horses:[{...old.horses[0],name:'十一月の馬'}]};
  const prior={...old,id:'2025-12-28|中山|9',date:'2025-12-28',horses:[{...old.horses[0],name:'前年の馬'}]};
  const formal={revision:3,races:[prior,nov,old],bench:[]};
  async function write(name,store,key,val){return new Promise((ok,no)=>{const q=indexedDB.open(name,1);q.onupgradeneeded=()=>q.result.createObjectStore(store);q.onsuccess=()=>{const db=q.result,t=db.transaction(store,'readwrite');t.objectStore(store).put(val,key);t.oncomplete=()=>{db.close();ok()};t.onerror=no};q.onerror=no})}
  await write('my-keiba-race-workspace-v1','workspace','active',workspace);
  await write('CHARANIZE_DB_LAB_PRIVATE_V1','settings','private-pack',pack);
  await write('charanize-lab-workspace-v1','workspace','active',formal);
  await new Promise((ok,no)=>{const q=indexedDB.open('my-keiba-horse-db-v1',1);q.onupgradeneeded=()=>{q.result.createObjectStore('horses',{keyPath:'key'});q.result.createObjectStore('runs',{keyPath:'id'}).createIndex('horseKey','horseKey')};q.onsuccess=()=>{const db=q.result,t=db.transaction(['horses','runs'],'readwrite');t.objectStore('horses').put({key:'test0',name:'テスト0'});t.objectStore('runs').put({id:'r1',horseKey:'test0',date:'2026-12-19',track:'中山',surface:'芝',distance:1600});t.oncomplete=()=>{db.close();ok()};t.onerror=no};q.onerror=no});
  return {pack,workspace,formal,old,nov,prior};
 });
 await page.goto(url+'/charanize/');
 await page.locator('#dbPreviewBtn').waitFor();await page.waitForFunction(()=>!document.getElementById('dbPreviewBtn').disabled);
 await page.locator('#dbPreviewDate').fill(target);await page.locator('#dbPreviewBtn').click();
 await page.waitForFunction(()=>document.getElementById('dbPreviewStatus').textContent.includes('予習 1レース'));
 assert.match(await page.locator('#dbPreviewInfo').innerText(),/未登録馬/);
 assert.match(await page.locator('#raceMeta').innerText(),/DB予習/);
 assert.match(await page.locator('#pickedRace').innerText(),/DB予習/);
 assert.deepEqual(await page.locator('#raceMonthSel option').evaluateAll(a=>a.map(o=>o.value)),['2026-12','2026-11','2025-12']);
 assert.deepEqual(await page.locator('[data-pick-date]').evaluateAll(a=>a.map(o=>o.dataset.pickDate)),['2026-12-26','2026-12-20']);
 await page.locator('#raceMonthSel').selectOption('2026-11');
 assert.deepEqual(await page.locator('[data-pick-date]').evaluateAll(a=>a.map(o=>o.dataset.pickDate)),['2026-11-29']);
 assert.match(await page.locator('#tbody').innerText(),/十一月の馬/);
 await page.locator('#raceMonthSel').selectOption('2025-12');
 assert.match(await page.locator('#tbody').innerText(),/前年の馬/);
 await page.locator('#raceMonthSel').selectOption('2026-12');
 await page.locator('[data-pick-date="2026-12-20"]').click();
 assert.match(await page.locator('#tbody').innerText(),/既存馬/);
 await page.locator('[data-pick-date="2026-12-26"]').click();
 assert.match(await page.locator('#pickedRace').innerText(),/DB予習/);
 await page.locator('#compactCharaCopy').click();
 const consult=await page.locator('#compactCharaText').inputValue();
 assert.match(consult,/DB予習版/);assert.match(consult,/未登録馬/);assert.match(consult,/2026-11-29/);assert.match(consult,/2026-12-19/);
 assert.match(consult,/同級標本：1勝/);
 await page.reload();await page.waitForFunction(()=>!document.getElementById('dbPreviewBtn').disabled);
 assert.match(await page.locator('#pickedRace').innerText(),/DB予習/);
 await page.locator('#dbPreviewDate').fill(target);await page.locator('#dbPreviewBtn').click();
 await page.waitForFunction(()=>document.getElementById('dbPreviewStatus').textContent.includes('予習 1レース'));
 const newOfficial={...fixtures.old,id:'2026-12-26|中山|9',date:target,horses:[{...fixtures.old.horses[0],name:'テスト0'}]};
 await page.locator('#fileInput').setInputFiles({name:'formal.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({format:'charanize-viewer-v1',races:[newOfficial]}))});
 await page.waitForFunction(()=>document.getElementById('status').textContent.includes('端末に保存しました'));
 assert.doesNotMatch(await page.locator('#raceMeta').innerText(),/DB予習/);
 assert.match(await page.locator('#pickedRace').innerText(),/中山9R/);
 await page.reload();await page.waitForFunction(()=>!document.getElementById('dbPreviewBtn').disabled);
 const saved=await page.evaluate(async()=>{async function get(name,store,key){return new Promise((ok,no)=>{const q=indexedDB.open(name,1);q.onsuccess=()=>{const db=q.result,r=db.transaction(store,'readonly').objectStore(store).get(key);r.onsuccess=()=>{db.close();ok(r.result)};r.onerror=no};q.onerror=no})}return {formal:await get('charanize-lab-workspace-v1','workspace','active'),pack:await get('CHARANIZE_DB_LAB_PRIVATE_V1','settings','private-pack'),workspace:await get('my-keiba-race-workspace-v1','workspace','active')};});
 assert.deepEqual(saved.formal.races,[...fixtures.formal.races,newOfficial]);assert.equal(saved.formal.previews.length,1);assert.equal(saved.formal.previews[0].horses[0].runs[0].indices.sen.value,null);
 assert.deepEqual(saved.workspace,fixtures.workspace);assert.deepEqual(saved.pack,fixtures.pack);
 assert.doesNotMatch(await page.locator('#pickedRace').innerText(),/DB予習/);
 await page.locator('#raceMonthSel').selectOption('2026-11');assert.match(await page.locator('#tbody').innerText(),/十一月の馬/);
 assert.deepEqual(errors,[]);
 }finally{await browser?.close();await new Promise(ok=>server.close(ok));}
});
