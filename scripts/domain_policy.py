"""Apply RU/COM canonical policy after generation; preserve locally accessible mirrors."""
from pathlib import Path
from urllib.parse import urlsplit
import re,json,xml.etree.ElementTree as ET
NS='http://www.sitemaps.org/schemas/sitemap/0.9'

def apply(root):
 root=Path(root);com=(root/'CNAME').read_text().strip()=='toshapetrov.com'
 pages={}
 for p in root.rglob('*.html'):
  if any(part.startswith('.') for part in p.relative_to(root).parts):continue
  s=p.read_text()
  if not re.search(r'<link\b[^>]*rel="canonical"',s):continue
  path=p.relative_to(root).as_posix()
  if com:lang,rel=('ru',path[3:]) if path.startswith('ru/') else ('zh',path[3:]) if path.startswith('zh/') else ('en',path)
  else:lang,rel=('en',path[3:]) if path.startswith('en/') else ('zh',path[3:]) if path.startswith('zh/') else ('ru',path)
  pages[(lang,rel)]=p
 def preferred(lang,rel):
  suffix='' if rel=='index.html' else rel
  return ('https://toshapetrov.ru/' if lang=='ru' else 'https://toshapetrov.com/'+('zh/' if lang=='zh' else ''))+suffix
 for (lang,rel),p in pages.items():
  s=p.read_text();canon=preferred(lang,rel)
  if '<meta http-equiv="refresh"' in s:continue
  old=re.search(r'<link\b[^>]*rel="canonical"[^>]*href="([^"]+)"',s)[1]
  s=re.sub(r'(<link\b[^>]*rel="canonical"[^>]*href=")[^"]+',lambda m:m[1]+canon,s)
  s=re.sub(r'<link\b[^>]*rel="alternate"[^>]*hreflang="[^"]+"[^>]*>\s*','',s)
  available=[target for target in ('ru','en','zh') if (target,rel) in pages]
  alternates=''.join('<link rel="alternate" hreflang="'+('zh-Hans' if target=='zh' else target)+'" href="'+preferred(target,rel)+'">\n' for target in available)
  default=preferred('en',rel) if 'en' in available else canon
  s=s.replace('</head>',alternates+'<link rel="alternate" hreflang="x-default" href="'+default+'">\n</head>',1)
  def nav(m):
   def anchor(a):
    tag=a[0];target=re.search(r'hreflang="([^"]+)"',tag)
    if target and not com:
     target='zh' if target[1].startswith('zh') else target[1]
     destination=preferred(target,rel if (target,rel) in pages else 'index.html')
     tag=re.sub(r'href="[^"]*"','href="'+destination+'"',tag,count=1)
    return tag
   return re.sub(r'<a\b[^>]*>',anchor,m[0])
  s=re.sub(r'<nav class="language-nav".*?</nav>',nav,s,flags=re.S)
  # Page identities follow canonical; shared Person/WebSite and local media stay intact.
  def ld(m):
   data=json.loads(m[1])
   def walk(v):
    if isinstance(v,dict):return {k:walk(x) for k,x in v.items()}
    if isinstance(v,list):return [walk(x) for x in v]
    if isinstance(v,str) and (v==old or v.startswith(old+'#')):return canon+v[len(old):]
    return v
   return '<script type="application/ld+json">'+json.dumps(walk(data),ensure_ascii=False,separators=(',',':'))+'</script>'
  s=re.sub(r'<script type="application/ld\+json">(.*?)</script>',ld,s,flags=re.S)
  p.write_text(s)
 refresh_sitemaps(root)
 print('Applied domain policy:',root)

def refresh_sitemaps(root):
 # Each sitemap lists only canonical pages hosted on this domain.
 own='https://'+(root/'CNAME').read_text().strip()
 for name in ('sitemap.xml','video-sitemap.xml'):
  p=root/name;tree=ET.parse(p);doc=tree.getroot()
  seen=set()
  for row in list(doc):
   loc=row.find('{'+NS+'}loc')
   if loc is None:continue
   u=urlsplit(loc.text);path=u.path.lstrip('/') or 'index.html'
   if path.endswith('/'):path+='index.html'
   file=root/path
   if not file.is_file():
    doc.remove(row)
    continue
   s=file.read_text();m=re.search(r'<link\b[^>]*rel="canonical"[^>]*href="([^"]+)',s)
   if not m or '<meta http-equiv="refresh"' in s or m[1]!=loc.text or not loc.text.startswith(own+'/') or loc.text in seen:
    doc.remove(row)
   else:
    seen.add(loc.text)
  if name=='sitemap.xml' and own=='https://toshapetrov.com':
   for path in ('privacy.html','zh/privacy.html'):
    address=own+'/'+path
    page=root/path
    if address not in seen and page.is_file() and f'rel="canonical" href="{address}"' in page.read_text():
     ET.SubElement(ET.SubElement(doc,'{'+NS+'}url'),'{'+NS+'}loc').text=address
  ET.register_namespace('',NS);ET.register_namespace('video','http://www.google.com/schemas/sitemap-video/1.1')
  tree.write(p,encoding='utf-8',xml_declaration=True)

if __name__=='__main__':
 import sys
 root=Path(sys.argv[1]) if len(sys.argv)>1 else Path(__file__).resolve().parent.parent
 apply(root)
 from responsive_media import build as build_responsive_media
 build_responsive_media(root)
