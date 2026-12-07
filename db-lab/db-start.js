// Initialize before any reader can create an empty database at version 1.
(async()=>{
 const name='my-keiba-horse-db-v1';
 function open(){return new Promise((resolve,reject)=>{const r=indexedDB.open(name,1);r.onupgradeneeded=()=>{const db=r.result;const h=db.createObjectStore('horses',{keyPath:'key'});h.createIndex('nameKey','nameKey');h.createIndex('registrationNo','registrationNo');const s=db.createObjectStore('runs',{keyPath:'id'});s.createIndex('horseKey','horseKey');s.createIndex('date','date');};r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('ほかのMY KEIBA画面を閉じて再読み込みしてください'));});}
 try{
  let db=await open();
  // Only the broken, schema-less shell is recreated. A database containing
  // ANY object store (including unknown stores) is never deleted here.
  if(db.objectStoreNames.length===0){db.close();await new Promise((resolve,reject)=>{const r=indexedDB.deleteDatabase(name);r.onsuccess=resolve;r.onerror=()=>reject(r.error);r.onblocked=()=>reject(Error('ほかのMY KEIBA画面を閉じて再読み込みしてください'));});db=await open();}
  const valid=db.objectStoreNames.contains('horses')&&db.objectStoreNames.contains('runs');db.close();if(!valid)throw Error('DBの構成を確認できません。既存データは変更していません。');
  const files=['horse-import.js','horse-import-audit.js','duplicate-repair.js?v=20261112','horse-manage.js?v=20261113-compact-list','db-export.js?v=20261204-dot-index','pdf-import.js?v=20261030-1','app.js?v=20261030-surface-isolation','persistent-results-v44.js','batch-core.js?v=1','batch-import.js?v=6-private-owner'];
  for(const file of files)await new Promise((resolve,reject)=>{const s=document.createElement('script');s.src='./'+file;s.onload=resolve;s.onerror=()=>reject(Error('画面の読込に失敗しました。再読み込みしてください'));document.body.append(s);});
 }catch(e){document.getElementById('horseImportStatus').textContent=e.message;document.getElementById('batchStatus').textContent=e.message;}
})();
