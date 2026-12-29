"""Generate metadata only from the public blog listings; articles open at their source.
No account, visitor data, cookies or externally supplied HTML is included in the app.
"""
from __future__ import annotations
import argparse, json, pathlib, re, sys, unicodedata, urllib.request, urllib.parse
from datetime import datetime, timezone
from lxml import html

ROOT = pathlib.Path(__file__).resolve().parents[1]
DOG = 'https://www.hundephysiotherapie-in-leipzig.de'
HUMAN = 'https://www.heike-amthor.de'
BLOG_URLS = (DOG+'/blog/', HUMAN+'/blog/')
TOPICS = json.loads((ROOT/'scripts/topics.json').read_text())
LEGACY = json.loads((ROOT/'scripts/legacy-blog.json').read_text())
GROUPS = {'/blog/krankheiten/':'Hundephysio','/blog/aktiv/':'Aktiv unterwegs','/blog/gedanken/':'Gedankenspiele'}
HEADINGS = {'hundephysio':'Hundephysio','aktivität':'Aktiv unterwegs','gedankenspiele':'Gedankenspiele'}
ALLOWED = {urllib.parse.urlsplit(x).hostname for x in (DOG,HUMAN)}
EXCLUDED = {'/blog/','/blog/krankheiten/','/blog/aktiv/','/blog/gedanken/','/blog/gedanken/links/','/datenschutz-app/','/app-impressum/','/haftungsausschluss-hundeappgo/'}

def norm(x):
    x = x.casefold().replace('ä','ae').replace('ö','oe').replace('ü','ue')
    return ''.join(c for c in unicodedata.normalize('NFKD',x) if not unicodedata.combining(c))

def canonical(url, base):
    if url == '#hand-in-pfote': return url
    u=urllib.parse.urlsplit(urllib.parse.urljoin(base+'/',url))
    if u.scheme!='https' or u.hostname not in ALLOWED or u.username or u.password or u.port not in (None,443): return None
    path=urllib.parse.quote(urllib.parse.unquote(u.path),safe='/-._~')
    path=path.rstrip('/')+'/'
    return urllib.parse.urlunsplit(('https',u.hostname,path,'',''))

def fetch(url):
    u=urllib.parse.urlsplit(url)
    if u.scheme!='https' or u.hostname not in ALLOWED: raise ValueError('Unzulässige Quelle')
    req=urllib.request.Request(url,headers={'User-Agent':'HundeAppGo-Blogindex/1.0 (public blog listings; heike-amthor.de)'})
    with urllib.request.urlopen(req,timeout=25) as r:
        if urllib.parse.urlsplit(r.geturl()).hostname not in ALLOWED: raise ValueError('Unerwartete Weiterleitung')
        data=r.read(8_000_001)
    if len(data)>8_000_000: raise ValueError('Quelle zu groß')
    return html.fromstring(data)

def tx(el): return ' '.join(el.text_content().split())
def class_expr(name): return "contains(concat(' ', normalize-space(@class), ' '), ' "+name+" ')"
def row(url,title,category,source,subtitle='',date=''):
    r={'url':url,'title':title,'cat':category,'source':source}
    if subtitle: r['subtitle']=subtitle
    if re.fullmatch(r'\d{4}-\d{2}-\d{2}',date[:10]): r['date']=date[:10]
    return r

def dog_listing(doc):
    result={}
    # Jimdo blog branch: includes links not yet placed on the editorial landing page.
    for node in doc.xpath('//li[a[@href="/blog/"]]'):
        for group in node.xpath('./ul/li'):
            head=group.xpath('./a[1]')
            if not head: continue
            category=GROUPS.get(urllib.parse.urlsplit(head[0].get('href','')).path)
            if category is None: continue
            for a in group.xpath('./ul//li/a[@href]'):
                add_dog(result,a,category)
    # The hand-curated landing page also contains references outside the menu.
    for heading in doc.xpath('//h2'):
        category=HEADINGS.get(tx(heading).casefold())
        if not category: continue
        column=heading.xpath('ancestor::div['+class_expr('cc-m-hgrid-column')+'][1]')
        if not column: continue
        for a in column[0].xpath('.//a[@href]'):
            if tx(a): add_dog(result,a,category)
    if len(result)<25: raise ValueError(f'Hundephysio: unerwartet nur {len(result)} Bloglinks')
    return list(result.values())

