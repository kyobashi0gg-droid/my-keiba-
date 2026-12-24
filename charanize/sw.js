const CACHE='charanize-lab-v40-month-picker';
const ASSETS=['./index.html','./storage-v1.js?v=20261224-preview','./db-preview-v1.js?v=1','./db-cohort-bridge-v1.js?v=20261220-coldmoon','./manifest.webmanifest','./icon.svg'];
self.addEventListener('install',event=>{
 event.waitUntil((async()=>{
  const cache=await caches.open(CACHE);
  await cache.addAll(ASSETS.map(path=>new Request(new URL(path,self.registration.scope),{cache:'reload'})));
  await self.skipWaiting();
 })());
});
self.addEventListener('activate',event=>{
 event.waitUntil((async()=>{
  const keys=await caches.keys();
  await Promise.all(keys.filter(key=>key.startsWith('charanize-lab-')&&key!==CACHE).map(key=>caches.delete(key)));
  await self.clients.claim();
 })());
});
self.addEventListener('fetch',event=>{
 const req=event.request, url=new URL(req.url);
 if(req.method!=='GET'||url.origin!==self.location.origin||!url.href.startsWith(self.registration.scope))return;
 event.respondWith((async()=>{
  const cache=await caches.open(CACHE);
  try{
   const res=await fetch(req,req.mode==='navigate'?{cache:'no-cache'}:undefined);
   if(res.ok){try{await cache.put(req,res.clone());}catch(_){}}
   return res;
  }catch(_){
   return await cache.match(req)||(req.mode==='navigate'&&await cache.match('./index.html'))||Response.error();
  }
 })());
});
