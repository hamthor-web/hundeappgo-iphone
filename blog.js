/* The public originals remain on the two practice websites. This file only
   validates and displays the generated, link-based index. */
const BLOG_SOURCE_URLS={
 dog:'https://www.hundephysiotherapie-in-leipzig.de/blog/',
 human:'https://www.heike-amthor.de/blog/'
};
const BLOG_INDEX_LIVE='https://raw.githubusercontent.com/hamthor-web/hundeappgo-iphone/main/blog-index.json';
const blogHosts=new Set(Object.values(BLOG_SOURCE_URLS).map(u=>new URL(u).hostname));
function blogKey(raw){
 if(raw==='#hand-in-pfote')return raw;
 try{
  const u=new URL(raw);
  if(u.protocol!=='https:'||!blogHosts.has(u.hostname)||u.username||u.password||u.port)return '';
  return u.origin+decodeURIComponent(u.pathname).replace(/\/+$/,'')+'/';
 }catch{return ''}
}
function normalizeBlog(s){return String(s??'').toLowerCase().replace(/ä/g,'ae').replace(/ö/g,'oe').replace(/ü/g,'ue').replace(/ß/g,'ss').normalize('NFD').replace(/[\u0300-\u036f]/g,'')}
function validBlogArticle(a){
 return a&&typeof a.title==='string'&&a.title.length>0&&a.title.length<=300&&typeof a.url==='string'&&!!blogKey(a.url)&&['dog','human'].includes(a.source)&&((a.url==='#hand-in-pfote'&&a.source==='dog')||(a.url!=='#hand-in-pfote'&&new URL(a.url).hostname===new URL(BLOG_SOURCE_URLS[a.source]).hostname));
}
function validatedBlogIndex(data){
 if(data?.version!==1||!Array.isArray(data.articles)||data.articles.length<68||data.articles.length>5000||!data.articles.every(validBlogArticle))throw Error('Ungültiger Index');
 const byKey=new Map();
 for(const a of data.articles){const k=blogKey(a.url);byKey.set(k,{url:a.url,title:a.title,cat:String(a.cat??''),source:a.source,subtitle:typeof a.subtitle==='string'?a.subtitle.slice(0,1000):'',date:/^\d{4}-\d{2}-\d{2}/.test(a.date)?a.date.slice(0,10):'',firstSeen:/^\d{4}-\d{2}-\d{2}$/.test(a.firstSeen)?a.firstSeen:'',bodyTerms:typeof a.bodyTerms==='string'?a.bodyTerms.slice(0,100000):'',keywords:Array.isArray(a.keywords)?a.keywords.filter(k=>typeof k==='string'&&k.length<100).slice(0,100):[]})}
 if(![...byKey.values()].some(a=>a.source==='human'))throw Error('Heilpraxis fehlt');
 let topics=Object.create(null);
 for(const [k,v] of Object.entries(data.topics||{})){if(k.length<100&&Array.isArray(v))topics[k]=v.filter(t=>typeof t==='string'&&t.length<100).slice(0,100)}
 return {articles:[...byKey.values()],topics};
}
async function blogFetch(url){
 const controller=new AbortController(),timeout=setTimeout(()=>controller.abort(),8000);
 try{
  const r=await fetch(url,{cache:'no-store',credentials:'omit',signal:controller.signal});
  if(!r.ok)throw Error('HTTP '+r.status);
  const data=await r.json(),result=validatedBlogIndex(data);
  // Retain validated link metadata, including newly bookmarked articles, even on first launch.
  try{if('caches' in window)await (await caches.open('hundeappgo-pwa-blog-index-v1')).put(new URL(url,location.href).href,new Response(JSON.stringify(data),{headers:{'Content-Type':'application/json'}}))}catch{}
  return result
 }finally{clearTimeout(timeout)}
}
const queryStop=new Set('der die das den dem des ein eine einen einem einer im am an auf bei mit von zum zur in und oder fuer'.split(' '));
function wordMatch(text,term){
 if(term.length>2)return text.includes(term);
 return text.split(/[^a-z0-9]+/).includes(term)
}
function articleTerms(a,topics){
 return normalizeBlog([a.title,a.subtitle,a.cat,blogKey(a.url),...(a.keywords||[])].join(' '))
}
function relevance(a,topics,terms,phrase){
 const title=normalizeBlog(a.title);
 const summary=normalizeBlog(a.subtitle||'');
 const metadata=articleTerms(a,topics);
 const body=normalizeBlog(a.bodyTerms||'');
 const aliases=normalizeBlog((a.keywords||[]).flatMap(k=>topics[k]||[]).join(' '));
 let score=phrase&&title.includes(phrase)?25:0;
 for(const t of terms){
  if(wordMatch(title,t))score+=16;
  else if(wordMatch(summary,t))score+=9;
  else if(wordMatch(metadata,t))score+=5;
  else if(wordMatch(body,t))score+=3;
  else if(wordMatch(aliases,t))score+=1;
  else return -1;
 }
 return score
}
function selectBlog(articles,topics,source,topic,query,sort){
 const phrase=normalizeBlog(query.trim());
 const words=phrase.match(/[a-z0-9]+/g)||[];
 const filtered=words.filter(t=>!queryStop.has(t));
 const terms=filtered.length?filtered:words;
 const eligible=articles.filter(a=>(source==='Alle'||a.source===source)&&(!topic||(a.keywords||[]).includes(topic)));
 let ranked=eligible.map(a=>({a,score:relevance(a,topics,terms,phrase)})).filter(x=>x.score>=0);
 if(terms.length){const direct=ranked.filter(x=>terms.every(t=>wordMatch(articleTerms(x.a,topics),t)||wordMatch(normalizeBlog(x.a.bodyTerms||''),t)));if(direct.length)ranked=direct}
 if(sort==='az')ranked.sort((a,b)=>a.a.title.localeCompare(b.a.title,'de'));
 else if(sort==='latest')ranked.sort((a,b)=>(b.a.date||'').localeCompare(a.a.date||''));
 else if(terms.length)ranked.sort((a,b)=>b.score-a.score);
 return ranked.map(x=>x.a)
}

