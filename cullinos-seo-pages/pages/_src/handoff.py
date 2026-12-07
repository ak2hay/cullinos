import json,re,datetime
OUT="/workspace/rkyves/seo/pages"
rows=json.load(open(OUT+"/_src/rows.json"))
live=set(l.strip() for l in open(OUT+"/_src/live-sitemap-2026-10-19.txt") if l.strip())
new={r["url"] for r in rows}
info={}
for r in rows:
    t=open(OUT+"/"+r["file"]).read()
    g=lambda k: re.search(rf'^{k}: "(.*?)"',t,re.M).group(1)
    links=re.findall(r"internal_links:\n((?:  - .*\n)*)",t)[0]
    links=[l.strip()[2:] for l in links.splitlines() if l.strip()]
    body=t.split("\n# ",1)[1]
    info[r["url"]]=dict(r,title=g("title_tag"),meta=g("meta_description"),h1=g("h1"),
      schema=re.search(r"^schema_types: \[(.*?)\]",t,re.M).group(1),links=links,
      conf=re.findall(r"\{\{confirm[^}]*\}\}",body),ph=sorted(set(re.findall(r"\{\{(?!confirm)[^}]*\}\}",body))))
def closure(seed):
    s=set(seed); ch=True
    while ch:
        ch=False
        for u in list(s):
            for l in info[u]["links"]:
                if l in new and l not in s: s.add(l); ch=True
    return s
