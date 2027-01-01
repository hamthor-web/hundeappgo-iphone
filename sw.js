'use strict';
// A versioned, complete app shell; blog articles themselves remain online.
const CACHE='hundeappgo-pwa-shell-20270101-v3';
const META='hundeappgo-pwa-blog-index-v1';
const scope=new URL(self.registration.scope);
const absolute=path=>new URL(path,scope).href;
const shellPaths=['index.html','pwa.js','blog.js','manifest.webmanifest','icons/icon-192.png','icons/icon-512.png','apple-touch-icon.png','apple-touch-icon-precomposed.png'];
const shellUrls=new Set(shellPaths.map(absolute));
const indexUrl=absolute('blog-index.json');
const remoteIndex='https://raw.githubusercontent.com/hamthor-web/hundeappgo-iphone/main/blog-index.json';
self.addEventListener('install',e=>e.waitUntil((async()=>{
 const cache=await caches.open(CACHE);
 await cache.addAll(shellPaths.map(p=>new Request(absolute(p),{cache:'reload'})));
 // The index is link metadata only, not a local copy of the articles.
 try{await (await caches.open(META)).add(new Request(indexUrl,{cache:'reload'}))}catch{}
 await self.skipWaiting();
})()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 for(const key of await caches.keys())if(key.startsWith('hundeappgo-pwa-')&&key!==CACHE&&key!==META)await caches.delete(key);
 await self.clients.claim();
})()));
async function networkFirst(request,key,cacheName,timeout=5000,save=true){
 const cache=await caches.open(cacheName);
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout);
 try{
  const response=await fetch(request,{cache:'no-store',signal:controller.signal});
  if(response.ok){if(save){try{await cache.put(key,response.clone())}catch{}}return response}
  return (await cache.match(key))||response;
 }catch(error){const saved=await cache.match(key);if(saved)return saved;throw error}
 finally{clearTimeout(timer)}
}
self.addEventListener('fetch',e=>{
 const req=e.request,u=new URL(req.url);
 if(req.method!=='GET')return;
 if(req.mode==='navigate'&&u.origin===scope.origin&&(u.pathname===scope.pathname||u.pathname===new URL(absolute('index.html')).pathname)){
  e.respondWith(networkFirst(req,absolute('index.html'),CACHE).catch(()=>new Response(
   '<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>HundeAppGo</title><p>Bitte öffne HundeAppGo zunächst einmal mit Internetverbindung.</p><button onclick="location.reload()">Erneut versuchen</button>',
   {status:503,headers:{'Content-Type':'text/html; charset=utf-8'}})));return;
 }
 if(shellUrls.has(u.href)){e.respondWith(networkFirst(req,u.href,CACHE));return}
 // Cache only the two exact, public index URLs. No external articles or maps.
 if(u.href===indexUrl||u.href===remoteIndex){e.respondWith(networkFirst(req,u.href,META,4000,false));}
});
