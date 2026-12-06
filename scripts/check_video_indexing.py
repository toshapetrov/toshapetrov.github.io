"""Offline integration checks. Run from any directory; does not publish."""
from pathlib import Path
from html.parser import HTMLParser
from urllib.parse import urlsplit, unquote, urljoin
import json, subprocess, hashlib, xml.etree.ElementTree as ET
from language_redirects import targets as language_targets
from video_seo import publication_date_ok
ROOT=Path(__file__).resolve().parents[1]
BASE='https://toshapetrov.ru/'
VOID=set('area base br col embed hr img input link meta param source track wbr'.split())
class Check(HTMLParser):
 def __init__(self):
  super().__init__(convert_charrefs=True);self.stack=[];self.links=[];self.videos=[];self.canonical=[];self.ids=[];self.schemas=[];self.data='';self.schema=False;self.h1=0;self.description=False
 def handle_starttag(self,t,attrs):
  a=dict(attrs)
  if t not in VOID:self.stack.append(t)
  if a.get('id'):self.ids.append(a['id'])
  if t=='h1':self.h1+=1
  if t=='video':self.videos.append(a);assert 'controls' in a and a.get('poster')
  if t=='link' and a.get('rel')=='canonical':self.canonical.append(a['href'])
  if t=='meta' and a.get('name')=='description':self.description=bool(a.get('content'))
  for k in ('href','src','poster'):
   if a.get(k):self.links.append(a[k])
  if t=='script' and a.get('type')=='application/ld+json':self.schema=True;self.data=''
 def handle_endtag(self,t):
  if t in VOID:return
  assert self.stack and self.stack[-1]==t, (t,self.stack)
  self.stack.pop()
  if t=='script' and self.schema:self.schemas.append(json.loads(self.data));self.schema=False
 def handle_data(self,d):
  if self.schema:self.data+=d

def snapshot():
 return {p.relative_to(ROOT).as_posix():hashlib.sha256(p.read_bytes()).hexdigest() for p in ROOT.rglob('*') if p.is_file() and 'images' not in p.parts and '__pycache__' not in p.parts}
def publication_dates():
 manifest=json.loads((ROOT/'videos.json').read_text())
 return {(item['page'],item['src']):item['uploadDate'] for item in manifest if item.get('enabled')}
def main():
 for p in ROOT.glob('translations/*.json'):json.loads(p.read_text())
 manifest=json.loads((ROOT/'videos.json').read_text());redirects=language_targets(ROOT)
 enabled=[x for x in manifest if x['enabled'] and x['page'] not in redirects]
 for page,target in redirects.items():
  html=(ROOT/page).read_text()
  assert f'<meta http-equiv="refresh" content="0; url={target}">' in html,page
  assert f'<link rel="canonical" href="{target}">' in html and f'<a href="{target}">' in html,page
  assert '<script' not in html and 'hreflang=' not in html and '<video' not in html,page
 for name in ('sitemap.xml','video-sitemap.xml'):
  tree=ET.parse(ROOT/name);locs=[x.text for x in tree.findall('.//{http://www.sitemaps.org/schemas/sitemap/0.9}loc')];assert len(locs)==len(set(locs)), name
  for loc in locs:
   u=urlsplit(loc);path=u.path.lstrip('/')+('index.html' if u.path.endswith('/') else '')
   assert u.netloc=='toshapetrov.ru' and path not in redirects and (ROOT/path).is_file(),loc
 ns={'s':'http://www.sitemaps.org/schemas/sitemap/0.9','v':'http://www.google.com/schemas/sitemap-video/1.1'}
 sm=ET.parse(ROOT/'video-sitemap.xml');listed={}
 for entry in sm.findall('s:url',ns):
  for v in entry.findall('v:video',ns):
   source=v.findtext('v:content_loc',namespaces=ns)
   if source:
    key=(entry.findtext('s:loc',namespaces=ns),source)
    assert key not in listed,key
    listed[key]=v.findtext('v:publication_date',namespaces=ns)
   else:assert v.findtext('v:player_loc',namespaces=ns)
 expected={}
 for item in enabled:
  page=urljoin(BASE,item['page']);source=urljoin(page,item['src'])
  assert not item.get('draft') and publication_date_ok(item),item['page']
  assert (page,source) not in expected,(page,source)
  expected[page,source]=item['uploadDate']
 assert listed==expected, 'Sitemap video URLs or publication dates differ from videos.json'
 watch=[e for e in enabled if '/videos/' in '/'+e['page']];assert len(watch)==4
 assets=set();links=0
 for e in watch:
  p=ROOT/e['page'];page=Check();page.feed(p.read_text());assert not page.stack
  assert len(page.videos)==1 and page.h1==1 and page.description
  assert len(page.ids)==len(set(page.ids))
  address=BASE+e['page'];assert page.canonical==[address]
  objects=[o for s in page.schemas for o in s.get('@graph',[s]) if o.get('@type')=='VideoObject'];assert len(objects)==1
  assert objects[0]['uploadDate']==e['uploadDate']
  source=urljoin(address,e['src']);same=[pair for pair in listed if pair[1]==source];assert len(same)==1 and all('/videos/' in pair[0] for pair in same)
  for link in page.links:
   u=urlsplit(urljoin(address,link))
   if u.netloc!='toshapetrov.ru':continue
   target=ROOT/(unquote(u.path).lstrip('/')+('index.html' if u.path.endswith('/') else ''));assert target.is_file(),(p,link)
   if u.fragment:
    other=Check();other.feed(target.read_text());assert u.fragment in other.ids,(p,link)
   links+=1
 for e in enabled:
  for key in ('src','poster'):
   u=urlsplit(urljoin(BASE+e['page'],e[key]))
   if u.netloc=='toshapetrov.ru':assets.add(ROOT/unquote(u.path).lstrip('/'))
 for p in sorted(assets):
  assert p.is_file(),p
  probe=subprocess.run(['ffprobe','-v','error','-show_entries','stream=codec_name,width,height','-of','json',str(p)],capture_output=True,text=True,check=True)
  streams=json.loads(probe.stdout)['streams'];assert streams and any(s.get('width',0)>0 and s.get('height',0)>0 for s in streams),p
 print('PASS: XML, JSON, 4 Russian watch pages, HTML nesting, SEO, schemas,',links,'local links,',len(assets),'MP4/WebP assets (ffprobe).')
 dates=publication_dates()
 commands=(['scripts/build_languages.py'],['scripts/video_seo.py','scan'],['scripts/video_seo.py','build'])
 # The first full run normalizes the HTML and manifest. Subsequent runs must be stable.
 snapshots=[]
 for _ in range(2):
  for command in commands:subprocess.run(['python3']+command,cwd=ROOT,check=True,stdout=subprocess.DEVNULL)
  assert publication_dates()==dates,'The build changed enabled videos or their publication dates'
  snapshots.append(snapshot())
 before,after=snapshots
 assert before==after, [p for p in before if before[p]!=after.get(p)]
 print('PASS: language → scan → build cycle is byte-identical.')
if __name__=='__main__':main()