P={p:[u for u in info if info[u]["pri"]==p] for p in ("P0","P1","P2")}
c0=closure(P["P0"])
L=["# Cullinos.com content handoff for the owner","",f"Prepared by SEO, {datetime.date.today():%d %b %Y} IST. **Nothing here is published.** The owner ships the site code.","",
f"**{len(rows)} page drafts:** P0 {len(P['P0'])} · P1 {len(P['P1'])} · P2 {len(P['P2'])}. That's the 32 first-batch drafts, plus the /compare hub rewrite (added 19 Oct for the Petpooja links) and migration-ready copies of the 3 blog posts already on Medium/Blogger.","",
"Each file in `pages/` has front matter (url, title, meta, H1, keywords, schema, links), a JSON-LD `@graph` to paste into `<head>`, a breadcrumb line, then the body in Markdown. Strip the front matter and the JSON-LD fence when you render the page.","",
"## 1. Ship order",
"",
"**Recommended: ship all pages in one release.** The drafts link to each other heavily, and plan §4.5 says a page must not link to a URL that doesn't return 200.","",
*( [f"**Staging won't help.** Through their links, the P0 pages reach all {len(rows)} drafts, so shipping only the P0s would break links. Ship all {len(rows)} together in one release. Within that release, do the 4 live URLs that change the most first: /compare/petpooja-alternative (our first non-brand query), /features/restaurant-pos, /solutions/cafes and /compare/best-restaurant-pos-software-india.",""] if len(c0)==len(rows) else [f"**If you need to stage it:** shipping only the P0 pages still pulls in {len(c0)} of {len(rows)} pages. Release 1:","","".join(f"- `{u}`\n" for u in sorted(c0)),"Release 2:","","".join(f"- `{u}`\n" for u in sorted(new-c0))] ),
"**Blog migrations must go live with or before Release 1.** Plan §6.1 posts 2–4 are already live on Medium and Blogger. Corrected cullinos.com copies are included here (the source packs still said Zomato/Swiggy is live):","",
"| cullinos.com URL | Draft | Source master | Off-site copies |","|---|---|---|---|",
"| /blog/kitchen-display-vs-paper-kot | blog/kitchen-display-vs-paper-kot.md | /workspace/cullinos-blog/kitchen-display-system-vs-paper-kot.md | Medium + Blogger (14 Oct) |",
"| /blog/qr-menu-ordering-guide | blog/qr-menu-ordering-guide.md | /workspace/cullinos-blog/qr-menu-ordering-india.md | Medium + Blogger (14 Oct) |",
"| /blog/restaurant-inventory-wastage-control | blog/restaurant-inventory-wastage-control.md | /workspace/cullinos-blog/restaurant-inventory-wastage-india.md | Medium + Blogger (14 Oct) |","",
"Slugs follow plan §6.1. The source packs suggested different slugs (`kitchen-display-system-vs-paper-kot`, `qr-menu-ordering-india`, `restaurant-inventory-wastage-india`). Those were never live on cullinos.com, so no redirect is needed; optionally 301 them to the plan slugs as a guard.","",
"**After each release:**","",
"1. Set the Medium canonical to the cullinos.com URL (plan §6.2).",
"2. Replace the Blogger posts with a summary and a link (plan §6.2).",
"3. Correct the Zomato/Swiggy line in the live Medium and Blogger copies to \"coming soon\".",
"4. Request indexing in Search Console.","",
"## 2. sitemap.xml additions","",
"Add these URLs, each with a real `lastmod` (the content's last edit, not the build time):","",
"".join(f"- https://cullinos.com{u}\n" for u in sorted(new-live)),
f"These {len(new&live)} URLs are already in the sitemap. They get new content, so update their `lastmod` when they ship:","",
"".join(f"- https://cullinos.com{u}\n" for u in sorted(new&live)),
"Keep out of the sitemap: `/demo` (308 → /contact), `/features/billing`, `/unsubscribe`, `/compare/devourin`, and blog category pages until each has 3 posts. Plan §5.3 also recommends a sitemap index with child sitemaps for pages, blog and resources.","",
"## 3. Redirects (plan §1.3 / §1.4)","",
"- `/features/billing` → **301** → `/features/gst-billing` (the slug was planned but never live).",
"- `/demo` → keep the existing **308** → `/contact`. Link \"Book a demo\" to `/contact?intent=demo`, with the canonical set to `/contact`.",
"- `/compare/devourin`: no page. It stays a 404, out of the sitemap, with no links to it.",
"- No URL renames. `/solutions/restaurants` (now fine dine), `/solutions/hospitality` (now hotels) and `/compare/cullinos-vs-posist` (now the Posist alternative page) keep their URLs; only the content changes.",
"- Keep http → https (301) and the no-trailing-slash rule (a trailing-slash URL 308s to the clean one). www → apex.","",
"## 4. Dev checklist","",
"- [ ] One `<h1>` per page, matching `h1` in the front matter. Menu labels must not be heading tags.",
"- [ ] `<title>` and meta description exactly as given; all are ≤60 and ≤155 characters.",
"- [ ] Absolute, self-referencing canonical on every page. Strip `utm_*`, `?intent=`, `?ref=` and `?plan=` from the canonical.",
"- [ ] Paste each page's JSON-LD `@graph`. The root layout must also emit `Organization` (#org: Navi Mumbai, MH, IN; +91 76660 71619; cullinos@rkyves.com), `WebSite` (#website, en-IN) and `SoftwareApplication` (#app), because the page graphs reference them by `@id`. Don't add ratings or reviews, and put no review markup on compare pages.",
"- [ ] FAQPage JSON-LD only for the Q&As visible on the page (the generator builds it from the visible FAQ).",
"- [ ] Fill `{{PUBLISH_DATE}}` and `{{OG_IMAGE_URL}}` in the BlogPosting JSON-LD, and `{{LAST_REVIEWED_DATE}}` on the compare pages and /compare.",
"- [ ] Visible breadcrumbs (the line under the JSON-LD) matching the BreadcrumbList. `/solutions` must return 200 because it's a breadcrumb parent.",
"- [ ] `<html lang=\"en-IN\">`.",
"- [ ] All internal links are plain `<a href>` in server-rendered HTML. Add the header and footer links from plan §3 only once their pages return 200.",
"- [ ] Text placeholders like `{{link /resources/... when live}}`: render them as plain text with no link, or remove the sentence. /resources isn't built yet.",
"- [ ] noindex rules: `/unsubscribe`, `/contact/thanks` and trial-success pages get `noindex, follow`. The 404 page needs a real 404 status, `noindex` and no canonical. Blog category pages stay `noindex, follow` until they have 3 posts. Staging, preview and admin.cullinos.com get `X-Robots-Tag: noindex`.",
"- [ ] Trial CTA → https://admin.cullinos.com/register. Don't link `/demo` or kiosk.cullinos.com (currently returning 500).",
"- [ ] Before release, crawl the site: every sitemap URL needs ≥3 contextual inbound links and must be ≤3 clicks deep (plan §4.5).",
"- [ ] Live URLs being retargeted (`/solutions/restaurants`, `/solutions/hospitality`, `/compare/cullinos-vs-posist`): replace the title, H1 and body in place.","",
"## 5. Open items (owner)","",
"Remaining `{{confirm}}` tags in the copy. Resolve each one, or delete the sentence before shipping:","",
"".join(f"- `{u}`: {', '.join(info[u]['conf'])}\n" for u in info if info[u]['conf']),
"Other open questions, which have no inline tag:","",
"- Guest self-booking or staff-entered reservations? (/features/table-reservations)",
"- SMS cost model, and who does the DLT sender-ID and template registration? (/features/crm)",
"- Shifts and attendance? (/features/staff-management)",
"- Liquor and food on one bill or two? (/solutions/bars)",
"- Food-court central billing model? (/solutions/food-courts)",
"- Hotel room-bill or PMS posting? (/solutions/hospitality)",
"- Multi-outlet specifics: central menu push, price overrides, stock transfers? (/solutions/chains)",
"- The food-cost post overlaps approved article a (seo/articles/a-reduce-food-cost-recipe-wise-costing.md). Choose one or merge them.",
"- Migration intros (plan §6.2) should be lightly reworded so they aren't word-for-word copies of Medium.",
"- Screenshots for the feature pages are not supplied.","",
"## 6. Pages by priority",""]
for p in ("P0","P1","P2"):
    L+=[f"### {p} ({len(P[p])} pages)",""]
    for u in sorted(P[p]):
        i=info[u]
        need=[l for l in i["links"] if l not in live]
        L+=[f"#### `{u}`",f"- **File:** `{i['file']}` · {i['words']} words · {'live URL, replace content' if u in live else 'NEW URL'}",
            f"- **Title:** {i['title']}",f"- **Meta:** {i['meta']}",f"- **H1:** {i['h1']}",f"- **Schema:** {i['schema']} (+ root #org/#website/#app)",
            f"- **Internal links not live yet (must ship with or before this page):** {', '.join('`'+x+'`' for x in need) or 'none'}",
            f"- **Other links (already live):** {', '.join('`'+x+'`' for x in i['links'] if x in live) or 'none'}",
            f"- **{{{{confirm}}}} remaining:** {', '.join(i['conf']) or 'none'}" + (f" · other placeholders: {', '.join(i['ph'])}" if i['ph'] else ""),""]
open(OUT+"/HANDOFF.md","w").write("\n".join(L)+"\n")
print({p:len(v) for p,v in P.items()}, "closure",len(c0), "new urls",len(new-live))
