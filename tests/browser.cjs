const { chromium }=require('playwright');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const http=require('node:http');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const data=JSON.parse(fs.readFileSync(path.join(root,'blog-index.json')));
const count=s=>data.articles.filter(a=>!s||a.source===s).length;
let server=http.createServer((req,res)=>{
 let file=path.join(root,new URL(req.url,'http://localhost').pathname==='/'?'index.html':new URL(req.url,'http://localhost').pathname);
 let ext=path.extname(file);res.setHeader('content-type',({'.html':'text/html; charset=utf-8','.js':'application/javascript','.json':'application/json','.webmanifest':'application/manifest+json'})[ext]||'application/octet-stream');
 fs.readFile(file,(e,b)=>{if(e){res.statusCode=404;res.end();}else res.end(b)});
});
(async()=>{
 await new Promise(r=>server.listen(0,'127.0.0.1',r));
 let browser=await chromium.launch({executablePath:process.env.CHROMIUM||chromium.executablePath(),headless:true,args:['--no-sandbox']});
 try{
 for(const viewport of [{width:390,height:844},{width:844,height:390},{width:768,height:1024}]){
  const c=await browser.newContext({viewport,serviceWorkers:'block'}),page=await c.newPage(),errors=[];
  page.on('pageerror',e=>errors.push(String(e)));
  await c.route('https://raw.githubusercontent.com/**',r=>r.fulfill({json:data,headers:{'access-control-allow-origin':'*'}}));
  await page.addInitScript(()=>{ if(!localStorage.getItem('test-seeded')){localStorage.setItem('test-seeded','true');localStorage.setItem('hundeappgo.preview.saved','[0,3]');localStorage.setItem('hundeappgo.preview.recent','[4]')}});
  await page.goto('http://127.0.0.1:'+server.address().port+'/?android=1');await page.getByRole('button',{name:'Blog',exact:true}).click();
  await page.getByText(count()+' Beiträge',{exact:true}).waitFor();await page.getByRole('button',{name:'Für dich',exact:true}).click();await page.getByText(count('human')+' Beiträge',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Für deinen Hund',exact:true}).click();await page.getByText(count('dog')+' Beiträge',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Alle Beiträge',exact:true}).click();
  await page.getByRole('textbox',{name:'Blogbeiträge suchen'}).fill('universum');assert.ok(await page.locator('#articles .article').count()>=2);
  await page.getByRole('button',{name:'Suche löschen'}).click();
  if(data.articles.some(a=>a.bodyTerms?.includes('teleskoparme'))){await page.getByRole('textbox',{name:'Blogbeiträge suchen'}).fill('Teleskoparme');assert.ok(await page.locator('#articles .article').count()>=2);await page.getByRole('button',{name:'Suche löschen'}).click();}
  await page.locator('#keywords summary').click();await page.locator('#keyword-list button').filter({hasText:'Arthrose & Knorpel'}).click();
  assert.ok(await page.locator('#articles .article').count()>1);
  await page.getByRole('button',{name:'Stichwort Arthrose & Knorpel entfernen'}).click();
  await page.getByRole('textbox',{name:'Blogbeiträge suchen'}).fill('novafon');assert.ok(await page.locator('#articles .article').count()>=3);
  assert.ok((await page.locator('#articles a').first().getAttribute('href')).startsWith('https://'));
  await page.locator('#articles button').first().click();await page.getByRole('button',{name:'Merkliste',exact:true}).click();
  assert.ok((await page.locator('#main').innerText()).includes('Patellaluxation'));assert.ok((await page.locator('#main').innerText()).includes('Novafon'));
  await page.reload();await page.waitForTimeout(300);await page.getByRole('button',{name:'Merkliste',exact:true}).click();assert.ok((await page.locator('#main').innerText()).includes('Patellaluxation'));assert.ok((await page.locator('#main').innerText()).includes('Novafon'));
  await page.getByRole('button',{name:'Unterwegs',exact:true}).click();await page.getByText('Runden im Umland',{exact:true}).waitFor();assert.ok(await page.locator('a[href*="google.com/maps"]').count()>=2);
  assert.equal(await page.locator('a[href="tel:+4934169822170"]').count(),1);assert.equal(await page.locator('a[href*="wa.me"]').count(),1);
  await page.getByRole('button',{name:'Start',exact:true}).click();await page.getByText('Physio-Termin buchen',{exact:true}).waitFor();
  await page.getByRole('button',{name:/Papierkörbe & Orte/}).click();
  await page.getByRole('link',{name:/Papierkorbkarte öffnen/}).waitFor();
  assert.equal(await page.getByText('Papierkorb melden',{exact:true}).count(),0);
  for(const name of ['Hundefreundlichen Ort melden','Hundewiese bewerten']){
   await page.getByRole('button',{name:new RegExp(name)}).click();
   await page.getByRole('heading',{name,exact:true}).waitFor();
   await page.getByLabel('Ort / genaue Adresse').fill('Testort');
   await page.locator('#message').fill('Testnachricht');
   await page.evaluate(()=>{window.HundeAppAndroid={open(url){window.testMailUrl=url;}};});
   await page.getByRole('button',{name:'E-Mail vorbereiten'}).click();
   const draft=new URL(await page.evaluate(()=>window.testMailUrl));
   assert.equal(draft.pathname,'amthor@hundephysiotherapie-in-leipzig.de');
   assert.match(draft.searchParams.get('body'),/Testort.*\n[\s\S]*Testnachricht/);
   if(name==='Hundewiese bewerten')assert.match(draft.searchParams.get('body'),/Bewertung: 5 Sterne/);
   assert.equal(await page.evaluate(()=>androidBack()),true);
   await page.getByRole('heading',{name:'Papierkörbe & Orte',exact:true}).waitFor();
  }
  await page.getByRole('button',{name:'Start',exact:true}).click();
  await page.getByRole('button',{name:/Interaktive Hilfe in schwierigen Situationen/}).click();await page.getByRole('heading',{name:'Hand in Pfote'}).waitFor();
  await page.getByRole('button',{name:/Genesung/}).click();assert.ok(await page.locator('button').count()>5);
  assert.equal(await page.evaluate(()=>androidBack()),true);
  await page.getByRole('button',{name:'Mehr',exact:true}).click();await page.getByText('Heilpraxis für Physiotherapie',{exact:true}).waitFor();assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
  await page.screenshot({path:'/tmp/hunde-'+viewport.width+'.png',fullPage:false});
  assert.deepEqual(errors,[]);
  console.log('PASS',viewport.width,viewport.height,'Blog, Merkliste, Touren, Papierkorbkarte ohne Meldefunktion, Ortsmeldung, Hundewiesenbewertung, Hilfe, Kontakt, Termin, Navigation, Layout');
  await c.close();
 }
 // A fresh article is pinned for seven days, survives reload and rotates on day eight.
 const wctx=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'}),wp=await wctx.newPage();
 let liveData=JSON.parse(JSON.stringify(data));
 await wctx.route('https://raw.githubusercontent.com/**',r=>r.fulfill({json:liveData,headers:{'access-control-allow-origin':'*'}}));
 const weeklyCard=wp.locator('#main .sectionrow').filter({hasText:'Beitrag der Woche'}).locator('xpath=following-sibling::div[1]').locator('.article-link strong');
 const openAt=async(day)=>{await wp.clock.setFixedTime(new Date(day+'T12:00:00+01:00'));await wp.goto('http://127.0.0.1:'+server.address().port+'/?android=1');await weeklyCard.waitFor();};
 await openAt('2026-12-29');
 assert.equal(await weeklyCard.textContent(),'Meine Upgrade-Wünsche ans Universum');
 const weekLink=await weeklyCard.locator('xpath=ancestor::a').getAttribute('href');
 assert.equal(weekLink,'https://www.hundephysiotherapie-in-leipzig.de/meine-upgrade-wuensche-ans-universum/');
 liveData.articles.reverse();
 await openAt('2027-01-04');assert.equal(await weeklyCard.textContent(),'Meine Upgrade-Wünsche ans Universum');
 await openAt('2027-01-05');const next=await weeklyCard.textContent();assert.notEqual(next,'Meine Upgrade-Wünsche ans Universum');
 await openAt('2027-01-06');assert.equal(await weeklyCard.textContent(),next);
 liveData.articles.push({title:'Neuer Testbeitrag',source:'dog',cat:'Hundephysio',firstSeen:'2027-01-06',url:'https://www.hundephysiotherapie-in-leipzig.de/neu-test/'});
 await openAt('2027-01-06');assert.equal(await weeklyCard.textContent(),'Neuer Testbeitrag');
 await wctx.close();console.log('PASS Wochenbeitrag Live-Index, Reload, Frist, Rotation, neuer Beitrag');
 // Simulate failed remote JSON: same-origin snapshot should be used.
 const c=await browser.newContext({serviceWorkers:'block'}),p=await c.newPage();await c.route('https://raw.githubusercontent.com/**',r=>r.abort());
 await p.goto('http://127.0.0.1:'+server.address().port+'/?android=1');
 await p.getByRole('button',{name:'Blog',exact:true}).click();await p.getByText(count()+' Beiträge',{exact:true}).waitFor();await p.getByText(/Verzeichnis vom letzten veröffentlichten Stand/).waitFor();
 await c.close();console.log('PASS remote index outage fallback');
 }finally{await browser.close();server.close()}
})().catch(e=>{console.error(e);server.close();process.exitCode=1});
