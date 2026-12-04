import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { test } from 'node:test';
import { chromium } from 'playwright';

test('Race workspace migrates once and rejects obsolete and competing saves', {timeout:45000}, async () => {
  const source=readFileSync(new URL('../race-storage-v1.js',import.meta.url));
  const server=createServer((req,res)=>{
    if(req.url==='/race-storage-v1.js'){
      res.setHeader('Content-Type','text/javascript; charset=utf-8');
      return res.end(source);
    }
    res.setHeader('Content-Type','text/html; charset=utf-8');
    res.end('<script src="/race-storage-v1.js"></script>');
  });
  server.listen(0,'127.0.0.1');
  await once(server,'listening');
  const url='http://127.0.0.1:'+server.address().port;
  let browser;
  try{
    browser=await chromium.launch({executablePath:process.env.CHROME_BIN||undefined,headless:true,args:['--no-sandbox']});
    const context=await browser.newContext();
    const a=await context.newPage(), b=await context.newPage();
    await a.goto(url);
    await a.evaluate(()=>{
      localStorage.setItem('my-keiba-lab-v2',JSON.stringify({races:[{id:'legacy'}]}));
      return window.MyKeibaRaceStore.init();
    });
    await b.goto(url);
    await b.evaluate(()=>window.MyKeibaRaceStore.init());
    assert.equal(await b.evaluate(()=>window.MyKeibaRaceStore.read().races[0].id),'legacy');
    await a.evaluate(async()=>{
      const store=window.MyKeibaRaceStore;
      let replaced=false;
      const main=store.write({races:[{id:'newspaper'}]}).then(()=>{replaced=true;});
      const old=store.write({races:[{id:'old-delayed'}]},{obsolete:()=>replaced});
      await Promise.all([main,old]);
      localStorage.setItem('my-keiba-smartrc-before-sync-v1',JSON.stringify({races:[{id:'backup'}]}));
    });
    await assert.rejects(b.evaluate(()=>window.MyKeibaRaceStore.write({races:[{id:'old-other-tab'}]})),/別の画面/);
    await b.reload();
    await b.evaluate(()=>window.MyKeibaRaceStore.init());
    assert.equal(await b.evaluate(()=>window.MyKeibaRaceStore.read().races[0].id),'newspaper');
    assert.equal(await b.evaluate(()=>JSON.parse(localStorage.getItem('my-keiba-lab-v2')).races[0].id),'legacy');
    assert.equal(await b.evaluate(()=>JSON.parse(localStorage.getItem('my-keiba-smartrc-before-sync-v1')).races[0].id),'backup');
    await assert.rejects(b.evaluate(()=>window.MyKeibaRaceStore.write({races:[{id:'cancelled'}]},{guard:()=>false})),/保存中に/);
    assert.equal(await b.evaluate(()=>window.MyKeibaRaceStore.read().races[0].id),'newspaper');
  }finally{
    await browser?.close();
    await new Promise(resolve=>server.close(resolve));
  }
});
