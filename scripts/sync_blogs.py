"""Generate metadata only from the public blog listings; articles open at their source.
No account, visitor data, cookies or externally supplied HTML is included in the app.
"""
from __future__ import annotations
import argparse, json, pathlib, re, sys, unicodedata, urllib.request, urllib.parse
from concurrent.futures import ThreadPoolExecutor
from collections import Counter
import time
from datetime import datetime, timezone, date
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

# Index individual normalized words only, not copies of article text. Website
# navigation, author/category panels, comments and forms are excluded.
STOP=set("aber alle allem allen aller alles als also am an auch auf aus bei bis da dabei dadurch dagegen daher damit dann das dass dein deine dem den denn der des die dies diese diesem diesen dieser dieses doch dort du durch ein eine einem einen einer eines er es etwas fuer gegen gehabt haben hat hatte hier hin hinter ich ihr ihre im in ist ja jede jeder jedem jeden jetzt kann keine kein kommen konnte koennen lassen man mehr mein meine mit muss nach nicht nichts noch nun nur ob oder ohne sehr sein seine selbst sich sie sind so soll sondern ueber um und uns unser unter vom von vor war waren warum was weil weiter welche welcher welches wenn wer werde werden wie wieder wir wird wo wurde zu zum zur zwischen".split())
def extract_body(doc,source):
    if source=='human':
        roots=doc.xpath('//*['+class_expr('post-content-wrapper')+']')
    else:
        roots=doc.xpath('//*[@id="content_area"]')
    if not roots: raise ValueError('Kein eindeutiger Artikeltext')
    root=roots[0]
    for el in root.xpath('.//script|.//style|.//form|.//nav|.//footer|.//*[@id="respond" or @id="comments" or @id="commentform"]|.//*['+class_expr('wp-block-comments')+' or '+class_expr('j-comments')+' or '+class_expr('comment-list')+']'):
        if el.getparent() is not None: el.getparent().remove(el)
    text=' '.join(root.itertext())
    if len(text.strip())<30: raise ValueError('Leerer Artikeltext')
    return text

def body_terms(text):
    words=re.findall(r'[a-z0-9]+',norm(text))
    counts=Counter(w for w in words if ((len(w)>=3 and not w.isdigit()) or w in {'op','hd'}) and w not in STOP and len(w)<=60)
    # A compact bag of individual words, not verbatim passages; retain up to
    # 1200 distinct terms, prioritizing frequent terms for exceptionally long pages.
    return ' '.join(sorted(w for w,_ in counts.most_common(1200)))

def annotate(r):
    h=norm(' '.join([r['title'],r.get('subtitle',''),urllib.parse.unquote(r['url']).split('/')[-2] if r['url'].endswith('/') else r['url']]))
    # Curated topic list remains conservative: it uses the visible metadata.
    r=dict(r);r['keywords']=[name for name,aliases in TOPICS.items() if any(norm(term) in h for term in aliases)]
    return r

def enrich(index,previous,get=fetch,force=False):
    old={x['url']:x for x in (previous or {}).get('articles',[])}
    today=datetime.now(timezone.utc).date()
    def work(a):
        if a['url']=='#hand-in-pfote':return a
        prev=old.get(a['url'],{})
        checked=prev.get('bodyChecked','')
        try: fresh=(today-date.fromisoformat(checked)).days<7
        except ValueError: fresh=False
        changed=any(a.get(k)!=prev.get(k) for k in ('title','subtitle','date'))
        if not force and fresh and not changed and prev.get('bodyTerms'):
            return {**a,'bodyTerms':prev['bodyTerms'],'bodyChecked':checked}
        try:
            terms=body_terms(extract_body(get(a['url']),a['source']))
            if not terms: raise ValueError('Keine indexierbaren Wörter')
            return {**a,'bodyTerms':terms,'bodyChecked':today.isoformat()}
        except Exception as e:
            # One broken old link does not discard the archive. Keep the prior
            # term set when possible; title and keywords remain searchable.
            print(f"Artikeltext nicht verfügbar: {a['url']} ({type(e).__name__})",file=sys.stderr)
            return {**a,**({k:prev[k] for k in ('bodyTerms','bodyChecked') if k in prev})}
    with ThreadPoolExecutor(max_workers=3) as pool:
        index['articles']=list(pool.map(work,index['articles']))
    return index

