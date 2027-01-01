const vm=require('node:vm'),fs=require('node:fs'),assert=require('node:assert/strict'),path=require('node:path');
const root=path.resolve(__dirname,'..'),ctx=vm.createContext({URL,Set,Map,console});
vm.runInContext(fs.readFileSync(path.join(root,'blog.js'),'utf8'),ctx);
ctx.data=JSON.parse(fs.readFileSync(path.join(root,'blog-index.json')));
let result=vm.runInContext('validatedBlogIndex(data)',ctx);
assert.ok(result.articles.length>=90);
assert.ok(result.articles.filter(a=>a.source==='human').length>=20);
assert.ok(vm.runInContext('selectBlog(data.articles,data.topics,"Alle","","universum","original").length',ctx)>=2);
assert.ok(vm.runInContext('selectBlog(data.articles,data.topics,"Alle","Arthrose & Knorpel","","az").length',ctx)>1);
assert.ok(vm.runInContext('selectBlog(data.articles,data.topics,"Alle","","novafon","original").length',ctx)>=3);
assert.equal(vm.runInContext('blogKey("https://www.hundephysiotherapie-in-leipzig.de/ber%C3%BChrungen/")===blogKey("https://www.hundephysiotherapie-in-leipzig.de/berührungen/")',ctx),true);
assert.equal(vm.runInContext('blogKey("javascript:alert(1)")',ctx),'');
assert.equal(vm.runInContext('blogKey("https://evil.example/")',ctx),'');
ctx.fixture=[{title:'Universum',url:'https://www.heike-amthor.de/blog/x/',cat:'Heilpraxis',source:'human',bodyTerms:'neuroplastizitaet teleskoparme zehensensoren',keywords:[]},{title:'Zehensensoren',url:'https://www.heike-amthor.de/blog/y/',cat:'Heilpraxis',source:'human',keywords:[]}];
assert.equal(vm.runInContext('selectBlog(fixture,{},"Alle","","teleskoparme","original")[0].title',ctx),'Universum');
assert.equal(vm.runInContext('selectBlog(fixture,{},"Alle","","zehensensoren","original")[0].title',ctx),'Zehensensoren');
assert.equal(vm.runInContext('selectBlog(fixture,{},"Alle","","neuroplastizität teleskoparme","original").length',ctx),1);
console.log('PASS Validierung, beide Quellen, freie Inhaltswortsuche, Relevanz, Stichwörter, Unicode-IDs, URL-Whitelist');

ctx.weekFixture= [
 {title:'Alt A',source:'dog',url:'https://www.hundephysiotherapie-in-leipzig.de/a/'},
 {title:'Alt B',source:'human',url:'https://www.heike-amthor.de/blog/b/'},
 {title:'Universum Hund',source:'dog',date:'2026-12-29',url:'https://www.hundephysiotherapie-in-leipzig.de/universum/'},
 {title:'Universum Mensch',source:'human',date:'2026-12-29',url:'https://www.heike-amthor.de/blog/universum/'}
];
vm.runInContext(`
const d=s=>Date.parse(s+'T12:00:00Z');
let w=chooseWeekly(weekFixture,null,d('2026-12-29'));
if(w.article.title!=='Universum Hund')throw Error('fresh dog priority');
const first=w.state;
w=chooseWeekly([...weekFixture].reverse(),first,d('2027-01-04'));
if(w.article.title!=='Universum Hund'||w.state.until!==first.until)throw Error('stable for seven dates');
w=chooseWeekly(weekFixture,first,d('2027-01-05'));
if(w.article.title==='Universum Hund')throw Error('expiry');
const rotated=w.state;
w=chooseWeekly(weekFixture,rotated,d('2027-01-06'));
if(w.state.id!==rotated.id)throw Error('archive stable');
weekFixture.push({title:'Neuer Beitrag',source:'dog',firstSeen:'2027-01-06',url:'https://www.hundephysiotherapie-in-leipzig.de/neu/'});
w=chooseWeekly(weekFixture,rotated,d('2027-01-06'));
if(w.article.title!=='Neuer Beitrag')throw Error('new undated post priority');
w=chooseWeekly(weekFixture,w.state,d('2027-01-13'));
if(w.state.id===rotated.id||w.article.title==='Universum Hund')throw Error('no repeats');
`,ctx);
console.log('PASS Wochenbeitrag: neu, Reload, 7 Tage, Rotation, neue undatierte Artikel, keine Wiederholung');
