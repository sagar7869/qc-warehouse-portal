const CACHE="qc-warehouse-portal-v68";
const FILES=["./","./index.html","./styles.css","./app.js","./config.js","./manifest.webmanifest","./qc-icon.svg"];
self.addEventListener("install",event=>{
 event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(FILES)).then(()=>self.skipWaiting()));
});
self.addEventListener("activate",event=>{
 event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key.startsWith("qc-warehouse-portal-")&&key!==CACHE).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});
self.addEventListener("fetch",event=>{
 if(event.request.method!=="GET")return;
 event.respondWith(caches.open(CACHE).then(async cache=>{
  const cached=await cache.match(event.request);
  if(cached)return cached;
  const response=await fetch(event.request);
  if(response&&response.ok&&new URL(event.request.url).origin===self.location.origin)cache.put(event.request,response.clone());
  return response;
 }));
});
