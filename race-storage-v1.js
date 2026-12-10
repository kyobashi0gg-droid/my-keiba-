/* One authoritative device-local store for the race workspace. DB LAB is separate. */
(() => {
  'use strict';
  const NAME='my-keiba-race-workspace-v1', STORE='workspace', KEY='active';
  const LEGACY=['my-keiba-lab-v2','my-keiba-lab-v1'];
  let db, current, ready, tail=Promise.resolve();
  const empty=JSON.stringify({races:[]});
  const read=raw=>{
    const data=JSON.parse(raw);
    if(!data||!Array.isArray(data.races))throw Error('レース保存データの形式を確認できません');
    return data;
  };
  function legacyRaw(){
    let invalid=false;
    for(const key of LEGACY){
      const raw=localStorage.getItem(key);
      if(raw==null)continue;
      try{read(raw);return raw;}catch{invalid=true;}
    }
    if(invalid)throw Error('旧レース保存データを読み取れません。元のデータを保持しています');
    return empty;
  }
  function open(){
    return new Promise((resolve,reject)=>{
      const req=indexedDB.open(NAME,1);
      let blocked=false;
      req.onupgradeneeded=()=>req.result.createObjectStore(STORE);
      req.onerror=()=>reject(req.error);
      req.onblocked=()=>{blocked=true;reject(Error('別のMY KEIBA画面を閉じて再読み込みしてください'));};
      req.onsuccess=()=>{
        if(blocked){req.result.close();return;}
        resolve(req.result);
      };
    });
  }
  function transaction(change){
    return new Promise((resolve,reject)=>{
      const tx=db.transaction(STORE,'readwrite',{durability:'strict'});
      const store=tx.objectStore(STORE), get=store.get(KEY);
      let result, failure;
      tx.oncomplete=()=>resolve(result);
      tx.onabort=()=>reject(failure||tx.error||Error('レース保存が中断されました'));
      get.onsuccess=()=>{
        try{
          const persisted=get.result;
          result=change(persisted,store);
          if(result!==persisted)store.put(result,KEY);
        }catch(error){failure=error;tx.abort();}
      };
    });
  }
  function init(){
    if(!ready)ready=(async()=>{
      db=await open();
      db.onversionchange=()=>db.close();
      current=await transaction(existing=>{
        if(existing!==undefined){
          if(!Number.isSafeInteger(existing.revision)||existing.revision<0)throw Error('レース保存領域の版を確認できません');
          read(existing.raw);
          return existing;
        }
        // Copy, never delete or use legacy to override an existing IndexedDB record.
        return {revision:0,raw:legacyRaw()};
      });
    })();
    return ready;
  }
  function write(next,{guard,obsolete,archive=[]}={}){
    const raw=JSON.stringify(next);
    read(raw);
    // Snapshots are queued in order, but a stale tab cannot replace a newer committed version.
    const pending=tail.then(async()=>{
      const saved=await transaction((existing,store)=>{
        if(!existing||existing.revision!==current.revision) {
          throw Error('別の画面でレースデータが更新されました。この画面を再読み込みしてください');
        }
        if(obsolete&&obsolete())return existing;
        if(guard&&!guard())throw Error('保存中にレースデータが変更されました。もう一度お試しください');
        if(raw===existing.raw)return existing;
        // Only races containing saved analysis/manual annotations are retained outside the active workspace.
        // Their records are not read during normal startup/rendering; save them atomically with the replacement.
        for(const race of archive){
          if(!race?.id)throw Error('退避するレースのIDがありません');
          store.put(race,'archive:'+race.id);
        }
        return {raw,revision:existing.revision+1};
      });
      current=saved;
    });
    tail=pending.catch(()=>{});
    return pending;
  }
  async function readArchive(){
    await init();
    await tail;
    return new Promise((resolve,reject)=>{
      const tx=db.transaction(STORE,'readonly'), store=tx.objectStore(STORE);
      const req=store.getAll(IDBKeyRange.bound('archive:','archive:\uffff'));
      req.onsuccess=()=>resolve(req.result);
      req.onerror=()=>reject(req.error);
    });
  }
  window.MyKeibaRaceStore={init,write,readArchive,read:()=>read(current.raw),raw:()=>current.raw,settle:()=>tail};
})();
