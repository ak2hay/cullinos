import json,re,os,glob,importlib.util
BASE="https://cullinos.com"; OUT="/workspace/rkyves/seo/pages"
TRIAL="https://admin.cullinos.com/register"
CTA_PAGE=f"""
## Start your 30-day free trial

Set up your menu, tables and tax once, and run your first service on Cullinos. Plans start at ₹1,499/month (excl. GST), and every plan comes with a 30-day free trial.

**[Start your 30-day free trial]({TRIAL})** · [See plans and pricing](/pricing) · [Talk to the team](/contact)
"""
CTA_BLOG=f"""
---

**Run your restaurant from one place.** Cullinos puts POS billing, GST invoices, KOT/kitchen display, QR ordering, stock and reports in one login. Plans from ₹1,499/month (excl. GST), 30-day free trial.
**[Start your free trial]({TRIAL})** · [Compare plans](/pricing)
"""
def faqs(body):
    m=re.search(r"## (?:FAQ|Frequently asked questions)[^\n]*\n(.*?)(?=\n## |\Z)",body,re.S)
    out=[]
    if not m: return out
    for q,a in re.findall(r"### (.+?)\n+(.+?)(?=\n### |\Z)",m.group(1),re.S):
        a=re.sub(r"\[([^\]]+)\]\([^)]+\)",r"\1",a.strip()); a=re.sub(r"\*\*","",a)
        out.append({"@type":"Question","name":q.strip(),"acceptedAnswer":{"@type":"Answer","text":" ".join(a.split())}})
    return out
def build(p):
    body=p["body"].strip()+"\n"+(CTA_BLOG if p["type"]=="blog" else CTA_PAGE)
    url=BASE+p["url"]; crumbs=[("Home",BASE)]+[(n,BASE+u) for n,u in p["crumbs"]]
    g=[]
    if p["type"]=="blog":
        g.append({"@type":"BlogPosting","@id":url+"#post","headline":p["h1"],"datePublished":"{{PUBLISH_DATE}}","dateModified":"{{PUBLISH_DATE}}","author":{"@id":BASE+"/#org"},"publisher":{"@id":BASE+"/#org"},"image":"{{OG_IMAGE_URL}}","inLanguage":"en-IN","mainEntityOfPage":url})
    else:
        g.append({"@type":"CollectionPage" if p["type"]=="hub" else "WebPage","@id":url+"#webpage","url":url,"name":p["title"],"description":p["meta"],"inLanguage":"en-IN","isPartOf":{"@id":BASE+"/#website"},"about":{"@id":BASE+"/#app"},"breadcrumb":{"@id":url+"#breadcrumb"}})
    g.append({"@type":"BreadcrumbList","@id":url+"#breadcrumb","itemListElement":[{"@type":"ListItem","position":i+1,"name":n,"item":u} for i,(n,u) in enumerate(crumbs)]})
    f=faqs(body)
    if f: g.append({"@type":"FAQPage","@id":url+"#faq","mainEntity":f})
    ld=json.dumps({"@context":"https://schema.org","@graph":g},ensure_ascii=False,indent=2)
    links=sorted(set(re.findall(r"\]\((/[^)\s#]*)",body)))
    types=[x["@type"] for x in g]
    words=len(re.sub(r"[#*|>\[\]()`_-]"," ",re.sub(r"\]\([^)]+\)","]",body)).split())
    warn=[]
    if len(p["title"])>60: warn.append(f"title {len(p['title'])}c")
    if len(p["meta"])>155: warn.append(f"meta {len(p['meta'])}c")
    fm=["---",f"url: {p['url']}",f"status: draft (not published)",f"title_tag: \"{p['title']}\"  # {len(p['title'])} chars",f"meta_description: \"{p['meta']}\"  # {len(p['meta'])} chars",f"h1: \"{p['h1']}\"",f"primary_keyword: \"{p['pk']}\"","secondary_keywords:"]+[f"  - {k}" for k in p["sk"]]+[f"schema_types: [{', '.join(types)}]  # Organization/WebSite/#app come from the root layout (plan 5.4)","internal_links:"]+[f"  - {l}" for l in links]+["external_links:"]+[f"  - {l}" for l in sorted(set(re.findall(r'\]\((https?://[^)\s]+)',body)))]+[f"word_count: {words}"]
    if p.get("open"): fm+=["open_questions:"]+[f"  - \"{q}\"" for q in p["open"]]
    fm+=["---",""]
    txt="\n".join(fm)+"<!-- JSON-LD (paste into the page head) -->\n```json\n"+ld+"\n```\n\n"+" › ".join(n for n,_ in crumbs)+"\n\n# "+p["h1"]+"\n\n"+body+(("\n"+p["notes"]) if p.get("notes") else "")
    path=OUT+p["url"]+".md"; os.makedirs(os.path.dirname(path),exist_ok=True); open(path,"w").write(txt)
    return dict(url=p["url"],file=path.replace(OUT+"/",""),words=words,warn=warn,open=p.get("open",[]),pri=p.get("pri",""),new=p.get("new",""))
rows=[]
for fn in sorted(glob.glob(os.path.dirname(__file__)+"/c_*.py")):
    s=importlib.util.spec_from_file_location("m",fn); m=importlib.util.module_from_spec(s); s.loader.exec_module(m)
    for p in m.PAGES: rows.append(build(p))
for r in rows: print(r["words"],r["url"],r["warn"])
json.dump(rows,open(OUT+"/_src/rows.json","w"),indent=1)
