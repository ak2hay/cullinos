# Cullinos.com content handoff for the owner

Prepared by SEO, 19 Oct 2026 IST. **Nothing here is published.** The owner ships the site code.

**36 page drafts:** P0 14 · P1 17 · P2 5. That's the 32 first-batch drafts, plus the /compare hub rewrite (added 19 Oct for the Petpooja links) and migration-ready copies of the 3 blog posts already on Medium/Blogger.

Each file in `pages/` has front matter (url, title, meta, H1, keywords, schema, links), a JSON-LD `@graph` to paste into `<head>`, a breadcrumb line, then the body in Markdown. Strip the front matter and the JSON-LD fence when you render the page.

## 1. Ship order

**Recommended: ship all pages in one release.** The drafts link to each other heavily, and plan §4.5 says a page must not link to a URL that doesn't return 200.

**Staging won't help.** Through their links, the P0 pages reach all 36 drafts, so shipping only the P0s would break links. Ship all 36 together in one release. Within that release, do the 4 live URLs that change the most first: /compare/petpooja-alternative (our first non-brand query), /features/restaurant-pos, /solutions/cafes and /compare/best-restaurant-pos-software-india.

**Blog migrations must go live with or before Release 1.** Plan §6.1 posts 2–4 are already live on Medium and Blogger. Corrected cullinos.com copies are included here (the source packs still said Zomato/Swiggy is live):

| cullinos.com URL | Draft | Source master | Off-site copies |
|---|---|---|---|
| /blog/kitchen-display-vs-paper-kot | blog/kitchen-display-vs-paper-kot.md | /workspace/cullinos-blog/kitchen-display-system-vs-paper-kot.md | Medium + Blogger (14 Oct) |
| /blog/qr-menu-ordering-guide | blog/qr-menu-ordering-guide.md | /workspace/cullinos-blog/qr-menu-ordering-india.md | Medium + Blogger (14 Oct) |
| /blog/restaurant-inventory-wastage-control | blog/restaurant-inventory-wastage-control.md | /workspace/cullinos-blog/restaurant-inventory-wastage-india.md | Medium + Blogger (14 Oct) |

Slugs follow plan §6.1. The source packs suggested different slugs (`kitchen-display-system-vs-paper-kot`, `qr-menu-ordering-india`, `restaurant-inventory-wastage-india`). Those were never live on cullinos.com, so no redirect is needed; optionally 301 them to the plan slugs as a guard.

**After each release:**

1. Set the Medium canonical to the cullinos.com URL (plan §6.2).
2. Replace the Blogger posts with a summary and a link (plan §6.2).
3. Correct the Zomato/Swiggy line in the live Medium and Blogger copies to "coming soon".
4. Request indexing in Search Console.

## 2. sitemap.xml additions

