// Patrimônio 360 — PWA service worker v2.5.0. Preserva localStorage e IndexedDB.
// Política: rede-primeiro para navegação, cache apenas para uso sem conexão.
const CACHE='p360-static-v2.5.0';
const CORE=['./','./index.html','./online.js','./portfolio.js','./manifest.webmanifest','./icon.svg','./icon-192.png','./icon-512.png'];
self.addEventListener('install',event=>{
 event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(CORE)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
 event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key!==CACHE&&key.startsWith('p360-')).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});
self.addEventListener('message',event=>{
 if(event.data?.type==='SKIP_WAITING')self.skipWaiting();
});
self.addEventListener('fetch',event=>{
 if(event.request.method!=='GET')return;
 const url=new URL(event.request.url);
 if(url.origin!==self.location.origin)return;
 if(url.pathname.startsWith('/api/'))return;
 if(event.request.mode==='navigate'||url.pathname==='/'||url.pathname.endsWith('/index.html')){
  event.respondWith(fetch(event.request,{cache:'no-store'}).then(response=>{
   if(response.ok){const clone=response.clone();event.waitUntil(caches.open(CACHE).then(c=>c.put('./index.html',clone)))}
   return response;
  }).catch(()=>caches.match('./index.html')));
  return;
 }
 event.respondWith(fetch(event.request,{cache:'no-store'}).then(response=>{
  if(response.ok){const clone=response.clone();event.waitUntil(caches.open(CACHE).then(c=>c.put(event.request,clone)))}
  return response;
 }).catch(()=>caches.match(event.request)));
});
