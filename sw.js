'use strict';
const CACHE='hundeappgo-pwa-18.2.2-af2541a2e6eeb0b4';
const PREFIX='hundeappgo-pwa-';
const FILES=['index.html','manifest.webmanifest','pwa.js','icons/icon-192.png','icons/icon-512.png','icons/apple-touch-icon.png','apple-touch-icon.png','apple-touch-icon-precomposed.png'];
const address=f=>new URL(f,self.registration.scope).href;
async function precache(){
 const cache=await caches.open(CACHE);
 await cache.addAll(FILES.map(f=>new Request(address(f),{cache:'reload'})));
}
self.addEventListener('install',e=>e.waitUntil(precache()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 for(const key of await caches.keys())if(key.startsWith(PREFIX)&&key!==CACHE)await caches.delete(key);
 await self.clients.claim();
})()));
self.addEventListener('message',e=>{
 if(e.data?.type==='SKIP_WAITING')e.waitUntil(self.skipWaiting());
 if(e.data?.type==='REPAIR_OFFLINE')e.waitUntil(precache().then(()=>e.ports[0]?.postMessage({ok:true}),()=>e.ports[0]?.postMessage({ok:false})));
});
self.addEventListener('fetch',e=>{
 const req=e.request; if(req.method!=='GET')return;
 const scope=new URL(self.registration.scope),u=new URL(req.url);
 if(u.origin!==scope.origin||!u.pathname.startsWith(scope.pathname))return;
 const relative=u.pathname.slice(scope.pathname.length);
 // Do not cache unrelated web pages or external services.
 const home=req.mode==='navigate'&&(relative===''||relative==='index.html');
 if(!home&&!FILES.includes(relative))return;
 e.respondWith((async()=>{
  const cache=await caches.open(CACHE);
  const target=address(home?'index.html':relative);
  const cached=await cache.match(target);
  if(cached)return cached;
  try{
   const response=await fetch(new Request(target,{cache:'reload'}));
   if(response.ok)await cache.put(target,response.clone());
   return response;
  }catch{
   return new Response('Keine Internetverbindung. Bitte die App einmal online öffnen.',{status:503,headers:{'Content-Type':'text/plain; charset=utf-8'}});
  }
 })());
});
