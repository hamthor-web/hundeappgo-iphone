import sys,pathlib,unittest,json
from lxml import html
sys.path.insert(0,str(pathlib.Path(__file__).resolve().parents[1]/'scripts'))
import sync_blogs as s
class TestIndex(unittest.TestCase):
 def test_dog_navigation_and_overview(self):
  # Matches the observed Jimdo DOM: the menu may contain a new post that has
  # not yet appeared in the editorial overview.
  nav=''.join(f'<li><a href="/blog/krankheiten/beitrag-{n}/">Beitrag {n}</a></li>' for n in range(25))
  doc=html.fromstring(f'<div><li><a href="/blog/">Blog</a><ul><li><a href="/blog/krankheiten/">Rund um die Hundephysiotherapie</a><ul>{nav}<li><a href="/blog/krankheiten/neuer-beitrag/">Neuer Beitrag über Arthrose</a></li></ul></li><li><a href="/datenschutz-app/">Datenschutz</a></li></ul></li><div class="cc-m-hgrid-column"><div><h2>Aktivität</h2></div><a href="/hundewanderung/">Wandern</a><a href="https://evil.example/">Nicht aufnehmen</a><a href="/blog/aktiv/"><img src="x"></a></div></div>')
  items=s.dog_listing(doc);urls={a['url'] for a in items};self.assertEqual(len(items),27)
  self.assertIn(s.DOG+'/blog/krankheiten/neuer-beitrag/',urls);self.assertNotIn(s.DOG+'/datenschutz-app/',urls)
 def test_human_pagination(self):
  def get(url):
   n=2 if 'query-page=2' in url else 1
   return html.fromstring(f'<main><li class="wp-block-post"><h2 class="wp-block-post-title"><a href="/blog/neu-{n}/">Schmerz und Stress {n}</a></h2><time datetime="2026-12-29T12:00:00+01:00"></time><p class="wp-block-post-excerpt__excerpt">Massagen</p></li><a href="/blog/?query-page=2">2</a><a href="/blog/?query-page=1">1</a></main>')
  items=s.human_listing(get);self.assertEqual(len(items),2);self.assertEqual(items[1]['date'],'2026-12-29');self.assertEqual(items[0]['subtitle'],'Massagen')
  self.assertIn('Schmerz',s.annotate(items[0])['keywords'])
 def test_legacy_and_unicode_and_shrink(self):
  old=s.merge([],[])
  self.assertEqual(len(old['articles']),68)
  self.assertEqual(s.canonical('/berührungen/',s.DOG),s.canonical('/ber%C3%BChrungen/',s.DOG))
  self.assertIsNone(s.canonical('javascript:alert(1)',s.DOG))
  with self.assertRaises(ValueError):s.merge([],[],{'articles':old['articles']+[{'source':'human','url':s.HUMAN+'/blog/missing/','title':'Missing'}]})
 def test_seo_change_and_same_title_across_practices(self):
  new=s.DOG+'/blog/gedanken/meine-upgrade-w%C3%BCnsche-ans-universum/'
  old=s.DOG+'/blog/gedanken/alter-test-link/'
  t='Meine Upgrade-Wünsche ans Universum'
  current=s.row(new,t,'Gedankenspiele','dog')
  obsolete=s.row(old,'  MEINE Upgrade–Wünsche ans Universum  ','Gedankenspiele','dog')
  human=s.row(s.HUMAN+'/blog/anderer-beitrag/',t,'Heilpraxis','human')
  # Menu link first, old manually-curated link second; a legacy link must not win.
  from unittest.mock import patch
  with patch.object(s,'LEGACY',s.LEGACY+[obsolete]):
   previous={'articles':s.merge([],[])['articles']+[current,human]}
   data=s.merge([current,obsolete],[human],previous)
  matches=[a for a in data['articles'] if s.title_key(a)==s.title_key(current)]
  self.assertEqual([a['url'] for a in matches],[new])
  self.assertIn(human['url'],[a['url'] for a in data['articles']])
  self.assertNotIn(old,[a['url'] for a in data['articles']])
 def test_newest_dated_duplicate_and_distinct_titles(self):
  older=s.row(s.HUMAN+'/blog/alt/','Gleicher Titel','Heilpraxis','human',date='2026-01-01')
  newer=s.row(s.HUMAN+'/blog/neu/','Gleicher Titel','Heilpraxis','human',date='2026-12-29')
  different=s.row(s.HUMAN+'/blog/different/','Gleicher Titel mit Zusatz','Heilpraxis','human')
  self.assertEqual([a['url'] for a in s.unique_articles([older,newer,different])],[newer['url'],different['url']])
 def test_body_index_excludes_comments_and_chrome(self):
  human=html.fromstring('<main><nav>Navigationstext</nav><div class="post-content-wrapper"><p>Ein künstlicher Teleskoparm trainiert die Neuroplastizität.</p><form>Kommentar E-Mail</form><div id="comments">Nicht indexieren</div></div><footer>Impressum</footer></main>')
  terms=s.body_terms(s.extract_body(human,'human')).split()
  self.assertIn('teleskoparm',terms);self.assertIn('neuroplastizitaet',terms)
  self.assertNotIn('navigationstext',terms);self.assertNotIn('kommentar',terms);self.assertNotIn('impressum',terms)
  dog=html.fromstring('<div><div id="content_area"><p>Hirn und Teleskoparme verändern die Wahrnehmung</p></div><div>Terminbuchung</div></div>')
  self.assertNotIn('terminbuchung',s.body_terms(s.extract_body(dog,'dog')))
 def test_body_cache(self):
  row=s.row(s.HUMAN+'/blog/neu/','Körper','Heilpraxis','human')
  current={'articles':[row]}
  old={'articles':[{**row,'bodyTerms':'teleskoparme', 'bodyChecked':s.datetime.now(s.timezone.utc).date().isoformat()}]}
  r=s.enrich(current,old,get=lambda _:self.fail('Cached article should not be fetched'))
  self.assertEqual(r['articles'][0]['bodyTerms'],'teleskoparme')
 def test_publication_metadata(self):
  old=s.row(s.DOG+'/alter-link/','Alter Beitrag','Hundephysio','dog')
  known=s.row(s.DOG+'/bisher/','Bekannter Beitrag','Hundephysio','dog')
  old['firstSeen']='2026-12-20'
  renamed=s.row(s.DOG+'/neuer-link/','Alter Beitrag','Hundephysio','dog')
  fresh=s.row(s.DOG+'/neu/','Brandneuer Beitrag','Hundephysio','dog')
  universe=s.row(s.DOG+'/meine-upgrade-wuensche-ans-universum/','Meine Upgrade-Wünsche ans Universum','Gedankenspiele','dog')
  records=s.publication_metadata([renamed,known.copy(),fresh,universe],{'articles':[old,known]},'2026-12-29')
  self.assertEqual(records[0]['firstSeen'],'2026-12-20')
  self.assertNotIn('firstSeen',records[1])
  self.assertEqual(records[2]['firstSeen'],'2026-12-29')
  self.assertEqual(records[3]['date'],'2026-12-29')
 def test_seed(self):
  data=json.loads((s.ROOT/'blog-index.json').read_text())
  self.assertGreaterEqual(len(data['articles']),90)
  self.assertGreaterEqual(sum(a['source']=='human' for a in data['articles']),20)
  self.assertEqual(len(set(a['url'] for a in data['articles'])),len(data['articles']))
  self.assertGreaterEqual(len([a for a in data['articles'] if 'universum' in a['title'].casefold()]),2)
if __name__=='__main__':unittest.main()