def add_dog(result,a,category):
    url=canonical(a.get('href',''),DOG)
    if not url or not url.startswith(DOG+'/') or urllib.parse.urlsplit(url).path in EXCLUDED: return
    title=tx(a)
    if not title or len(title)>250: return
    # In-app support card is already in the stable archive.
    if '/interaktive-hilfe-bei-unsicherheit-' in url: return
    result.setdefault(url,row(url,title,category,'dog'))

def human_page(doc):
    result=[]
    for post in doc.xpath('//*['+class_expr('wp-block-post')+']'):
        title=post.xpath('.//*['+class_expr('wp-block-post-title')+']//a[@href]')
        if not title: continue
        a=title[0]
        u=canonical(a.get('href',''),HUMAN)
        if not u or not u.startswith(HUMAN+'/blog/') or u==HUMAN+'/blog/': continue
        excerpt=post.xpath('.//*['+class_expr('wp-block-post-excerpt__excerpt')+']')
        date=post.xpath('.//time/@datetime')
        result.append(row(u,tx(a),'Heilpraxis','human',tx(excerpt[0]) if excerpt else '',date[0] if date else ''))
    if not result: raise ValueError('Heilpraxis: keine Beiträge auf einer Blogseite')
    # Only follow the actual, same-origin pagination of the blog.
    pages=set()
    for a in doc.xpath('//a[contains(@href,"query-page=")]'):
        u=urllib.parse.urlsplit(urllib.parse.urljoin(HUMAN+'/blog/',a.get('href')))
        p=urllib.parse.parse_qs(u.query).get('query-page',[''])[0]
        if u.scheme=='https' and u.hostname==urllib.parse.urlsplit(HUMAN).hostname and u.path=='/blog/' and p.isdigit() and 1<=int(p)<=100: pages.add(int(p))
    return result,pages

def human_listing(get=fetch):
    pending={1}; seen=set(); result={}
    while pending:
        n=min(pending); pending.remove(n)
        if n in seen: continue
        seen.add(n)
        items,pages=human_page(get(HUMAN+'/blog/'+('' if n==1 else '?query-page='+str(n))))
        if all(a['url'] in result for a in items): raise ValueError('Heilpraxis: Seitennummerierung lieferte Duplikate')
        result.update((r['url'],r) for r in items)
        pending.update(pages-seen)
    return list(result.values())

def annotate(r):
    # Keyword matching combines semantic synonym groups with each real title,
    # editor-supported excerpt and URL. Avoid indexing common nav/footer words.
    hay=norm(' '.join([r['title'],r.get('subtitle',''),urllib.parse.unquote(r['url']).split('/')[-2] if r['url'].endswith('/') else r['url']]))
    matches=[name for name,aliases in TOPICS.items() if any(norm(term) in hay for term in aliases)]
    r=dict(r);r['keywords']=matches
    return r

def merge(dog,human,old=None):
    existing={}
    for x in LEGACY:
        u=canonical(x['url'],DOG)
        existing[u]={**x,'url':u,'source':'dog'}
    # Preserve the wording/order of existing dog archive links; live navigation
    # adds new posts and brings additional URLs into the directory.
    for x in dog+human:
        if x['url'] in existing:
            existing[x['url']].update({k:v for k,v in x.items() if k not in ('title','cat')})
        else: existing[x['url']]=x
    if old:
        # Fail closed if a page format or pagination changes and the new index
        # unexpectedly loses source entries. Keep the prior file untouched.
        counts={source:sum(x.get('source')==source for x in old.get('articles',[])) for source in ('dog','human')}
        for source,n in counts.items():
            current=sum(x['source']==source for x in existing.values())
            if current < n: raise ValueError(f'{source}: Index würde von {n} auf {current} schrumpfen; manuell prüfen')
    return {'version':1,'topics':TOPICS,'articles':[annotate(r) for r in existing.values()]}

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--output',type=pathlib.Path,default=ROOT/'blog-index.json')
    args=parser.parse_args()
    old=json.loads(args.output.read_text()) if args.output.exists() else None
    result=merge(dog_listing(fetch(DOG+'/blog/')),human_listing(),old)
    data=json.dumps(result,ensure_ascii=False,indent=2)+'\n'
    if not args.output.exists() or args.output.read_text()!=data:
        temp=args.output.with_suffix('.tmp')
        temp.write_text(data);temp.replace(args.output)
    print(f"Index: {len(result['articles'])} Beiträge; " + ', '.join(f"{s}: {sum(a['source']==s for a in result['articles'])}" for s in ('dog','human')))
if __name__=='__main__': main()