// A week belongs to an article, not to the current length/order of the index.
// The identity survives an SEO URL change; sources remain distinct.
const BLOG_DAY=86400000;
function weeklyKey(a){return a.source+'|'+normalizeBlog(a.title).replace(/[‐‑‒–—−]/g,'-').trim().replace(/\s+/g,' ')}
function berlinBlogDay(now){return Date.parse(new Intl.DateTimeFormat('sv-SE',{timeZone:'Europe/Berlin',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(now))+'T00:00:00Z')/BLOG_DAY}
function articleDay(a){
 const raw=a.date||a.firstSeen||'';
 const day=Date.parse(raw+'T00:00:00Z')/BLOG_DAY;
 return Number.isFinite(day)?day:-Infinity
}
function chooseWeekly(articles,previous,now=Date.now()){
 const today=berlinBlogDay(now), byId=new Map();
 for(const a of articles)if(a.url!=='#hand-in-pfote')byId.set(weeklyKey(a),a);
 const pool=[...byId.values()].sort((a,b)=>weeklyKey(a).localeCompare(weeklyKey(b),'de'));
 if(!pool.length)return {article:null,state:previous};
 const p=previous&&typeof previous==='object'?previous:{};
 const history=new Set(Array.isArray(p.history)?p.history.filter(k=>typeof k==='string'):[]);
 const current=byId.get(p.id);
 const latest=Number.isFinite(p.latest)?p.latest:-Infinity;
 const fresh=pool.filter(a=>articleDay(a)<=today&&articleDay(a)>today-7)
  .sort((a,b)=>articleDay(b)-articleDay(a)||(a.source===b.source?0:a.source==='dog'?-1:1)||weeklyKey(a).localeCompare(weeklyKey(b),'de'));
 // Equal-date posts do not cause repeated changes while the same day is active.
 const newcomer=fresh.find(a=>articleDay(a)>latest);
 if(!newcomer&&current&&Number.isFinite(p.until)&&today<p.until)return {article:current,state:p};
 let chosen=newcomer||pool.find(a=>!history.has(weeklyKey(a))&&a!==current);
 if(!chosen){history.clear();chosen=pool.find(a=>a!==current)||pool[0]}
 const id=weeklyKey(chosen);history.add(id);
 const day=newcomer?articleDay(newcomer):today;
 return {article:chosen,state:{id,until:day+7,latest:Math.max(latest,...fresh.map(articleDay))===-Infinity?null:Math.max(latest,...fresh.map(articleDay)),history:[...history]}};
}
