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
 for(const a of data.articles){const k=blogKey(a.url);byKey.set(k,{url:a.url,title:a.title,cat:String(a.cat??''),source:a.source,subtitle:typeof a.subtitle==='string'?a.subtitle.slice(0,1000):'',date:/^\d{4}-\d{2}-\d{2}$/.test(a.date)?a.date:'',keywords:Array.isArray(a.keywords)?a.keywords.filter(k=>typeof k==='string'&&k.length<100).slice(0,100):[]})}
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
  const data=await r.json();return validatedBlogIndex(data)
 }finally{clearTimeout(timeout)}
}
function articleTerms(a,topics){
 const aliases=(a.keywords||[]);
 return normalizeBlog([a.title,a.subtitle,a.cat,blogKey(a.url),...aliases].join(' '))
}
function selectBlog(articles,topics,source,topic,query,sort){
 const terms=normalizeBlog(query.trim()).split(/\s+/).filter(Boolean);
 const eligible=articles.filter(a=>(source==='Alle'||a.source===source)&&(!topic||(a.keywords||[]).includes(topic)));
 let list=eligible.filter(a=>terms.every(t=>articleTerms(a,topics).includes(t)));
 if(!list.length&&terms.length)list=eligible.filter(a=>terms.every(t=>normalizeBlog((a.keywords||[]).flatMap(k=>topics[k]||[]).join(' ')).includes(t)));
 if(sort==='az')list.sort((a,b)=>a.title.localeCompare(b.title,'de'));
 if(sort==='latest')list.sort((a,b)=>(b.date||'').localeCompare(a.date||''));
 return list
}
