# cullinos.com page drafts — first batch

Updated 15 Oct 2026 IST (rev 3, 19 Oct: Petpooja alternative targeting, /compare hub draft, 3 blog migrations, HANDOFF.md. Rev 2 on 15 Oct applied the owner's answers: Zomato/Swiggy coming soon, auto stock deduction live, GST content approved). Every page: **draft, not published**. Rebuild: edit `_src/c_*.py`, run `python3 _src/gen.py && python3 _src/index.py && python3 _src/handoff.py`.

| # | URL | File | Words | Priority | Live today? | Status | Open questions |
|---|---|---|---|---|---|---|---|
| 1 | `/features/restaurant-pos` | [features/restaurant-pos.md](features/restaurant-pos.md) | 922 | P0 | live, rewrite | draft | — |
| 2 | `/features/gst-billing` | [features/gst-billing.md](features/gst-billing.md) | 796 | P0 | new | draft | Confirm whether e-invoicing/IRN is supported (tag kept). |
| 3 | `/features/kitchen-display-system` | [features/kitchen-display-system.md](features/kitchen-display-system.md) | 833 | P0 | live, rewrite | draft | — |
| 4 | `/features/qr-ordering` | [features/qr-ordering.md](features/qr-ordering.md) | 798 | P0 | live, rewrite | draft | — |
| 5 | `/features/inventory-management` | [features/inventory-management.md](features/inventory-management.md) | 823 | P0 | live, rewrite | draft | — |
| 6 | `/features/recipe-management` | [features/recipe-management.md](features/recipe-management.md) | 729 | P1 | live, rewrite | draft | — |
| 7 | `/features/online-ordering` | [features/online-ordering.md](features/online-ordering.md) | 701 | P1 | new | draft | Confirm the online-ordering channels to name: own online storefront/website ordering? digital kiosk? Cullinos Guest App marketplace listing? (plan 2.1 mentions all three; this draft names the storefront and Cullinos app generically). |
| 8 | `/features/table-reservations` | [features/table-reservations.md](features/table-reservations.md) | 680 | P1 | new | draft | Confirm reservation details: do guests book online themselves, or does staff enter bookings? Any SMS confirmation/reminder? Draft keeps to staff-entered bookings + table status. |
| 9 | `/features/staff-management` | [features/staff-management.md](features/staff-management.md) | 696 | P1 | new | draft | Owner confirmed staff 'does what its name says'. Confirm whether shifts/attendance and payroll are included; draft mentions shift/day-close by cashier and roles/permissions, avoids payroll. |
| 10 | `/features/crm` | [features/crm.md](features/crm.md) | 730 | P1 | new | draft | Confirm SMS cost model (included credits vs pay-per-SMS) and whether Cullinos handles DLT sender-ID/template registration for the restaurant or the restaurant does it. |
| 11 | `/features/coupons` | [features/coupons.md](features/coupons.md) | 705 | P2 | new | draft | Confirm coupon options: % / flat, minimum bill, validity dates, usage limits, item/category scope, use on QR/online orders. Draft uses these as typical options. |
| 12 | `/solutions` | [solutions.md](solutions.md) | 525 | P0 | new | draft | — |
| 13 | `/solutions/restaurants` | [solutions/restaurants.md](solutions/restaurants.md) | 750 | P1 | live, retarget to fine dine + expand | draft | — |
| 14 | `/solutions/cafes` | [solutions/cafes.md](solutions/cafes.md) | 715 | P0 | live, expand | draft | — |
| 15 | `/solutions/qsr` | [solutions/qsr.md](solutions/qsr.md) | 821 | P0 | new | draft | — |
| 16 | `/solutions/cloud-kitchens` | [solutions/cloud-kitchens.md](solutions/cloud-kitchens.md) | 769 | P1 | new | draft | Confirm whether multiple virtual brands can run under one outlet/account (draft says yes via multi-outlet/menus). Owner said multi-outlet works; brand-level separation not explicitly confirmed. |
| 17 | `/solutions/bakeries` | [solutions/bakeries.md](solutions/bakeries.md) | 759 | P1 | live, expand | draft | Confirm weight-based billing (per kg sweets) and barcode/scale support before mentioning; draft avoids claiming them. |
| 18 | `/solutions/bars` | [solutions/bars.md](solutions/bars.md) | 693 | P2 | new | draft | Confirm whether liquor (VAT) and food (GST) print on one combined bill or as two separate invoices; draft says 'from one POS' only.<br>Confirm peg/ml-based liquor stock tracking before publishing the bottle/peg example. |
| 19 | `/solutions/food-courts` | [solutions/food-courts.md](solutions/food-courts.md) | 663 | P2 | new | draft | Confirm the two food-court models: (a) central billing counter splitting orders to stall kitchens, (b) each stall bills itself. Draft describes multi-counter billing generally and mentions central billing as 'ask the team'. |
| 20 | `/solutions/hospitality` | [solutions/hospitality.md](solutions/hospitality.md) | 713 | P2 | live, retarget to hotels | draft | Confirm whether Cullinos posts F&B bills to a guest's room folio / integrates with any PMS. Draft does NOT claim PMS integration; mentions APIs/customisation. |
| 21 | `/solutions/chains` | [solutions/chains.md](solutions/chains.md) | 670 | P1 | live, expand | draft | Confirm multi-outlet specifics: central menu push to outlets? outlet-level price overrides? central kitchen/stock transfers between outlets? Draft claims one dashboard, shared menus, outlet-wise stock/staff/reports. |
| 22 | `/solutions/food-trucks` | [solutions/food-trucks.md](solutions/food-trucks.md) | 656 | P2 | live, refresh | draft | — |
| 23 | `/compare` | [compare.md](compare.md) | 485 | P1 | live, rewrite | draft | Fill {{LAST_REVIEWED_DATE}}. |
| 24 | `/compare/best-restaurant-pos-software-india` | [compare/best-restaurant-pos-software-india.md](compare/best-restaurant-pos-software-india.md) | 1261 | P0 | live, rewrite | draft | Fill {{LAST_REVIEWED_DATE}}. Legal/trademark note wording OK with owner? |
| 25 | `/compare/petpooja-alternative` | [compare/petpooja-alternative.md](compare/petpooja-alternative.md) | 1260 | P0 | live, rewrite | draft | Fill {{LAST_REVIEWED_DATE}}. Legal/trademark note wording OK with owner? |
| 26 | `/compare/dotpe-alternative` | [compare/dotpe-alternative.md](compare/dotpe-alternative.md) | 1092 | P1 | live, rewrite | draft | Fill {{LAST_REVIEWED_DATE}}. Legal/trademark note wording OK with owner? |
| 27 | `/compare/cullinos-vs-posist` | [compare/cullinos-vs-posist.md](compare/cullinos-vs-posist.md) | 1008 | P1 | live, rewrite | draft | Fill {{LAST_REVIEWED_DATE}}. Legal/trademark note wording OK with owner? |
| 28 | `/blog/restaurant-pos-vs-billing-software` | [blog/restaurant-pos-vs-billing-software.md](blog/restaurant-pos-vs-billing-software.md) | 1301 | P0 | new (migrate LinkedIn article b) | draft | Source is LinkedIn article b; this is a refreshed cullinos.com master. After publishing, add 'Originally published on cullinos.com' to the LinkedIn article (plan 6.2). Category: GST & billing. |
| 29 | `/blog/food-cost-percentage` | [blog/food-cost-percentage.md](blog/food-cost-percentage.md) | 1269 | P1 | new (article a) | draft | Fresh draft; approved article a exists at seo/articles/a-reduce-food-cost-recipe-wise-costing.md, so merge or pick one before publishing (avoid two near-duplicate versions). Link to /resources/food-cost-calculator once that page is live (placeholder left).<br>Category: Inventory & food cost. |
| 30 | `/blog/gst-rate-restaurants-india` | [blog/gst-rate-restaurants-india.md](blog/gst-rate-restaurants-india.md) | 1329 | P1 | new — GST approved by owner | draft | Link /resources/gst-calculator and /resources/guides/restaurant-gst-guide once live (placeholders). |
| 31 | `/blog/how-to-make-restaurant-gst-bill` | [blog/how-to-make-restaurant-gst-bill.md](blog/how-to-make-restaurant-gst-bill.md) | 1257 | P1 | new — GST approved by owner | draft | Link /resources/gst-calculator once live. |
| 32 | `/blog/what-is-kot-restaurant` | [blog/what-is-kot-restaurant.md](blog/what-is-kot-restaurant.md) | 1249 | P1 | new | draft | Category: Kitchen ops. |
| 33 | `/blog/qsr-billing-rush-hour` | [blog/qsr-billing-rush-hour.md](blog/qsr-billing-rush-hour.md) | 1232 | P1 | new | draft | Category: Kitchen ops. No stats used; all timings are illustrative. |
| 34 | `/blog/kitchen-display-vs-paper-kot` | [blog/kitchen-display-vs-paper-kot.md](blog/kitchen-display-vs-paper-kot.md) | 1565 | P0 | migration (Medium+Blogger 14 Oct) | draft | Source: /workspace/cullinos-blog/kitchen-display-system-vs-paper-kot.md. Zomato/Swiggy lines corrected to coming soon; the live Medium/Blogger copies still say it's live and need the same fix. Plan 6.2: refresh intro wording so it isn't identical to Medium; set Medium canonical to this URL. |
| 35 | `/blog/qr-menu-ordering-guide` | [blog/qr-menu-ordering-guide.md](blog/qr-menu-ordering-guide.md) | 1496 | P0 | migration (Medium+Blogger 14 Oct) | draft | Source: /workspace/cullinos-blog/qr-menu-ordering-india.md (source pack suggested slug qr-menu-ordering-india; plan slug used). Zomato/Swiggy line corrected; fix live Medium/Blogger copies too. Refresh intro; set Medium canonical. |
| 36 | `/blog/restaurant-inventory-wastage-control` | [blog/restaurant-inventory-wastage-control.md](blog/restaurant-inventory-wastage-control.md) | 1645 | P0 | migration (Medium+Blogger 14 Oct) | draft | Source: /workspace/cullinos-blog/restaurant-inventory-wastage-india.md (source slug restaurant-inventory-wastage-india; plan slug used). Zomato/Swiggy lines corrected; fix live Medium/Blogger copies too. Refresh intro; set Medium canonical. Plan's /resources/templates/restaurant-inventory-sheet link omitted (page not live). |

**Total: 36 drafts** (11 features; /solutions hub + 10 solutions; /compare hub + 4 compare; 6 new blog posts + 3 blog migrations). Ship plan: HANDOFF.md.

## Remaining {{confirm}} tags in copy
- `/features/gst-billing`: {{confirm e-invoicing/IRN support}}
- `/features/online-ordering`: {{confirm storefront wording}}
- `/solutions/cloud-kitchens`: {{confirm brand setup}}
- `/solutions/bars`: {{confirm peg/ml tracking}}

## Open specifics (in open questions, no inline tag)
- Guest self-booking vs staff-entered reservations (/features/table-reservations)
- SMS cost model and DLT registration ownership (/features/crm)
- Shifts/attendance (/features/staff-management)
- Liquor + food on one bill or two (/solutions/bars)
- Food-court central billing model (/solutions/food-courts)
- Hotel room-bill / PMS posting (/solutions/hospitality)
- Multi-outlet specifics: central menu push, price overrides, stock transfers (/solutions/chains)

## Linked pages
Every internal link in the drafts points to a live URL or to another draft in this folder (checked 19 Oct). The 3 blog migrations now have drafts.

## Other placeholders
- `{{LAST_REVIEWED_DATE}}` on the 4 compare pages (GST posts now set to 15 Oct 2026).
- `{{PUBLISH_DATE}}`, `{{OG_IMAGE_URL}}` in BlogPosting JSON-LD.
- `{{link /resources/... when live}}` placeholders for the calculators.

## Notes
- Zomato/Swiggy is written as 'Zomato/Swiggy integration (coming soon)' with no date; no FAQ answers yes; not in any available-now list. Generic buyer-checklist questions about delivery apps (asked of any vendor) are kept.
- GST rate post: CA disclaimers and editor notes removed; sources now a normal 'Sources' section. Practical 'check with your CA' advice on hotel status/service charge/scheme choice kept as owner guidance.
- Languages written as 'multi-language' only. Food-cost post: reconcile with seo/articles/a-reduce-food-cost-recipe-wise-costing.md.
- Never claimed: split bills, iOS, Play Store, AI, other integrations, customers, stats, testimonials, certifications, competitor prices/features, Devourin, Pune.
