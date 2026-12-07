# Blog migrations 2-4 (plan 6.1/6.2): source = /workspace/cullinos-blog/*.md (Medium/Blogger masters, 14 Oct)
import re
B=("Blog","/blog")
SRC="/workspace/cullinos-blog/"
CS="Zomato/Swiggy integration (coming soon)"
def load(fn,subs,hub):
    t=open(SRC+fn).read()
    h1=re.search(r"^# (.+)$",t,re.M); body=t[h1.end():]
    a=body.find("## Soft next step"); b=body.find("## FAQ")
    body=body[:a]+body[b:]
    body=re.sub(r"\]\(https://cullinos\.com(/[^)]*)\)",r"](\1)",body)
    for x,y in subs:
        assert x in body,(fn,x[:50]); body=body.replace(x,y)
    paras=body.strip().split("\n\n"); paras.insert(2,hub)
    return h1.group(1),"\n\n".join(paras)+"\n"
h,kds=load("kitchen-display-system-vs-paper-kot.md",[
 ("Dine-in, takeaway, QR orders, and Zomato/Swiggy orders can land in the same kitchen queue.","Dine-in, takeaway, QR and online orders can land in the same kitchen queue. Zomato/Swiggy integration is coming soon."),
 ("- **QR ordering** and **Zomato/Swiggy integration**, so those orders land in the same kitchen queue","- **QR ordering** and online ordering in the same kitchen queue, with "+CS)],
 "If you're weighing the switch, see how the Cullinos [kitchen display system for restaurants](/features/kitchen-display-system) works, or start with [what a KOT is](/blog/what-is-kot-restaurant).")
h2,qr=load("qr-menu-ordering-india.md",[
 ("- **Zomato/Swiggy integration**, so online orders join the same kitchen queue","- **Online ordering** in the same kitchen queue, with "+CS)],
 "Cullinos [QR code ordering for restaurants](/features/qr-ordering) lets guests order in the phone browser with no install, or through the Cullinos app. Comparing vendors? See our [DotPe alternative](/compare/dotpe-alternative) page, or the guide for [cafes](/solutions/cafes).")
h3,inv=load("restaurant-inventory-wastage-india.md",[
 ("Dine-in, takeaway, QR orders and Zomato/Swiggy orders should all count.","Dine-in, takeaway, QR and online orders should all count."),
 ("- **QR ordering** and **Zomato/Swiggy integration**, so every channel lands in the same flow","- **QR ordering** and online ordering in the same flow, with "+CS),
 ("QR ordering, Zomato/Swiggy integration and reports, in one system.","QR ordering, online ordering and reports, in one system. "+CS+".")],
 "Cullinos [restaurant inventory management software](/features/inventory-management) deducts stock automatically as orders are billed, with low-stock alerts and wastage logs. See also [recipe-wise food cost](/features/recipe-management).")
M="migration (Medium+Blogger 14 Oct)"
PAGES=[
dict(type="blog",pri="P0",new=M,url="/blog/kitchen-display-vs-paper-kot",crumbs=[B,("KDS vs Paper KOT","/blog/kitchen-display-vs-paper-kot")],
 title="Kitchen Display System vs Paper KOT | Cullinos",meta="Kitchen display system or paper KOT? A practical guide for Indian restaurants on KDS, station routing, costs, and a checklist before you switch.",
 h1=h,pk="KDS vs KOT",sk=["kitchen display system vs paper KOT","restaurant KDS India","KOT printer vs KDS"],
 open=["Source: /workspace/cullinos-blog/kitchen-display-system-vs-paper-kot.md. Zomato/Swiggy lines corrected to coming soon; the live Medium/Blogger copies still say it's live and need the same fix. Plan 6.2: refresh intro wording so it isn't identical to Medium; set Medium canonical to this URL."],body=kds),
dict(type="blog",pri="P0",new=M,url="/blog/qr-menu-ordering-guide",crumbs=[B,("QR Menu Ordering Guide","/blog/qr-menu-ordering-guide")],
 title="QR Menu Ordering for Restaurants in India | Cullinos",meta="QR menu ordering explained for Indian restaurants: how QR code ordering works, where it helps, common mistakes, and a checklist before you launch.",
 h1=h2,pk="QR code menu ordering",sk=["QR menu ordering India","scan and order restaurant","contactless ordering"],
 open=["Source: /workspace/cullinos-blog/qr-menu-ordering-india.md (source pack suggested slug qr-menu-ordering-india; plan slug used). Zomato/Swiggy line corrected; fix live Medium/Blogger copies too. Refresh intro; set Medium canonical."],body=qr),
dict(type="blog",pri="P0",new=M,url="/blog/restaurant-inventory-wastage-control",crumbs=[B,("Inventory & Wastage Control","/blog/restaurant-inventory-wastage-control")],
 title="Restaurant Inventory & Wastage Control in India | Cullinos",meta="A practical guide for Indian restaurant owners on tracking stock, finding where food is wasted, and choosing restaurant inventory software.",
 h1=h3,pk="restaurant inventory management",sk=["restaurant wastage control","reduce food wastage restaurant","restaurant stock control India"],
 open=["Source: /workspace/cullinos-blog/restaurant-inventory-wastage-india.md (source slug restaurant-inventory-wastage-india; plan slug used). Zomato/Swiggy lines corrected; fix live Medium/Blogger copies too. Refresh intro; set Medium canonical. Plan's /resources/templates/restaurant-inventory-sheet link omitted (page not live)."],body=inv),
]