def title_key(article):
    # Only exact normalized titles within the same practice count as duplicates.
    # No fuzzy matching or cross-practice merging; similar topics are distinct.
    title=unicodedata.normalize('NFKC',article['title']).casefold()
    title=re.sub(r'[‐‑‒–—−]', '-', title)
    return (article['source'], ' '.join(title.split()))

def unique_articles(articles, preferred=()):
    """Same URL or same normalized title: prefer live links, then newest date.

    Ties keep the first occurrence. Jimdo's menu is read before the manual
    overview, so its current link wins over an outdated editorial link.
    """
    live=set(preferred)
    ordered=sorted(enumerate(articles),key=lambda pair: (
        pair[1]['url'] in live, pair[1].get('date','')
    ),reverse=True)
    urls=set(); titles=set(); kept=[]
    for pos,a in ordered:
        u=a['url']; title=title_key(a)
        if u in urls or title in titles:
            print(f"Duplikat übersprungen: {a['title']} ({u})")
            continue
        urls.add(u); titles.add(title); kept.append((pos,a))
    return [a for _,a in sorted(kept,key=lambda pair:pair[0])]

def publication_metadata(articles, old, today):
    # Jimdo frequently supplies no publication date. Record the first reliable
    # discovery of new entries, never the routine body-check date. URL-only
    # changes retain metadata via the normalized title and source.
    previous = (old or {}).get('articles', [])
    by_url = {a['url']: a for a in previous}
    by_title = {title_key(a): a for a in previous}
    for a in articles:
        prev = by_url.get(a['url']) or by_title.get(title_key(a))
        if prev:
            for field in ('date','firstSeen'):
                if not a.get(field) and prev.get(field):
                    a[field] = prev[field]
        elif previous and not a.get('date') and a['url'] != '#hand-in-pfote':
            a['firstSeen'] = today
        # The owner confirmed this article was published on 29 December 2026.
        if a['source']=='dog' and title_key(a)==('dog','meine upgrade-wünsche ans universum'):
            a['date']='2026-12-29'
    return articles

def merge(dog,human,old=None):
    existing={}
    current=unique_articles(dog+human)
    current_urls={a['url'] for a in current}
    for x in LEGACY:
        u=canonical(x['url'],DOG)
        existing[u]={**x,'url':u,'source':'dog'}
    # Preserve established display wording for identical URLs only. When the
    # SEO address changes, the live listing wins over the older archive link.
    for x in current:
        if x['url'] in existing:
            existing[x['url']].update({k:v for k,v in x.items() if k not in ('title','cat')})
        else: existing[x['url']]=x
    articles=unique_articles(list(existing.values()),current_urls)
    if old:
        # Count unique previous contributions, not duplicate links being
        # deliberately removed. A genuine source loss still fails closed.
        previous=unique_articles(old.get('articles',[]))
        counts={source:sum(x.get('source')==source for x in previous) for source in ('dog','human')}
        for source,n in counts.items():
            current_count=sum(x['source']==source for x in articles)
            if current_count < n: raise ValueError(f'{source}: Index würde von {n} auf {current_count} schrumpfen; manuell prüfen')
    articles=publication_metadata(articles,old,datetime.now(timezone.utc).date().isoformat())
    return {'version':1,'topics':TOPICS,'articles':[annotate(r) for r in articles]}

def main():
    parser=argparse.ArgumentParser()
    parser.add_argument('--output',type=pathlib.Path,default=ROOT/'blog-index.json')
    args=parser.parse_args()
    old=json.loads(args.output.read_text()) if args.output.exists() else None
    result=enrich(merge(dog_listing(fetch(DOG+'/blog/')),human_listing(),old),old)
    data=json.dumps(result,ensure_ascii=False,indent=2)+'\n'
    if not args.output.exists() or args.output.read_text()!=data:
        temp=args.output.with_suffix('.tmp')
        temp.write_text(data);temp.replace(args.output)
    print(f"Volltext-Stichwortindex: {sum(bool(a.get('bodyTerms')) for a in result['articles'])}/{len(result['articles'])} Artikel")
    print(f"Index: {len(result['articles'])} Beiträge; " + ', '.join(f"{s}: {sum(a['source']==s for a in result['articles'])}" for s in ('dog','human')))
if __name__=='__main__': main()
