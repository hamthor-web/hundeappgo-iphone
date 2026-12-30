'use strict';
// No large offline package. Remove obsolete cache-first versions automatically.
self.addEventListener('install',e=>e.waitUntil(self.skipWaiting()));
self.addEventListener('activate',e=>e.waitUntil((async()=>{
 for(const key of await caches.keys())if(key.startsWith('hundeappgo-pwa-'))await caches.delete(key);
 await self.clients.claim();
})()));
self.addEventListener('fetch',e=>{
 const u=new URL(e.request.url),scope=new URL(self.registration.scope);
 if(e.request.method!=='GET'||e.request.mode!=='navigate'||u.origin!==scope.origin||!u.pathname.startsWith(scope.pathname))return;
 e.respondWith(fetch(e.request,{cache:'no-store'}).catch(()=>new Response(
 '<!doctype html><html lang="de"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>HundeAppGo – offline</title><style>body{background:#f6f5ed;color:#243e30;font:18px system-ui;margin:0;min-height:100vh;display:grid;place-items:center}main{max-width:380px;padding:24px}button{background:#c2dd8f;border:0;border-radius:12px;padding:14px 22px;font:inherit;color:#243e30}</style><main><h1>HundeAppGo</h1><p>Keine Internetverbindung. Bitte verbinde dich mit dem Internet und versuche es erneut.</p><button onclick="location.reload()">Erneut versuchen</button></main></html>',
 {status:503,headers:{'Content-Type':'text/html; charset=utf-8'}})));
});
