const {chromium}=require('playwright');
const assert=require('node:assert/strict'),http=require('node:http'),fs=require('node:fs'),path=require('node:path');
const root=path.resolve(__dirname,'..'),data=JSON.parse(fs.readFileSync(path.join(root,'blog-index.json')));
let old=false,oldWorker=fs.readFileSync(path.join(__dirname,'fixtures','previous-sw.js'));
const server=http.createServer((req,res)=>{
 const pathname=new URL(req.url,'http://localhost').pathname;
 const name=pathname==='/'?'index.html':pathname.slice(1);
 const type={'.html':'text/html; charset=utf-8','.js':'application/javascript','.json':'application/json','.webmanifest':'application/manifest+json','.png':'image/png'}[path.extname(name)];
 res.setHeader('content-type',type||'application/octet-stream');res.setHeader('cache-control','no-store');
 if(old&&name==='sw.js'){res.end(oldWorker);return}
 fs.readFile(path.join(root,name),(err,bytes)=>{if(err){res.statusCode=404;res.end()}else res.end(bytes)});
});
const start=fs.readFileSync(path.join(root,'sw.js'),'utf8').match(/^const CACHE='([^']+)'/m)[1];
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM||chromium.executablePath(),headless:true,args:['--no-sandbox']});
 const base='http://127.0.0.1:'+server.address().port+'/';
 try{
 for(const [viewport,android,upgrade] of [[{width:390,height:844},false,true],[{width:844,height:390},false,false],[{width:768,height:1024},true,false]]){
  old=upgrade;
  const c=await browser.newContext({viewport}),errors=[];
  await c.route('https://raw.githubusercontent.com/**',r=>r.fulfill({json:data,headers:{'access-control-allow-origin':'*'}}));
  let p=await c.newPage();p.on('pageerror',e=>errors.push(String(e)));
  const url=base+(android?'?android=1':'');
  await p.goto(url);
  await p.getByText('Schön, dass ihr da seid!').waitFor();
  await p.waitForFunction(()=>!!navigator.serviceWorker.controller);
  if(upgrade){
   await p.evaluate(async()=>{await (await caches.open('hundeappgo-pwa-old-test')).put('/old',new Response('old'));localStorage.setItem('hundeappgo.preview.saved','[0,3]');localStorage.setItem('hundeappgo.preview.recent','[4]')});
   old=false;
   await p.evaluate(async()=>{await (await navigator.serviceWorker.getRegistration()).update()});
   await p.waitForFunction(async name=>(await caches.keys()).includes(name)&&!(await caches.keys()).includes('hundeappgo-pwa-old-test'),start);
   await p.reload();
  }
  await p.waitForFunction(async name=>(await caches.keys()).includes(name),start);
  await p.getByRole('button',{name:'Blog',exact:true}).click();
  await p.getByText(data.articles.length+' Beiträge',{exact:true}).waitFor();
  await p.getByRole('button',{name:'Für dich',exact:true}).click();
  const link=p.locator('#articles .article-link').first();
  const title=await link.locator('strong').innerText();
  await link.locator('xpath=..').getByRole('button',{name:'Beitrag merken'}).click();
  await p.getByRole('button',{name:'Merkliste',exact:true}).click();
  await p.getByText(title,{exact:true}).waitFor();
  const saved=await p.evaluate(()=>localStorage.getItem('hundeappgo.preview.saved'));
  const recent=await p.evaluate(()=>localStorage.getItem('hundeappgo.preview.recent'));
  assert.ok(JSON.parse(saved).length>=1);
  if(upgrade)assert.ok(JSON.parse(saved).length>=3);
  await c.setOffline(true);
  await p.locator('#offline-banner').waitFor({state:'visible'});
  await p.close();p=await c.newPage();p.on('pageerror',e=>errors.push(String(e)));
  await p.goto(url);
  await p.getByText('Schön, dass ihr da seid!').waitFor();
  await p.locator('#offline-banner').waitFor({state:'visible'});
  await p.waitForFunction(()=>[...document.querySelectorAll('#main .hero img,#main .tile img,#logo')].every(i=>i.complete&&i.naturalWidth>0));
  assert.equal(await p.locator('#main .tiles .tile').count(),4);
  assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  assert.equal(await p.evaluate(()=>localStorage.getItem('hundeappgo.preview.saved')),saved);
  assert.equal(await p.evaluate(()=>localStorage.getItem('hundeappgo.preview.recent')),recent);
  await p.getByRole('link',{name:/Physio-Termin buchen/}).click();
  await p.getByText('Dieser Link benötigt eine Internetverbindung.').waitFor();
  assert.equal(c.pages().length,1);
  await p.getByRole('button',{name:'Merkliste',exact:true}).click();
  await p.getByText(title,{exact:true}).waitFor();
  await p.getByRole('button',{name:'Start',exact:true}).click();
  await p.getByRole('button',{name:/Interaktive Hilfe in schwierigen Situationen/}).click();
  await p.getByRole('heading',{name:'Hand in Pfote'}).waitFor();
  await p.getByRole('button',{name:'Start',exact:true}).click();
  await p.screenshot({path:'/tmp/hunde-offline-'+viewport.width+'.png'});
  await c.setOffline(false);
  await p.locator('#offline-banner').waitFor({state:'hidden'});
  await p.getByRole('button',{name:'Blog',exact:true}).click();
  await p.getByRole('button',{name:'Alle Beiträge',exact:true}).click();
  await p.getByText(data.articles.length+' Beiträge',{exact:true}).waitFor();
  assert.deepEqual(errors,[]);
  console.log('PASS Offline-Kaltstart, Bilder, Kacheln, Hinweis, Merkliste/Verlauf, Linkschutz, Hilfe, Wiederverbindung',viewport,android?'Android-Webansicht':'Web',upgrade?'mit Alt-Worker-Update':'');
  await c.close();
 }
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
