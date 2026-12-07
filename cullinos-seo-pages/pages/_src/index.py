import json,re
OUT="/workspace/rkyves/seo/pages"
rows=json.load(open(OUT+"/_src/rows.json"))
L=["# cullinos.com page drafts — first batch","","Updated 15 Oct 2026 IST (rev 3, 19 Oct: Petpooja alternative targeting, /compare hub draft, 3 blog migrations, HANDOFF.md. Rev 2 on 15 Oct applied the owner's answers: Zomato/Swiggy coming soon, auto stock deduction live, GST content approved). Every page: **draft, not published**. Rebuild: edit `_src/c_*.py`, run `python3 _src/gen.py && python3 _src/index.py && python3 _src/handoff.py`.","",
"| # | URL | File | Words | Priority | Live today? | Status | Open questions |","|---|---|---|---|---|---|---|---|"]
tags=[]
for i,r in enumerate(rows,1):
    t=open(OUT+"/"+r["file"]).read(); body=t.split("\n# ",1)[1]
    for m in re.findall(r"\{\{confirm[^}]*\}\}",body): tags.append(f"- `{r['url']}`: {m}")
    oq="<br>".join(q.replace("|","/") for q in r["open"]) or "—"
    L.append(f"| {i} | `{r['url']}` | [{r['file']}]({r['file']}) | {len(body.split())} | {r['pri']} | {r['new']} | draft | {oq} |")
L+=["",f"**Total: {len(rows)} drafts** (11 features; /solutions hub + 10 solutions; /compare hub + 4 compare; 6 new blog posts + 3 blog migrations). Ship plan: HANDOFF.md.","","## Remaining {{confirm}} tags in copy"]+tags+["",
"## Open specifics (in open questions, no inline tag)","- Guest self-booking vs staff-entered reservations (/features/table-reservations)","- SMS cost model and DLT registration ownership (/features/crm)","- Shifts/attendance (/features/staff-management)","- Liquor + food on one bill or two (/solutions/bars)","- Food-court central billing model (/solutions/food-courts)","- Hotel room-bill / PMS posting (/solutions/hospitality)","- Multi-outlet specifics: central menu push, price overrides, stock transfers (/solutions/chains)","",
"## Linked pages","Every internal link in the drafts points to a live URL or to another draft in this folder (checked 19 Oct). The 3 blog migrations now have drafts.","","## Other placeholders","- `{{LAST_REVIEWED_DATE}}` on the 4 compare pages (GST posts now set to 15 Oct 2026).","- `{{PUBLISH_DATE}}`, `{{OG_IMAGE_URL}}` in BlogPosting JSON-LD.","- `{{link /resources/... when live}}` placeholders for the calculators.","",
"## Notes","- Zomato/Swiggy is written as 'Zomato/Swiggy integration (coming soon)' with no date; no FAQ answers yes; not in any available-now list. Generic buyer-checklist questions about delivery apps (asked of any vendor) are kept.","- GST rate post: CA disclaimers and editor notes removed; sources now a normal 'Sources' section. Practical 'check with your CA' advice on hotel status/service charge/scheme choice kept as owner guidance.","- Languages written as 'multi-language' only. Food-cost post: reconcile with seo/articles/a-reduce-food-cost-recipe-wise-costing.md.","- Never claimed: split bills, iOS, Play Store, AI, other integrations, customers, stats, testimonials, certifications, competitor prices/features, Devourin, Pune."]
open(OUT+"/INDEX.md","w").write("\n".join(L)+"\n")
print("\n".join(tags))
