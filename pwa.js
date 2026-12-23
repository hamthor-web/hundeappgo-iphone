'use strict';
// Separate from app data and UI; only the local resources are cached.
const PWA_FILES=['index.html','manifest.webmanifest','pwa.js','icons/icon-192.png','icons/icon-512.png','icons/apple-touch-icon.png','apple-touch-icon.png','apple-touch-icon-precomposed.png'];
let pwaRegistration=null, pwaState='Offline-Speicherung wird geprüft …', deferredInstall=null, applyingUpdate=false;
const installed=()=>window.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
function pwaPage(){
 return '<button class="back" onclick="go(\'more\')">‹ Zurück zu Mehr</button>'+heading('App verwalten','HundeAppGo auf deinem Home-Bildschirm.')+
 '<div class="card"><h3>App installieren</h3>'+(installed()?'<p>Du nutzt HundeAppGo bereits als Web-App.</p>':'<div class="pwa-help"><strong>iPhone und iPad</strong><ol><li>Diese Seite in Safari öffnen.</li><li>Auf Teilen tippen und „Zum Home-Bildschirm hinzufügen“ wählen.</li><li>Falls angeboten, „Als Web-App öffnen“ aktivieren. Dann auf „Hinzufügen“ tippen.</li><li>Die App einmal mit Internetverbindung starten.</li></ol><strong>Android und Computer</strong><p>Im Browsermenü „App installieren“ oder „Zum Startbildschirm hinzufügen“ wählen.</p></div><button hidden id="pwa-install" class="primary" type="button" onclick="installPwa()">App installieren</button>')+'</div>'+
 '<div class="card"><h3>Offline-Nutzung</h3><p>Die App, alle 82 Hilfekarten, das Beitragsverzeichnis und die Merkliste sind lokal nutzbar. Originalbeiträge, externe Karten und Terminbuchung brauchen Internet.</p><p id="pwa-status" class="pwa-status" role="status"></p><div class="stack"><button class="secondary" onclick="checkPwaUpdate()">Auf Updates prüfen</button><button class="primary" id="pwa-update" hidden onclick="applyPwaUpdate()">Update installieren</button></div><p class="notice">Web-Version 18.2.3 · Browser können lokale Daten bei Speichermangel entfernen. Merkliste und Offline-Daten werden nicht mit Android synchronisiert.</p></div>';
}
function drawPwaStatus(){
 const status=document.getElementById('pwa-status');if(status)status.textContent=pwaState;
 const update=document.getElementById('pwa-update');if(update){update.hidden=!pwaRegistration?.waiting;update.style.display=update.hidden?'none':''}
 const install=document.getElementById('pwa-install');if(install){install.hidden=!deferredInstall;install.style.display=install.hidden?'none':''}
 const banner=document.getElementById('offline-banner');if(banner)banner.hidden=navigator.onLine!==false;
}
function setPwaState(text){pwaState=text;drawPwaStatus()}
async function offlineComplete(){
 if(!('caches' in window)||!navigator.serviceWorker.controller)return false;
 const names=(await caches.keys()).filter(n=>n.startsWith('hundeappgo-pwa-'));
 // One complete version is sufficient, but never mix files from different caches.
 for(const name of names){const cache=await caches.open(name);const hits=await Promise.all(PWA_FILES.map(f=>cache.match(new URL(f,location.href))));if(hits.every(Boolean))return true}
 return false;
}
async function refreshPwa(){
 try{const ready=await offlineComplete();
 setPwaState(ready?'Offline bereit – interne Inhalte sind gespeichert.':navigator.onLine===false?'Offline-Speicherung nicht vollständig. Bitte einmal online öffnen.':'Offline-Daten werden vorbereitet. Bitte kurz warten.');
 }catch{setPwaState('Offline-Speicher nicht verfügbar. Online kannst du die App weiter nutzen.')}
}
function watchWorker(worker){
 if(!worker)return;
 worker.addEventListener('statechange',()=>{if(worker.state==='installed'){if(navigator.serviceWorker.controller)setPwaState('Eine neue Version ist verfügbar.');else refreshPwa()}if(worker.state==='activated')refreshPwa();if(worker.state==='redundant')refreshPwa()});
}
async function initPwa(){
 drawPwaStatus();
 if(!('serviceWorker' in navigator)||!window.isSecureContext){setPwaState('Offline-Nutzung ist nur über eine sichere HTTPS-Webadresse möglich.');return}
 try{
  pwaRegistration=await navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'});
  pwaRegistration.addEventListener('updatefound',()=>watchWorker(pwaRegistration.installing));
  watchWorker(pwaRegistration.installing);
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(applyingUpdate)location.reload();else refreshPwa()});
  if(pwaRegistration.waiting)setPwaState('Ein Update ist verfügbar.');else await refreshPwa();
  navigator.serviceWorker.ready.then(()=>refreshPwa());
 }catch{setPwaState('Offline-Speicherung nicht verfügbar. Bitte später online erneut öffnen.')}
}
async function checkPwaUpdate(){
 if(navigator.onLine===false){notify('Für eine Update-Prüfung bitte online gehen.');return}
 if(!pwaRegistration){await initPwa();if(!pwaRegistration)return}
 try{
  await pwaRegistration.update();
  if(pwaRegistration.waiting){setPwaState('Ein Update ist verfügbar.');return}
  if(pwaRegistration.installing){watchWorker(pwaRegistration.installing);setPwaState('Update wird vorbereitet …');return}
  // Restore a missing cache if the browser evicted it.
  if(!(await offlineComplete())&&pwaRegistration.active){
   const channel=new MessageChannel();
   await new Promise((resolve,reject)=>{const timeout=setTimeout(()=>reject(new Error('timeout')),20000);channel.port1.onmessage=e=>{clearTimeout(timeout);e.data?.ok?resolve():reject(new Error('cache'))};pwaRegistration.active.postMessage({type:'REPAIR_OFFLINE'},[channel.port2]);});
  }
  await refreshPwa();notify('Update-Prüfung abgeschlossen.');
 }catch{notify('Update-Prüfung fehlgeschlagen. Bitte später erneut versuchen.')}
}
function applyPwaUpdate(){if(!pwaRegistration?.waiting)return;applyingUpdate=true;pwaRegistration.waiting.postMessage({type:'SKIP_WAITING'})}
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferredInstall=e;drawPwaStatus()});
window.addEventListener('appinstalled',()=>{deferredInstall=null;drawPwaStatus()});
async function installPwa(){if(!deferredInstall)return;const e=deferredInstall;deferredInstall=null;await e.prompt();drawPwaStatus()}
window.addEventListener('online',()=>{drawPwaStatus();refreshPwa()});
window.addEventListener('offline',()=>{drawPwaStatus();refreshPwa()});
document.addEventListener('click',e=>{if(e.defaultPrevented||navigator.onLine!==false)return;const a=e.target.closest('a[href]');if(!a)return;const href=a.getAttribute('href');if(/^https?:\/\//i.test(href)){e.preventDefault();notify('Dieser Link benötigt eine Internetverbindung.')}});
window.addEventListener('DOMContentLoaded',initPwa);
