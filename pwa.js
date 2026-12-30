'use strict';
// Shared offline shell for browser installs and the Android WebView.
const androidShell=new URLSearchParams(location.search).has('android');
let pwaRegistration=null, deferredInstall=null, applyingUpdate=false;
const installed=()=>window.matchMedia('(display-mode: standalone)').matches||navigator.standalone===true;
function pwaPage(){
 return '<button class="back" onclick="go(\'more\')">‹ Zurück zu Mehr</button>'+heading('App verwalten','HundeAppGo auf deinem Home-Bildschirm.')+
 '<div class="card"><h3>App installieren</h3>'+(installed()?'<p>Du nutzt HundeAppGo bereits als Web-App.</p>':'<div class="pwa-help"><strong>iPhone und iPad</strong><ol><li>Diese Seite in Safari öffnen.</li><li>Auf Teilen tippen und „Zum Home-Bildschirm hinzufügen“ wählen.</li><li>Falls angeboten, „Als Web-App öffnen“ aktivieren. Dann auf „Hinzufügen“ tippen.</li></ol><strong>Android und Computer</strong><p>Im Browsermenü „App installieren“ oder „Zum Startbildschirm hinzufügen“ wählen.</p></div><button hidden id="pwa-install" class="primary" type="button" onclick="installPwa()">App installieren</button>')+'</div>'+
 '<div class="card"><h3>Offline-Nutzung</h3><p>Nach einem Online-Start bleibt die Startseite auch offline verfügbar. Karten, Originalbeiträge und Terminbuchung benötigen Internet. Deine Merkliste bleibt auf diesem Gerät.</p><button class="secondary" onclick="checkPwaUpdate()">Neu laden</button></div>';
}
function drawPwaStatus(){
 const install=document.getElementById('pwa-install');if(install)install.hidden=!deferredInstall;
 const banner=document.getElementById('offline-banner');if(banner){banner.hidden=navigator.onLine!==false;banner.textContent='Du bist gerade offline. Zum Öffnen der Online-Inhalte benötigst du eine Internetverbindung.'}
}
async function initPwa(){
 drawPwaStatus();
 if(!('serviceWorker' in navigator)||!window.isSecureContext)return;
 try{
  // Do not reload on first install (in particular during Android's legacy import).
  let controlled=!!navigator.serviceWorker.controller;
  navigator.serviceWorker.addEventListener('controllerchange',()=>{if(!controlled){controlled=true;return}if(applyingUpdate)return;applyingUpdate=true;location.reload()});
  pwaRegistration=await navigator.serviceWorker.register('./sw.js',{scope:'./',updateViaCache:'none'});
  await pwaRegistration.update().catch(()=>{});
 }catch{/* The website remains usable without a service worker. */}
}
async function checkPwaUpdate(){if(navigator.onLine===false){notify('Bitte zuerst mit dem Internet verbinden.');return}if(pwaRegistration)await pwaRegistration.update().catch(()=>{});location.reload()}
window.addEventListener('beforeinstallprompt',e=>{e.preventDefault();deferredInstall=e;drawPwaStatus()});
window.addEventListener('appinstalled',()=>{deferredInstall=null;drawPwaStatus()});
async function installPwa(){if(!deferredInstall)return;const e=deferredInstall;deferredInstall=null;await e.prompt();drawPwaStatus()}
window.addEventListener('online',()=>{drawPwaStatus();if(typeof refreshBlog==='function')refreshBlog()});
window.addEventListener('offline',drawPwaStatus);
document.addEventListener('click',e=>{if(e.defaultPrevented||navigator.onLine!==false)return;const a=e.target.closest('a[href]');if(!a)return;if(/^https?:\/\//i.test(a.getAttribute('href'))){e.preventDefault();notify('Dieser Link benötigt eine Internetverbindung.')}},true);
window.addEventListener('DOMContentLoaded',initPwa);