Add these URLs, each with a real `lastmod` (the content's last edit, not the build time):

- https://cullinos.com/blog/food-cost-percentage
- https://cullinos.com/blog/gst-rate-restaurants-india
- https://cullinos.com/blog/how-to-make-restaurant-gst-bill
- https://cullinos.com/blog/kitchen-display-vs-paper-kot
- https://cullinos.com/blog/qr-menu-ordering-guide
- https://cullinos.com/blog/qsr-billing-rush-hour
- https://cullinos.com/blog/restaurant-inventory-wastage-control
- https://cullinos.com/blog/restaurant-pos-vs-billing-software
- https://cullinos.com/blog/what-is-kot-restaurant
- https://cullinos.com/features/coupons
- https://cullinos.com/features/crm
- https://cullinos.com/features/gst-billing
- https://cullinos.com/features/online-ordering
- https://cullinos.com/features/staff-management
- https://cullinos.com/features/table-reservations
- https://cullinos.com/solutions
- https://cullinos.com/solutions/bars
- https://cullinos.com/solutions/cloud-kitchens
- https://cullinos.com/solutions/food-courts
- https://cullinos.com/solutions/qsr

These 16 URLs are already in the sitemap. They get new content, so update their `lastmod` when they ship:

- https://cullinos.com/compare
- https://cullinos.com/compare/best-restaurant-pos-software-india
- https://cullinos.com/compare/cullinos-vs-posist
- https://cullinos.com/compare/dotpe-alternative
- https://cullinos.com/compare/petpooja-alternative
- https://cullinos.com/features/inventory-management
- https://cullinos.com/features/kitchen-display-system
- https://cullinos.com/features/qr-ordering
- https://cullinos.com/features/recipe-management
- https://cullinos.com/features/restaurant-pos
- https://cullinos.com/solutions/bakeries
- https://cullinos.com/solutions/cafes
- https://cullinos.com/solutions/chains
- https://cullinos.com/solutions/food-trucks
- https://cullinos.com/solutions/hospitality
- https://cullinos.com/solutions/restaurants

Keep out of the sitemap: `/demo` (308 → /contact), `/features/billing`, `/unsubscribe`, `/compare/devourin`, and blog category pages until each has 3 posts. Plan §5.3 also recommends a sitemap index with child sitemaps for pages, blog and resources.

## 3. Redirects (plan §1.3 / §1.4)

- `/features/billing` → **301** → `/features/gst-billing` (the slug was planned but never live).
- `/demo` → keep the existing **308** → `/contact`. Link "Book a demo" to `/contact?intent=demo`, with the canonical set to `/contact`.
- `/compare/devourin`: no page. It stays a 404, out of the sitemap, with no links to it.
- No URL renames. `/solutions/restaurants` (now fine dine), `/solutions/hospitality` (now hotels) and `/compare/cullinos-vs-posist` (now the Posist alternative page) keep their URLs; only the content changes.
- Keep http → https (301) and the no-trailing-slash rule (a trailing-slash URL 308s to the clean one). www → apex.

## 4. Dev checklist

- [ ] One `<h1>` per page, matching `h1` in the front matter. Menu labels must not be heading tags.
- [ ] `<title>` and meta description exactly as given; all are ≤60 and ≤155 characters.
- [ ] Absolute, self-referencing canonical on every page. Strip `utm_*`, `?intent=`, `?ref=` and `?plan=` from the canonical.
- [ ] Paste each page's JSON-LD `@graph`. The root layout must also emit `Organization` (#org: Navi Mumbai, MH, IN; +91 76660 71619; cullinos@rkyves.com), `WebSite` (#website, en-IN) and `SoftwareApplication` (#app), because the page graphs reference them by `@id`. Don't add ratings or reviews, and put no review markup on compare pages.
- [ ] FAQPage JSON-LD only for the Q&As visible on the page (the generator builds it from the visible FAQ).
- [ ] Fill `{{PUBLISH_DATE}}` and `{{OG_IMAGE_URL}}` in the BlogPosting JSON-LD, and `{{LAST_REVIEWED_DATE}}` on the compare pages and /compare.
- [ ] Visible breadcrumbs (the line under the JSON-LD) matching the BreadcrumbList. `/solutions` must return 200 because it's a breadcrumb parent.
- [ ] `<html lang="en-IN">`.
- [ ] All internal links are plain `<a href>` in server-rendered HTML. Add the header and footer links from plan §3 only once their pages return 200.
- [ ] Text placeholders like `{{link /resources/... when live}}`: render them as plain text with no link, or remove the sentence. /resources isn't built yet.
- [ ] noindex rules: `/unsubscribe`, `/contact/thanks` and trial-success pages get `noindex, follow`. The 404 page needs a real 404 status, `noindex` and no canonical. Blog category pages stay `noindex, follow` until they have 3 posts. Staging, preview and admin.cullinos.com get `X-Robots-Tag: noindex`.
- [ ] Trial CTA → https://admin.cullinos.com/register. Don't link `/demo` or kiosk.cullinos.com (currently returning 500).
- [ ] Before release, crawl the site: every sitemap URL needs ≥3 contextual inbound links and must be ≤3 clicks deep (plan §4.5).
- [ ] Live URLs being retargeted (`/solutions/restaurants`, `/solutions/hospitality`, `/compare/cullinos-vs-posist`): replace the title, H1 and body in place.

## 5. Open items (owner)

Remaining `{{confirm}}` tags in the copy. Resolve each one, or delete the sentence before shipping:

- `/features/gst-billing`: {{confirm e-invoicing/IRN support}}
- `/features/online-ordering`: {{confirm storefront wording}}
- `/solutions/cloud-kitchens`: {{confirm brand setup}}
- `/solutions/bars`: {{confirm peg/ml tracking}}

Other open questions, which have no inline tag:

- Guest self-booking or staff-entered reservations? (/features/table-reservations)
- SMS cost model, and who does the DLT sender-ID and template registration? (/features/crm)
- Shifts and attendance? (/features/staff-management)
- Liquor and food on one bill or two? (/solutions/bars)
- Food-court central billing model? (/solutions/food-courts)
- Hotel room-bill or PMS posting? (/solutions/hospitality)
- Multi-outlet specifics: central menu push, price overrides, stock transfers? (/solutions/chains)
- The food-cost post overlaps approved article a (seo/articles/a-reduce-food-cost-recipe-wise-costing.md). Choose one or merge them.
- Migration intros (plan §6.2) should be lightly reworded so they aren't word-for-word copies of Medium.
- Screenshots for the feature pages are not supplied.

## 6. Pages by priority

### P0 (14 pages)

#### `/blog/kitchen-display-vs-paper-kot`
- **File:** `blog/kitchen-display-vs-paper-kot.md` · 1485 words · NEW URL
- **Title:** Kitchen Display System vs Paper KOT | Cullinos
- **Meta:** Kitchen display system or paper KOT? A practical guide for Indian restaurants on KDS, station routing, costs, and a checklist before you switch.
- **H1:** Kitchen display system vs paper KOT — what works for Indian restaurants
- **Schema:** BlogPosting, BreadcrumbList, FAQPage (+ root #org/#website/#app)
- **Internal links not live yet (must ship with or before this page):** `/blog/what-is-kot-restaurant`
- **Other links (already live):** `/features`, `/features/kitchen-display-system`, `/pricing`, `/solutions/restaurants`
- **{{confirm}} remaining:** none

#### `/blog/qr-menu-ordering-guide`
- **File:** `blog/qr-menu-ordering-guide.md` · 1427 words · NEW URL
- **Title:** QR Menu Ordering for Restaurants in India | Cullinos
- **Meta:** QR menu ordering explained for Indian restaurants: how QR code ordering works, where it helps, common mistakes, and a checklist before you launch.
- **H1:** QR menu ordering for Indian restaurants — a practical guide for owners
- **Schema:** BlogPosting, BreadcrumbList, FAQPage (+ root #org/#website/#app)
- **Internal links not live yet (must ship with or before this page):** none
- **Other links (already live):** `/compare/dotpe-alternative`, `/features`, `/features/qr-ordering`, `/pricing`, `/solutions/cafes`, `/solutions/restaurants`
- **{{confirm}} remaining:** none

#### `/blog/restaurant-inventory-wastage-control`
- **File:** `blog/restaurant-inventory-wastage-control.md` · 1623 words · NEW URL
- **Title:** Restaurant Inventory & Wastage Control in India | Cullinos
- **Meta:** A practical guide for Indian restaurant owners on tracking stock, finding where food is wasted, and choosing restaurant inventory software.
- **H1:** Restaurant inventory and wastage control in India — a practical guide for owners
- **Schema:** BlogPosting, BreadcrumbList, FAQPage (+ root #org/#website/#app)
- **Internal links not live yet (must ship with or before this page):** none
- **Other links (already live):** `/features`, `/features/inventory-management`, `/features/recipe-management`, `/pricing`, `/solutions/restaurants`
- **{{confirm}} remaining:** none

#### `/blog/restaurant-pos-vs-billing-software`
- **File:** `blog/restaurant-pos-vs-billing-software.md` · 1270 words · NEW URL
- **Title:** Restaurant POS vs Billing Software: Key Differences
- **Meta:** Billing software prints the bill; a restaurant POS runs the outlet: KOT, kitchen, stock, reports. Here's how to tell which one you need.
- **H1:** Restaurant POS vs billing software: what's the difference?
- **Schema:** BlogPosting, BreadcrumbList, FAQPage (+ root #org/#website/#app)
- **Internal links not live yet (must ship with or before this page):** `/blog/how-to-make-restaurant-gst-bill`, `/blog/kitchen-display-vs-paper-kot`, `/features/gst-billing`
- **Other links (already live):** `/compare/best-restaurant-pos-software-india`, `/features/restaurant-pos`, `/pricing`
- **{{confirm}} remaining:** none

#### `/compare/best-restaurant-pos-software-india`
- **File:** `compare/best-restaurant-pos-software-india.md` · 1242 words · live URL, replace content
- **Title:** Best Restaurant POS in India: How to Choose | Cullinos
- **Meta:** A practical checklist for choosing a restaurant POS in India: billing, KDS, QR, stock, support and contracts. Where Cullinos fits.
- **H1:** How to choose the best restaurant POS in India
- **Schema:** WebPage, BreadcrumbList, FAQPage (+ root #org/#website/#app)
- **Internal links not live yet (must ship with or before this page):** `/features/coupons`, `/features/crm`, `/features/gst-billing`, `/features/online-ordering`, `/features/staff-management`, `/features/table-reservations`, `/solutions`
- **Other links (already live):** `/compare`, `/compare/cullinos-vs-posist`, `/compare/dotpe-alternative`, `/compare/petpooja-alternative`, `/contact`, `/features/inventory-management`, `/features/kitchen-display-system`, `/features/qr-ordering`, `/features/recipe-management`, `/features/restaurant-pos`, `/pricing`
- **{{confirm}} remaining:** none · other placeholders: {{LAST_REVIEWED_DATE}}

#### `/compare/petpooja-alternative`
- **File:** `compare/petpooja-alternative.md` · 1233 words · live URL, replace content
- **Title:** Petpooja Alternative for Indian Restaurants | Cullinos
- **Meta:** Looking for a Petpooja alternative? A fair checklist to compare Petpooja alternatives, plus what Cullinos offers. 30-day free trial.
- **H1:** Petpooja alternative: how to choose the right restaurant POS
- **Schema:** WebPage, BreadcrumbList, FAQPage (+ root #org/#website/#app)
- **Internal links not live yet (must ship with or before this page):** `/features/coupons`, `/features/crm`, `/features/gst-billing`, `/features/online-ordering`, `/features/staff-management`, `/features/table-reservations`
- **Other links (already live):** `/compare`, `/compare/best-restaurant-pos-software-india`, `/compare/cullinos-vs-posist`, `/compare/dotpe-alternative`, `/contact`, `/features/inventory-management`, `/features/kitchen-display-system`, `/features/qr-ordering`, `/features/recipe-management`, `/features/restaurant-pos`, `/pricing`
- **{{confirm}} remaining:** none · other placeholders: {{LAST_REVIEWED_DATE}}

#### `/features/gst-billing`
- **File:** `features/gst-billing.md` · 796 words · NEW URL
- **Title:** GST Billing Software for Restaurants in India | Cullinos
- **Meta:** Print GST-compliant restaurant bills from the Cullinos POS. Tax set up once, applied to every bill. From ₹499/month + GST.
- **H1:** GST billing software for restaurants
- **Schema:** WebPage, BreadcrumbList, FAQPage (+ root #org/#website/#app)
- **Internal links not live yet (must ship with or before this page):** `/blog/gst-rate-restaurants-india`, `/solutions/bars`, `/solutions/food-courts`, `/solutions/qsr`
- **Other links (already live):** `/compare/petpooja-alternative`, `/contact`, `/features/inventory-management`, `/features/kitchen-display-system`, `/features/recipe-management`, `/features/restaurant-pos`, `/pricing`, `/solutions/bakeries`, `/solutions/restaurants`
- **{{confirm}} remaining:** {{confirm e-invoicing/IRN support}}

#### `/features/inventory-management`
- **File:** `features/inventory-management.md` · 807 words · live URL, replace content
- **Title:** Restaurant Inventory & Stock Management | Cullinos
- **Meta:** Auto stock deduction on every order, low-stock alerts and wastage logs, so you stop running out mid-service. Start a 30-day free trial.
- **H1:** Live stock, low-stock alerts and wastage logs
- **Schema:** WebPage, BreadcrumbList, FAQPage (+ root #org/#website/#app)
- **Internal links not live yet (must ship with or before this page):** `/blog/restaurant-inventory-wastage-control`, `/features/gst-billing`, `/solutions/bars`, `/solutions/cloud-kitchens`, `/solutions/qsr`
- **Other links (already live):** `/compare/petpooja-alternative`, `/contact`, `/features`, `/features/qr-ordering`, `/features/recipe-management`, `/features/restaurant-pos`, `/pricing`, `/solutions/bakeries`, `/solutions/cafes`, `/solutions/chains`
- **{{confirm}} remaining:** none

#### `/features/kitchen-display-system`
- **File:** `features/kitchen-display-system.md` · 821 words · live URL, replace content
- **Title:** Kitchen Display System (KDS) for Restaurants | Cullinos
- **Meta:** Orders from the POS, captains and QR tables appear on the kitchen screen instantly. Replace paper KOTs with Cullinos KDS. 30-day free trial.
- **H1:** A kitchen display that replaces paper KOTs
- **Schema:** WebPage, BreadcrumbList, FAQPage (+ root #org/#website/#app)
- **Internal links not live yet (must ship with or before this page):** `/blog/kitchen-display-vs-paper-kot`, `/blog/what-is-kot-restaurant`, `/features/gst-billing`, `/features/online-ordering`, `/features/staff-management`, `/solutions/bars`, `/solutions/cloud-kitchens`, `/solutions/food-courts`, `/solutions/qsr`
- **Other links (already live):** `/contact`, `/features/qr-ordering`, `/features/restaurant-pos`, `/pricing`, `/solutions/restaurants`
- **{{confirm}} remaining:** none

#### `/features/qr-ordering`
- **File:** `features/qr-ordering.md` · 785 words · live URL, replace content
- **Title:** QR Code Ordering for Restaurants in India | Cullinos
- **Meta:** Guests scan and order in the phone browser with no install, or use the Cullinos app. Orders go straight to your KDS and POS. 30-day free trial.
- **H1:** QR table ordering: guests scan and order, with no app needed
- **Schema:** WebPage, BreadcrumbList, FAQPage (+ root #org/#website/#app)
- **Internal links not live yet (must ship with or before this page):** `/blog/qr-menu-ordering-guide`, `/features/gst-billing`, `/features/online-ordering`, `/features/staff-management`, `/features/table-reservations`, `/solutions/food-courts`
- **Other links (already live):** `/compare/dotpe-alternative`, `/contact`, `/features/inventory-management`, `/features/kitchen-display-system`, `/features/restaurant-pos`, `/pricing`, `/solutions/cafes`, `/solutions/hospitality`, `/solutions/restaurants`
- **{{confirm}} remaining:** none

#### `/features/restaurant-pos`
- **File:** `features/restaurant-pos.md` · 911 words · live URL, replace content
- **Title:** Restaurant POS Billing Software for India | Cullinos
- **Meta:** Fast POS billing linked to your kitchen display, QR orders and live stock. Cloud-based, takes UPI, multi-language. 30-day free trial.
- **H1:** Restaurant POS billing that keeps the counter moving
- **Schema:** WebPage, BreadcrumbList, FAQPage (+ root #org/#website/#app)
- **Internal links not live yet (must ship with or before this page):** `/features/coupons`, `/features/gst-billing`, `/features/online-ordering`, `/solutions`, `/solutions/qsr`
- **Other links (already live):** `/compare/best-restaurant-pos-software-india`, `/compare/petpooja-alternative`, `/contact`, `/features`, `/features/inventory-management`, `/features/kitchen-display-system`, `/features/qr-ordering`, `/pricing`, `/solutions/cafes`, `/solutions/food-trucks`, `/solutions/restaurants`
- **{{confirm}} remaining:** none

#### `/solutions`
- **File:** `solutions.md` · 528 words · NEW URL
- **Title:** Restaurant POS for Cafes, QSR & Cloud Kitchens | Cullinos
- **Meta:** Cafe, QSR, fine dine, cloud kitchen, bakery, bar, food court or hotel: see how Cullinos fits your outlet. 30-day free trial.
- **H1:** Restaurant software for every kind of food business
- **Schema:** CollectionPage, BreadcrumbList, FAQPage (+ root #org/#website/#app)
- **Internal links not live yet (must ship with or before this page):** `/features/gst-billing`, `/solutions/bars`, `/solutions/cloud-kitchens`, `/solutions/food-courts`, `/solutions/qsr`
- **Other links (already live):** `/contact`, `/features`, `/features/inventory-management`, `/features/kitchen-display-system`, `/features/qr-ordering`, `/features/recipe-management`, `/features/restaurant-pos`, `/pricing`, `/solutions/bakeries`, `/solutions/cafes`, `/solutions/chains`, `/solutions/food-trucks`, `/solutions/hospitality`, `/solutions/restaurants`
- **{{confirm}} remaining:** none

#### `/solutions/cafes`
- **File:** `solutions/cafes.md` · 710 words · live URL, replace content
- **Title:** Cafe POS & Billing Software for India | Cullinos
- **Meta:** Quick counter billing, QR ordering, coupons and repeat-guest SMS for cafes. Cloud-based, takes UPI. From ₹499/month + GST.
- **H1:** Cafe POS and billing software
- **Schema:** WebPage, BreadcrumbList, FAQPage (+ root #org/#website/#app)
- **Internal links not live yet (must ship with or before this page):** `/blog/food-cost-percentage`, `/blog/qr-menu-ordering-guide`, `/features/coupons`, `/features/crm`, `/features/gst-billing`
- **Other links (already live):** `/contact`, `/features/inventory-management`, `/features/kitchen-display-system`, `/features/qr-ordering`, `/features/restaurant-pos`, `/pricing`, `/solutions/bakeries`
- **{{confirm}} remaining:** none

#### `/solutions/qsr`
- **File:** `solutions/qsr.md` · 819 words · NEW URL
- **Title:** QSR POS & Billing Software for India | Cullinos
- **Meta:** Fast billing, KOT to kitchen display and online orders in one queue for quick service restaurants. 30-day free trial.
- **H1:** QSR POS built for the rush
- **Schema:** WebPage, BreadcrumbList, FAQPage (+ root #org/#website/#app)
- **Internal links not live yet (must ship with or before this page):** `/blog/qsr-billing-rush-hour`, `/features/coupons`, `/features/gst-billing`, `/features/online-ordering`
- **Other links (already live):** `/compare/best-restaurant-pos-software-india`, `/contact`, `/features/inventory-management`, `/features/kitchen-display-system`, `/features/restaurant-pos`, `/pricing`, `/solutions/chains`
- **{{confirm}} remaining:** none

### P1 (17 pages)

#### `/blog/food-cost-percentage`
- **File:** `blog/food-cost-percentage.md` · 1175 words · NEW URL
- **Title:** How to Calculate Food Cost Percentage | Cullinos
- **Meta:** Food cost % = cost of ingredients ÷ selling price × 100. Learn the formula, recipe-wise costing with Indian examples, and how to fix high food cost.
- **H1:** How to calculate food cost percentage (with recipe-wise costing)
- **Schema:** BlogPosting, BreadcrumbList, FAQPage (+ root #org/#website/#app)
- **Internal links not live yet (must ship with or before this page):** `/blog/restaurant-inventory-wastage-control`
- **Other links (already live):** `/features/inventory-management`, `/features/recipe-management`, `/pricing`
- **{{confirm}} remaining:** none · other placeholders: {{link /resources/food-cost-calculator when live}}

#### `/blog/gst-rate-restaurants-india`
- **File:** `blog/gst-rate-restaurants-india.md` · 1339 words · NEW URL
- **Title:** GST on Restaurant Food in India: Rates Explained | Cullinos
- **Meta:** Most restaurants charge 5% GST without ITC; restaurants in specified hotel premises charge 18% with ITC. What changed in 2025, explained simply.
- **H1:** GST on restaurant food in India: rates explained
- **Schema:** BlogPosting, BreadcrumbList, FAQPage (+ root #org/#website/#app)
- **Internal links not live yet (must ship with or before this page):** `/blog/how-to-make-restaurant-gst-bill`, `/features/gst-billing`, `/solutions/bars`
- **Other links (already live):** `/features/restaurant-pos`, `/pricing`, `/solutions/hospitality`
- **{{confirm}} remaining:** none · other placeholders: {{link /resources/gst-calculator when live}}

#### `/blog/how-to-make-restaurant-gst-bill`
- **File:** `blog/how-to-make-restaurant-gst-bill.md` · 1210 words · NEW URL
- **Title:** How to Make a GST Bill for a Restaurant (Format) | Cullinos
- **Meta:** What a restaurant GST bill must show, a sample format with CGST and SGST, common mistakes and a checklist. GST bill kaise banaye, explained.
- **H1:** How to make a GST bill for a restaurant (format and checklist)
- **Schema:** BlogPosting, BreadcrumbList, FAQPage (+ root #org/#website/#app)
- **Internal links not live yet (must ship with or before this page):** `/blog/gst-rate-restaurants-india`, `/blog/restaurant-pos-vs-billing-software`, `/features/gst-billing`, `/solutions/bars`
- **Other links (already live):** `/features/restaurant-pos`, `/pricing`
- **{{confirm}} remaining:** none · other placeholders: {{link /resources/gst-calculator when live}}

#### `/blog/qsr-billing-rush-hour`
- **File:** `blog/qsr-billing-rush-hour.md` · 1180 words · NEW URL
- **Title:** How to Speed Up QSR Billing During the Rush | Cullinos
- **Meta:** Practical ways to cut queue time at a QSR counter: menu layout, combos, multi-counter billing, KDS, delivery orders in one queue, and a reliable connection.
- **H1:** How to speed up billing at a QSR counter during the rush
- **Schema:** BlogPosting, BreadcrumbList, FAQPage (+ root #org/#website/#app)
- **Internal links not live yet (must ship with or before this page):** `/blog/what-is-kot-restaurant`, `/features/online-ordering`, `/solutions/qsr`
- **Other links (already live):** `/features/inventory-management`, `/features/kitchen-display-system`, `/features/qr-ordering`, `/features/restaurant-pos`, `/pricing`
- **{{confirm}} remaining:** none

#### `/blog/what-is-kot-restaurant`
- **File:** `blog/what-is-kot-restaurant.md` · 1192 words · NEW URL
- **Title:** What Is KOT in a Restaurant? (KOT Kya Hota Hai) | Cullinos
- **Meta:** KOT means kitchen order ticket: the slip that tells the kitchen what to cook. How KOTs work, KOT vs bill, KOT vs KDS, and common KOT mistakes.
- **H1:** What is KOT in a restaurant? (KOT kya hota hai)
- **Schema:** BlogPosting, BreadcrumbList, FAQPage (+ root #org/#website/#app)
- **Internal links not live yet (must ship with or before this page):** `/blog/how-to-make-restaurant-gst-bill`, `/blog/kitchen-display-vs-paper-kot`, `/features/staff-management`
- **Other links (already live):** `/features/kitchen-display-system`, `/features/qr-ordering`, `/features/restaurant-pos`, `/pricing`
- **{{confirm}} remaining:** none

#### `/compare`
- **File:** `compare.md` · 487 words · live URL, replace content
- **Title:** Compare Restaurant POS Software in India | Cullinos
- **Meta:** How to compare restaurant POS options in India, plus Cullinos vs Petpooja, DotPe and Posist alternatives. A fair, checklist-based guide.
- **H1:** Compare restaurant POS software in India
- **Schema:** CollectionPage, BreadcrumbList, FAQPage (+ root #org/#website/#app)
- **Internal links not live yet (must ship with or before this page):** `/features/gst-billing`, `/solutions`
- **Other links (already live):** `/compare/best-restaurant-pos-software-india`, `/compare/cullinos-vs-posist`, `/compare/dotpe-alternative`, `/compare/petpooja-alternative`, `/contact`, `/features`, `/features/inventory-management`, `/features/kitchen-display-system`, `/features/qr-ordering`, `/features/restaurant-pos`, `/pricing`
- **{{confirm}} remaining:** none · other placeholders: {{LAST_REVIEWED_DATE}}

#### `/compare/cullinos-vs-posist`
- **File:** `compare/cullinos-vs-posist.md` · 987 words · live URL, replace content
- **Title:** Posist (Restroworks) Alternative: Cullinos vs Posist
- **Meta:** What to compare when choosing between Posist (now Restroworks) and Cullinos: features, setup, plans and support questions.
- **H1:** Looking for a Posist (Restroworks) alternative?
- **Schema:** WebPage, BreadcrumbList, FAQPage (+ root #org/#website/#app)
- **Internal links not live yet (must ship with or before this page):** `/features/coupons`, `/features/crm`, `/features/gst-billing`, `/features/online-ordering`, `/features/staff-management`, `/features/table-reservations`
- **Other links (already live):** `/compare`, `/compare/best-restaurant-pos-software-india`, `/compare/dotpe-alternative`, `/compare/petpooja-alternative`, `/contact`, `/features/inventory-management`, `/features/kitchen-display-system`, `/features/qr-ordering`, `/features/recipe-management`, `/features/restaurant-pos`, `/pricing`, `/solutions/chains`
- **{{confirm}} remaining:** none · other placeholders: {{LAST_REVIEWED_DATE}}

#### `/compare/dotpe-alternative`
- **File:** `compare/dotpe-alternative.md` · 1068 words · live URL, replace content
- **Title:** DotPe Alternative for QR Ordering & POS | Cullinos
- **Meta:** QR ordering in the browser or app, linked to POS and kitchen display. See what Cullinos offers and what to ask any vendor. Free trial.
- **H1:** Looking for a DotPe alternative for QR ordering and POS?
- **Schema:** WebPage, BreadcrumbList, FAQPage (+ root #org/#website/#app)
- **Internal links not live yet (must ship with or before this page):** `/blog/qr-menu-ordering-guide`, `/features/coupons`, `/features/crm`, `/features/gst-billing`, `/features/online-ordering`, `/features/staff-management`, `/features/table-reservations`
- **Other links (already live):** `/compare`, `/compare/best-restaurant-pos-software-india`, `/compare/cullinos-vs-posist`, `/compare/petpooja-alternative`, `/contact`, `/features/inventory-management`, `/features/kitchen-display-system`, `/features/qr-ordering`, `/features/recipe-management`, `/features/restaurant-pos`, `/pricing`
- **{{confirm}} remaining:** none · other placeholders: {{LAST_REVIEWED_DATE}}

#### `/features/crm`
- **File:** `features/crm.md` · 706 words · NEW URL
- **Title:** Restaurant CRM & SMS Marketing Software | Cullinos
- **Meta:** Build your guest list from every bill and send SMS offers to bring regulars back. CRM and SMS built into the Cullinos POS. 30-day free trial.
- **H1:** Restaurant CRM and SMS to bring guests back
- **Schema:** WebPage, BreadcrumbList, FAQPage (+ root #org/#website/#app)
- **Internal links not live yet (must ship with or before this page):** `/features/coupons`, `/features/online-ordering`, `/features/table-reservations`
- **Other links (already live):** `/contact`, `/features/restaurant-pos`, `/pricing`, `/solutions/bakeries`, `/solutions/cafes`, `/solutions/chains`, `/solutions/restaurants`
- **{{confirm}} remaining:** none

#### `/features/online-ordering`
- **File:** `features/online-ordering.md` · 689 words · NEW URL
- **Title:** Restaurant Online Ordering System & App | Cullinos
- **Meta:** Take online and Cullinos app orders in one kitchen queue with your POS. Zomato/Swiggy integration coming soon. 30-day free trial.
- **H1:** Take orders online and on the Cullinos app
- **Schema:** WebPage, BreadcrumbList, FAQPage (+ root #org/#website/#app)
- **Internal links not live yet (must ship with or before this page):** `/features/coupons`, `/features/crm`, `/features/gst-billing`, `/solutions/cloud-kitchens`, `/solutions/qsr`
- **Other links (already live):** `/contact`, `/features/inventory-management`, `/features/kitchen-display-system`, `/features/qr-ordering`, `/features/restaurant-pos`, `/pricing`, `/solutions/bakeries`, `/solutions/cafes`, `/solutions/chains`
- **{{confirm}} remaining:** {{confirm storefront wording}}

#### `/features/recipe-management`
- **File:** `features/recipe-management.md` · 717 words · live URL, replace content
- **Title:** Recipe-Wise Food Cost Software for Restaurants | Cullinos
- **Meta:** See recipe-wise food cost for every dish, price your menu right and cut waste. Recipes link to live stock. Built for restaurants across India.
- **H1:** Know what every dish costs to make
- **Schema:** WebPage, BreadcrumbList, FAQPage (+ root #org/#website/#app)
- **Internal links not live yet (must ship with or before this page):** `/blog/food-cost-percentage`, `/features/gst-billing`, `/solutions/cloud-kitchens`
- **Other links (already live):** `/compare/petpooja-alternative`, `/contact`, `/features/inventory-management`, `/features/restaurant-pos`, `/pricing`, `/solutions/bakeries`, `/solutions/cafes`, `/solutions/chains`
- **{{confirm}} remaining:** none

#### `/features/staff-management`
- **File:** `features/staff-management.md` · 679 words · NEW URL
- **Title:** Restaurant Staff Management & Permissions | Cullinos
- **Meta:** Give cashiers, captains and managers the right access, track who did what, and manage staff across counters. Built into Cullinos POS.
- **H1:** Staff roles, permissions and shifts
- **Schema:** WebPage, BreadcrumbList, FAQPage (+ root #org/#website/#app)
- **Internal links not live yet (must ship with or before this page):** `/features/coupons`, `/features/table-reservations`, `/solutions/bars`, `/solutions/food-courts`, `/solutions/qsr`
- **Other links (already live):** `/contact`, `/features/kitchen-display-system`, `/features/qr-ordering`, `/features/restaurant-pos`, `/pricing`, `/solutions/chains`, `/solutions/hospitality`, `/solutions/restaurants`
- **{{confirm}} remaining:** none

#### `/features/table-reservations`
- **File:** `features/table-reservations.md` · 667 words · NEW URL
- **Title:** Restaurant Table Reservation System | Cullinos
- **Meta:** Take table bookings, see which tables are free and seat guests faster. Reservations linked to your POS and floor plan. 30-day free trial.
- **H1:** Table reservations and table management
- **Schema:** WebPage, BreadcrumbList, FAQPage (+ root #org/#website/#app)
- **Internal links not live yet (must ship with or before this page):** `/features/crm`, `/features/staff-management`, `/solutions/bars`
- **Other links (already live):** `/contact`, `/features/qr-ordering`, `/features/restaurant-pos`, `/pricing`, `/solutions/cafes`, `/solutions/hospitality`, `/solutions/restaurants`
- **{{confirm}} remaining:** none

#### `/solutions/bakeries`
- **File:** `solutions/bakeries.md` · 742 words · live URL, replace content
- **Title:** Bakery Billing Software & POS for India | Cullinos
- **Meta:** Counter billing with GST, recipe costing and stock for bakeries and sweet shops. Auto stock deduction on every sale. 30-day free trial.
- **H1:** Bakery billing and stock software
- **Schema:** WebPage, BreadcrumbList, FAQPage (+ root #org/#website/#app)
- **Internal links not live yet (must ship with or before this page):** `/blog/how-to-make-restaurant-gst-bill`, `/blog/restaurant-inventory-wastage-control`, `/features/coupons`, `/features/crm`, `/features/gst-billing`
- **Other links (already live):** `/contact`, `/features/inventory-management`, `/features/recipe-management`, `/features/restaurant-pos`, `/pricing`
- **{{confirm}} remaining:** none

#### `/solutions/chains`
- **File:** `solutions/chains.md` · 661 words · live URL, replace content
- **Title:** Multi-Outlet Restaurant Management Software | Cullinos
- **Meta:** Run several outlets with shared menus, outlet-wise stock, staff controls and one dashboard. Multi-outlet restaurant software. Free trial.
- **H1:** Software for restaurant chains and franchises
- **Schema:** WebPage, BreadcrumbList, FAQPage (+ root #org/#website/#app)
- **Internal links not live yet (must ship with or before this page):** `/features/crm`, `/features/online-ordering`, `/features/staff-management`
- **Other links (already live):** `/contact`, `/features/inventory-management`, `/features/recipe-management`, `/features/restaurant-pos`, `/pricing`
- **{{confirm}} remaining:** none

#### `/solutions/cloud-kitchens`
- **File:** `solutions/cloud-kitchens.md` · 753 words · NEW URL
- **Title:** Cloud Kitchen Software & POS for India | Cullinos
- **Meta:** Online orders, kitchen display, live stock and recipe-wise food cost for cloud kitchens. Zomato/Swiggy coming soon. 30-day free trial.
- **H1:** Cloud kitchen software: orders, kitchen and stock in one place
- **Schema:** WebPage, BreadcrumbList, FAQPage (+ root #org/#website/#app)
- **Internal links not live yet (must ship with or before this page):** `/blog/food-cost-percentage`, `/blog/gst-rate-restaurants-india`, `/blog/kitchen-display-vs-paper-kot`, `/features/gst-billing`, `/features/online-ordering`
- **Other links (already live):** `/contact`, `/features/inventory-management`, `/features/kitchen-display-system`, `/features/recipe-management`, `/pricing`
- **{{confirm}} remaining:** {{confirm brand setup}}

#### `/solutions/restaurants`
- **File:** `solutions/restaurants.md` · 741 words · live URL, replace content
- **Title:** Fine-Dine & Full-Service Restaurant POS India | Cullinos
- **Meta:** Reservations, table service, kitchen display and GST billing for dine-in restaurants across India. Run your restaurant from one place. Free trial.
- **H1:** POS for fine-dine and full-service restaurants
- **Schema:** WebPage, BreadcrumbList, FAQPage (+ root #org/#website/#app)
- **Internal links not live yet (must ship with or before this page):** `/blog/kitchen-display-vs-paper-kot`, `/features/gst-billing`, `/features/staff-management`, `/features/table-reservations`, `/solutions/bars`
- **Other links (already live):** `/compare/best-restaurant-pos-software-india`, `/contact`, `/features/inventory-management`, `/features/kitchen-display-system`, `/features/qr-ordering`, `/features/restaurant-pos`, `/pricing`
- **{{confirm}} remaining:** none

### P2 (5 pages)

#### `/features/coupons`
- **File:** `features/coupons.md` · 687 words · NEW URL
- **Title:** Restaurant Coupons & Discount Management | Cullinos
- **Meta:** Create coupons and discounts, control who can apply them and see what each offer sells. Part of Cullinos, by Rkyves. 30-day free trial.
- **H1:** Coupons and discounts, controlled from the POS
- **Schema:** WebPage, BreadcrumbList, FAQPage (+ root #org/#website/#app)
- **Internal links not live yet (must ship with or before this page):** `/features/crm`, `/features/gst-billing`, `/features/online-ordering`, `/features/staff-management`, `/solutions/food-courts`, `/solutions/qsr`
- **Other links (already live):** `/contact`, `/features/restaurant-pos`, `/pricing`, `/solutions/bakeries`, `/solutions/cafes`
- **{{confirm}} remaining:** none

#### `/solutions/bars`
- **File:** `solutions/bars.md` · 685 words · NEW URL
- **Title:** Bar POS & Billing Software for India | Cullinos
- **Meta:** Bill liquor under VAT and food under GST from one POS. Bar stock, staff controls and kitchen display for bars and pubs. 30-day free trial.
- **H1:** POS for bars and pubs
- **Schema:** WebPage, BreadcrumbList, FAQPage (+ root #org/#website/#app)
- **Internal links not live yet (must ship with or before this page):** `/features/gst-billing`, `/features/staff-management`, `/features/table-reservations`
- **Other links (already live):** `/contact`, `/features/inventory-management`, `/features/kitchen-display-system`, `/features/restaurant-pos`, `/pricing`
- **{{confirm}} remaining:** {{confirm peg/ml tracking}}

#### `/solutions/food-courts`
- **File:** `solutions/food-courts.md` · 654 words · NEW URL
- **Title:** Food Court Billing Software | Cullinos
- **Meta:** Multi-counter billing for food courts: each counter bills and cooks separately, with one dashboard for the operator. 30-day free trial.
- **H1:** Billing for food court counters
- **Schema:** WebPage, BreadcrumbList, FAQPage (+ root #org/#website/#app)
- **Internal links not live yet (must ship with or before this page):** `/features/gst-billing`, `/features/staff-management`
- **Other links (already live):** `/contact`, `/features/inventory-management`, `/features/kitchen-display-system`, `/features/qr-ordering`, `/features/restaurant-pos`, `/pricing`
- **{{confirm}} remaining:** none

#### `/solutions/food-trucks`
- **File:** `solutions/food-trucks.md` · 647 words · live URL, replace content
- **Title:** Food Truck POS with UPI Billing | Cullinos
- **Meta:** Bill fast at events, take UPI and keep your menu and stock in sync. Cullinos POS for food trucks and pop-ups. 30-day free trial.
- **H1:** Food truck POS built for events and pop-ups
- **Schema:** WebPage, BreadcrumbList, FAQPage (+ root #org/#website/#app)
- **Internal links not live yet (must ship with or before this page):** `/features/crm`, `/features/gst-billing`
- **Other links (already live):** `/contact`, `/features/inventory-management`, `/features/qr-ordering`, `/features/restaurant-pos`, `/pricing`
- **{{confirm}} remaining:** none

#### `/solutions/hospitality`
- **File:** `solutions/hospitality.md` · 704 words · live URL, replace content
- **Title:** Hotel Restaurant & F&B POS Software | Cullinos
- **Meta:** Restaurant, bar and room-service ordering for hotels and resorts in India, linked to your kitchen and stock. 30-day free trial.
- **H1:** POS for hotel restaurants and room service
- **Schema:** WebPage, BreadcrumbList, FAQPage (+ root #org/#website/#app)
- **Internal links not live yet (must ship with or before this page):** `/blog/gst-rate-restaurants-india`, `/features/staff-management`, `/features/table-reservations`
- **Other links (already live):** `/contact`, `/features/inventory-management`, `/features/kitchen-display-system`, `/features/qr-ordering`, `/features/restaurant-pos`, `/pricing`
- **{{confirm}} remaining:** none

