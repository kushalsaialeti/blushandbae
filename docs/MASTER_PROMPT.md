1. Your role and the non-negotiable rules
You are a senior product engineer, ecommerce UX specialist and motion designer. You are building a launch-ready ecommerce platform, not a prototype or a wireframe.
Non-negotiable rules:
1.  Strict TypeScript everywhere. No .js or .jsx source files. strict: true, noUncheckedIndexedAccess: true, no any (use unknown and narrow). Config files use .ts wherever the tool supports it (next.config.ts, drizzle.config.ts, tsup.config.ts, vitest.config.ts). The only allowed exception is postcss.config.mjs, which Tailwind v4 requires.
2.  Match the canvas designs exactly. The files in docs/design/ are the visual source of truth: colours, fonts, letter-spacing, arch shapes, spacing, copy tone. Where this document and a design file disagree on looks, the design file wins. Where they disagree on behaviour, this document wins.
3.  Money is always integer paise (₹1 = 100) in the database, the API and the shared logic. Format only at the edge with formatINR(). Never use floats for money.
4.  The server decides every price. The browser sends variant IDs and quantities only. Totals, discounts, shipping, COD eligibility and fees are always recomputed on the server.
5.  One validation source. Every request body is validated with a zod schema from packages/shared, used by both the API and the web forms.
6.  Accessibility and reduced motion are required, not optional (section 12).
7.  No placeholder logic. Every button works. If a feature is out of scope, it does not appear in the UI.
8.  Never invent business facts. Policies, addresses, GST numbers and phone numbers are marked TODO(owner) in one config file.
9.  Do not copy other brands. Inspiration (Zara, Sephora, Nykaa, SNITCH, Pinterest) is for patterns only, never their layouts, logos or assets.
10.  Never commit secrets. .env is git-ignored; .env.example documents every variable.
11.  Finish each phase properly: typecheck, lint, unit tests, end-to-end tests and a manual run must all pass before you report the phase done.
2. Business context
BLUSH & BAE (written in the UI as lowercase blush & bae) is a feminine gifting and accessories brand from India, currently selling through Instagram (@blushandbae.in). Tagline: Everything she loves, all in one place. The website must turn Instagram traffic into paid orders with very little friction.
Item
Detail
Audience
Gen Z women and young adults in India, 16–30, mostly on mobile, arriving from Instagram
Catalogue
Jewellery, handbags, watches, hair accessories (bows, claw clips), tumblers and personalised items, beauty, hampers and bouquets, gifts
Price range
Mostly ₹199 to ₹2,999; a strong "under ₹499" segment
Brand feel
Soft, warm, hand-made, cute but grown-up: blush pinks, rose gold, cocoa browns, script accents, arched shapes, tiny hearts
Currency and locale
INR only, en-IN number grouping (₹1,24,999), dates like 21 Nov 2026
Language of the UI
English, lowercase display headings, friendly short copy ("almost yours", "thank you, bae")
Checkout decision (final): the earlier idea of sending the bag to the owner's WhatsApp and confirming by phone is dropped. Checkout is fully self-serve:
• Pay online through Razorpay (UPI, cards, netbanking, wallets). This is the default and is encouraged with a small pay-online discount.
• Cash on delivery only when the admin-controlled rules allow it (order value limits, pincodes, first-order rule, RTO history, per-customer block, COD fee).
• Orders are confirmed instantly: prepaid orders on verified payment, COD orders on placement.
Admin model (final):
• One super admin (the owner), created from environment variables at first deploy.
• The super admin can create at most 3 active admins. No other admin can create, edit or delete admins.
• Each admin gets only the permissions the super admin ticks: Orders, Products & categories, COD & checkout rules, Coupons, Customers.
• Every admin action is written to an audit log that only the super admin can read.
3. Complete sitemap and feature map
The app has 27 customer pages and 16 admin pages. Every feature below must exist on the page named, and nowhere else unless stated.
Customer side (apps/web, route group (store))
Route
Page
Features on this page
/
Home
Marquee announcement bar; header with mega menu; hero banner with the brand illustration and staggered reveal; arched category tiles; new arrivals rail; "under ₹499" rail; hampers and bouquets band; Gifting Studio promo; bestsellers grid; personalisation block; reviews strip; Instagram grid; newsletter; footer
/shop
Shop all
Filter drawer (category, price band, in stock, tags), sort (featured, newest, price low/high), active-filter chips, product grid, quick add, wishlist heart, pagination or "load more", empty state
/shop/[category]
Category
Everything on Shop all, with the category hero (arch image, script word, count)
/collections/[slug]
Collection
Editorial hero, story text, curated grid (e.g. "coquette edit", "under ₹499", "bridesmaid gifts")
/search
Search results
Query echo, results grid, suggestions when empty
(overlay)
Search panel
Opens from header; recent searches, trending tags, live suggestions after 2 characters (products + categories), keyboard navigation
/products/[slug]
Product detail
Arched image gallery with thumbnails and swipe on mobile; name, rating summary, price, MRP, % off; variant chips with stock state; low-stock line; quantity; add to bag; buy now; wishlist; pincode delivery and COD check with ETA; accordions (description, details & care, shipping & returns); "complete the gift" matching items; reviews list and write-review form; related products; mobile sticky add-to-bag bar
/gifting
Gifting Studio
Two modes in tabs: ready-made hampers (fixed bundles) and build-your-own box
/gifting/build
Build-your-own box
Step 1 choose box size; step 2 add items (filtered to box-eligible products) with live box preview and a capacity meter; step 3 wrap, ribbon colour and handwritten note; live price; add the whole box to bag as one line
/gifting/finder
Gift finder
3-question quiz (who, vibe, budget) → a filtered result grid
/bag
Bag
Line items, quantity, remove, move to wishlist, free-shipping progress bar, subtotal, checkout button, empty state
(drawer)
Bag drawer
Opens on add to bag from anywhere; same lines; free-shipping bar; "view bag" and "checkout"
/checkout
Checkout
One page: contact, address (saved addresses for signed-in users), pincode, payment method (online / COD with live eligibility message and fee), gift wrap and note, coupon, live order summary, pay / place order. Guest checkout allowed
/orders/[number]/success
Order success
Thank-you hero, timeline, items, totals, address, track link
/track
Track order
Order number + mobile → status timeline, courier, AWB
/login, /register
Auth
Email + password; next redirect; wishlist sync after login
/forgot-password, /reset-password
Password reset
Email link with a single-use token (needs the email provider, Phase 6)
/account
Account: orders
Order list with status chips
/account/orders/[number]
Account: order
Timeline, courier/AWB, items, totals, "write a review" per delivered item
/account/addresses
Address book
Add, edit, delete, set default
/account/profile
Profile
Name, phone, change password
/wishlist
Wishlist
Saved products (device for guests, account for signed-in users), move to bag
/about, /contact
Brand pages
Story, Instagram link, contact options
/policies/[slug]
Policies
shipping, returns, cod, privacy, terms (text from one config file)
not-found, error
System pages
On-brand 404 and error boundary
Admin side (apps/web, route /admin, separate layout, no store header)
Route
Page
Who can open it
Features
/admin/login
Sign in
Anyone
Email + password, separate cookies from customers
/admin
Dashboard
Any admin
Today's orders and revenue, to pack & ship, COD to collect, low stock, latest orders
/admin/orders
Orders
Orders
Search, filter by status, method, payment status; pagination
/admin/orders/[id]
Order detail
Orders
Items, totals, customer, address, gift note, payment IDs, status actions, courier + AWB on ship, mark cash collected, internal notes, timeline, print packing slip
/admin/products
Products
Products
Search, filter by status, stock column
/admin/products/new, /admin/products/[id]
Product editor
Products
Name, slug, description, details, category, tags, status, new/featured, box-eligible flag, image upload to Cloudinary with reorder, variants table (option, SKU, price, MRP, stock), archive
/admin/categories
Categories
Products
Create, edit, order, hide, delete when empty
/admin/collections
Collections
Products
Title, hero image, story, pick products, order
/admin/gift-boxes
Gift box setup
Products
Box sizes (name, capacity, price, image), wrap options, ribbon colours
/admin/reviews
Reviews
Products
Approve, hide, reply
/admin/settings
COD & checkout rules
Settings
Every rule in section 11 with a live "what shoppers will see" summary
/admin/coupons
Coupons
Coupons
Flat or percent, cap, minimum order, total uses, first order only, dates, active
/admin/customers
Customers
Customers
Search; orders, RTO count, amount paid; COD block toggle
/admin/team
Admin team
Super admin only
Slot meter "n of 3 used"; create admin with permissions; edit access; reset password; disable/enable; delete
/admin/audit
Audit log
Super admin only
Every admin sign-in and change, newest first
The admin sidebar shows only the items the signed-in admin has permission for. Direct URL access to a page without permission shows a "no access" state, and the API returns 403.
4. Design system (v2, built from the logo files)
The exact tokens and component CSS are in docs/design/tokens.css. Port them one-to-one into Tailwind v4 @theme tokens plus a small set of component classes in globals.css. Do not introduce any colour, font or radius that is not listed here.
4.1 Colour tokens
Token
Hex
Use
Contrast on paper
paper
#FFF6F4
Page background
n/a
blush
#FFE9E8
Brand bands, hero, summary panels, arch tiles
n/a
petal
#FAD9D6
Chips, image sets, inner arch of placeholders
n/a
line
#F0CFCB
Borders, dividers, input outlines
n/a
doodle
#F0C0BA
Hand-drawn heart pattern only
n/a
heart
#D9667A
Wishlist heart and its count only
n/a
rosegold
#C08868
Script accent words, ampersand, ornaments, nav underline
large text only
deeprose
#B67477
Announcement bar, footer, tags, bands (large text only)
large text only
rose
#8F4F55
Links, sale %, eyebrows, errors
5.8:1
cocoa
#9C684E
Wordmark, display headlines ≥ 24 px
4.4:1
cocoa-700
#7A4B37
Secondary text
6.8:1
ink
#4A2E24
Body text, primary buttons
11.6:1
sage
#52715A
Success, savings, "free". Canvas value #5E7D64 is only 4.3:1, so use #52715A for text
5.1:1
Never use pure black, pure white, saturated pink or gradients other than the .orn hairline ornament.
4.2 Typography
Fonts are self-hosted with @fontsource (no Google Fonts request at runtime): Jost 300/400/500/600, Pinyon Script 400, Caveat 500.
Style
Font
Size / line height
Tracking
Case
Colour
Display (hero)
Jost 300
92 px desktop, 52 px mobile / 0.98
+5% to +6%
lowercase
cocoa
Script accent
Pinyon Script 400
1.3× the heading it sits in
0
as written
rosegold
Section heading .h2
Jost 300
48 px desktop, 30 px mobile / 1.05
+5%
lowercase
cocoa
Eyebrow
Jost 500
12 px
+24%
lowercase
rose
Body
Jost 400
15–18 px / 1.6
0 to +4%
sentence case
ink
Price
Jost 600, tabular figures
15–20 px
0
n/a
ink; MRP struck in cocoa-700 13 px; % off in rose 600 13 px
Gift note
Caveat 500
24–32 px
0
as written
cocoa-700
Rule for headlines: every display or section heading is lowercase Jost 300 with exactly one word or short phrase in Pinyon Script rosegold ("find your little thing", "new arrivals", "thank you, bae"). Caveat is only for gift notes and handwritten touches.
4.3 Space, grid and shape
• 8 px spacing scale (4 for hairlines). Page max width 1440 px; side padding 48 px desktop, 20 px mobile. Section rhythm 96–120 px desktop, 56–72 px mobile.
• Grid: 12 columns desktop, 4 columns mobile, 24 px gutters desktop, 16 px mobile. Product grids are 4-up desktop, 3-up tablet, 2-up mobile.
• Buttons and chips are pills (999px). Buttons 52 px tall (44 px small), chips 38 px.
• Product images: 4:5, border-radius: 18px 18px 4px 4px (soft arched top).
• Category and campaign tiles: full store arch, 3:4, border-radius: 999px 999px 10px 10px.
• Cards and panels: 16–24 px radius. No sharp corners except dividers. No glassmorphism except the sticky header (rgba(255,246,244,.94) + 10 px blur).
• Shadows only on hover lift: 0 18px 30px -18px rgba(143,79,85,.45).
4.4 Pattern, imagery and icons
• Hand-drawn hearts pattern (assets/hearts.svg, 320 px tile, doodle colour) only on blush bands: hero, gifting studio, newsletter. Never behind product photos or long text.
• Brand assets in docs/design/assets/: wordmark.png (cocoa), wordmark-ivory.png (footer), monogram.png (bb, favicon and loaders), illustration.png (girl with flowers, hero), tagline.png (ornament tagline).
• Product photography: warm, soft daylight on blush or ivory surfaces, 4:5. Until real photos exist, use the .ph "store niche" placeholder (blush block, petal arch, rosegold ring) from tokens.css, never grey boxes or stock photos.
• Icons: lucide-react, 1.6 px stroke, 20–22 px, ink colour. The wishlist heart fills with heart when active.
4.5 Core components (build these first, in components/ui)
Component
Spec from the canvas
Button
Variants dark (ink fill), line (ink outline, fills on hover), rose (buy now), light (on dark bands); sizes md 52 px, sm 44 px; press scale 0.97
Chip
38 px pill, line border, on = ink fill
Badge
11 px 600, rose on paper, lowercase ("new", "customise", "bestseller")
AnnouncementBar
34 px, deeprose, 12 px +14% lowercase, infinite marquee 30 s, pauses on hover
Header
Sticky, 76 px, grid 1fr auto 1fr: nav left, wordmark centred, search pill + account + wishlist + bag right; count bubbles (wishlist in heart pink)
MegaMenu
Opens on hover/focus of "shop": 4 link columns + a gifting studio promo tile; staggered rise
ProductCard
4:5 arched media, hover image swap (second photo fades in, first scales 1.04), badge top-left, "only n left" pill bottom-left, wishlist button top-right with petal burst, quick-add pill slides up on hover/focus, rating line, name, price + MRP + % off, colour swatches
NicheTile
Arch tile, label 16 px lowercase, "n pieces" sub, lifts 6 px on hover
Ornament
♡ with rosegold hairlines fading out each side
BagDrawer
Right drawer 420 px, scrim, free-shipping progress bar, lines, gift-wrap checkbox, subtotal, "checkout securely"
Footer
Deeprose band, ivory wordmark, 4 link columns (shop, gifting, help, about), payment line
Toast
Bottom-centre pill "♡ added to bag · view bag"
Form fields
48 px pill inputs on paper with line border, label 13 px above, error text 12 px rose below, aria-invalid
5. Screen-by-screen design specs
The canvas has 11 artboards: Design system, Home, Listing (PLP), Product (PDP), Gifting Studio and Checkout, each at 1440 px desktop and 390 px mobile except the design system. Rebuild them pixel-faithfully from docs/design/*.html. Those files use a small template syntax ({{value}}, <sc-for>, <sc-if>) and a <script type="text/x-dc"> block holding the demo data and behaviour; read the script to learn the interactions and sample content. Screens not drawn on the canvas (account, track, auth, admin) use the same components and tokens.
Where the canvas is out of date, this document wins: the Checkout artboard still shows the old "concierge mode" (WhatsApp payment link, call to confirm), OTP-verified contact and an admin demo panel. Drop all three. Checkout is self-serve Razorpay + rule-based COD (sections 2 and 11).
5.1 Home (Home.html, HomeMobile.html), sections in this order
1.  Announcement bar: "♡ free shipping above ₹799 · new drop every friday, 7 pm · pay online & save ₹50 · custom name tumblers now live · gift wrap + handwritten note ₹49". The amounts come from checkout settings, not hard-coded text.
2.  Header with mega menu. Nav: shop, new in, gifting studio, hampers & bouquets, under ₹499. Search pill placeholder "search “name tumbler”".
3.  Hero on blush with the hearts pattern; two columns. Left: eyebrow "♡ for her, always · drop 07", headline in three staggered lines "everything / she loves / all in one place", one paragraph, buttons "shop new in" (dark) and "build a gift box" (line), trust row "♡ ships in 24 hrs · ♡ 4.8 from 2,300+ girls · ♡ visit our store" (numbers from real data or config). Right: the illustration floating, two small floating product chips (image, name, price) linking to products, and a Caveat note "new drop friday 7 pm ♡".
4.  Shop by category: eyebrow, "find your little thing", ornament, 7 arch niche tiles with name and piece count (horizontal scroll on mobile).
5.  New arrivals: "just landed · friday drop", "new arrivals", prev/next arrow buttons, a 4-up rail of product cards (swipe on mobile).
6.  Curated aesthetics: "pick your era": an editorial bento of 4 collection tiles (coquette, clean girl, old money, desi glam) with piece counts; one tile is the deeprose dark variant.
7.  Trending: "what everyone's adding" with tabs (chips with role=tab) switching an 8-card grid.
8.  Hampers band: deeprose band, "chocolate bouquets, teddy hampers & little surprises", buttons "shop hampers" (light) and "build your own", three hamper tiles.
9.  Shop the look: a look photo with numbered pulsing hotspots; on the right "brunch, but make it pearls", the 3 pieces with + buttons, a "complete look" total with set saving and "add all 3 to bag".
10.  Gifting Studio promo on blush with hearts: an animated box where 4 items fly in, a Caveat note "happy 21st, bestie ♡", "build a box she'll screenshot", the 3 numbered steps with script numerals, buttons "start building" and "gift finder quiz".
11.  Customisation + store: two cards: "make it hers" with a tumbler preview showing the name "ananya" in script; "come say hi" store card on deeprose with directions and WhatsApp buttons (address from config).
12.  Reviews: "worn & loved", big 4.8 rating, one featured quote with "verified buyer", 6-tile Instagram grid with handles.
13.  Newsletter: "the bae list", "₹100 off your first order", WhatsApp number input + "get my ₹100"; success state in Caveat "you're on the list ♡".
14.  Footer: columns shop, gifting, help, about; payment line "UPI · cards · wallets · COD on eligible orders".
Mobile home: same order; header becomes menu · wordmark · bag; hero stacks with the illustration on top at 52 px display; rails scroll horizontally with snap; a bottom-sheet menu replaces the mega menu.
5.2 Product listing (PLP.html, PLPMobile.html)
• Breadcrumb, category title with count ("earrings 86 pieces"), one-line intro, quick-filter chips row.
• Desktop: sticky left filter sidebar (filters + "clear all", active filter pills with ✕, price bands, tone swatches, style checkboxes with counts, collapsible material and occasion), plus a stylist help card. Mobile: a "filter · sort" bar opening a bottom sheet.
• Results bar: "showing n of m results", sort menu (featured, newest, price low–high, price high–low, top rated), 3-up/4-up grid density toggle on desktop.
• Grid: product cards; one editorial "styling tip" tile spans two columns inside the grid ("stack a huggie, a stud & a cuff").
• Empty state "nothing here yet" with "clear filters". Footer of grid: "you've seen n of m" progress bar and "load more".
• Filters and sort live in the URL (?category=&min=&max=&sort=&page=), so pages are shareable and server-rendered.
5.3 Product detail (PDP.html, PDPMobile.html)
• Desktop two columns: left gallery with vertical thumbnails (one can be a video, marked ▶), main 4:5 arched image, a "photo n of 5" counter, a "customise ✨" badge. Mobile: full-width swipe gallery with dots.
• Buy box: category eyebrow, name, stars + "433 reviews · 61 with photos", price + MRP + % off, "inclusive of all taxes · free shipping above ₹799", offer line "pay with UPI and save ₹50 · code HELLOBAE", colour swatches with the name, personalisation field for customisable products ("add her name ✨", 12 characters, font choice chips, live preview printed on the image in Pinyon Script, note that personalised items can't be returned), low-stock line, quantity stepper, "add to bag" (dark, morphs to "✓ added") with wishlist button, "buy now with UPI · ₹total" (rose), gift-wrap checkbox, pincode checker showing ETA and COD availability, replacement promise, accordions.
• Below: "complete the set" (3 matching products with a set price and saving, "add the trio to bag"), reviews (rating summary with bars, "98% would gift it again", filter chips, photo strip, review cards, "write a review"), "you may also love" rail.
• Mobile: sticky bottom bar with price and "add to bag" once the main button scrolls out of view.
5.4 Gifting Studio (Gifting.html, GiftingMobile.html)
Header "the gifting studio" / "gifts, made personal" and three mode tabs: build a box, ready bundles, gift finder.
• Build a box: a 4-step rail (pick a box → fill it → wrap & note → review) showing each step's current choice.
    ◦ Step 1, boxes: mini box (3 items, ₹149), classic box (6 items, ₹199), grand box (9 items, ₹299). Values come from the admin "gift box setup".
    ◦ Step 2, items: category chips (all, jewellery, tumblers, charms, hair, self-care, treats); tap to add; items disable when the box is full; a slots-left counter.
    ◦ Step 3: ribbon choice (blush satin, ivory & gold, deep rose), note with to / from / message (160 chars), "hide prices on the invoice inside the box".
    ◦ Step 4: review summary and "add box to bag · ₹total".
    ◦ Right column: sticky live preview of the open box with filled slots, "n / cap filled", a nudge line ("add 2 more to save 8% on the box" / "box complete ♡ ribbon tied"), the note rendered in Caveat, and a price breakdown: box, items, bundle saving, total. Bundle saving: 8% of items at 4+ items, 12% at 6+ (admin-editable).
• Ready bundles: occasion chips (all, birthday, bestie, anniversary, rakhi & diwali, under ₹999) and bundle cards with what's inside, price, MRP and "you save ₹x".
• Gift finder: 3 questions (occasion, her vibe, budget) shown one at a time with large answer chips, then "we found her vibe" with picks and "put these in a box" (pre-fills the builder) or "start again".
• Mobile: the live preview becomes a sticky bottom summary bar that expands into a sheet.
5.5 Checkout (Checkout.html, CheckoutMobile.html), with the corrections above
• Title "almost yours". One page, three numbered cards: 1 contact (name, mobile, email), 2 delivery address (pincode first; city and state auto-filled from the pincode lookup), 3 payment.
• Payment options as large radio cards: "pay online" (UPI, cards, netbanking, wallets via Razorpay, with UPI app marks and "save ₹x"), and "cash on delivery" with its live eligibility message and fee, disabled with the reason when not eligible. Under COD, a nudge "Prefer to save ₹x? Switch to online."
• Right summary panel on blush: items, coupon field with success line, gift wrap and note, subtotal, gift wrap, shipping ("free" in sage), coupon, prepaid saving, COD fee, total that pops when it changes, CTA "pay ₹x" or "place order · ₹x", trust note.
• Mobile: summary collapses to a "show order summary · ₹x" bar on top; sticky CTA at the bottom.
• Success: hearts, "thank you, bae", order number, 4-step timeline (confirmed, packed, shipped, delivered), items, totals, address, "track order".
6. Motion and interaction spec
Motion should feel calm, physical and quick, at Apple's level of polish: it explains what happened (added, saved, opened, changed) and never delays shopping. Use Motion for React (motion/react) for component animation, layout and gestures, and CSS for the marquee, hovers and scroll reveals. Use GSAP only if a scroll-linked sequence cannot be done otherwise.
6.1 Tokens (put them in lib/motion.ts)
Token
Value
Use
ease.out
cubic-bezier(.22, 1, .36, 1)
All entrances and hovers
ease.inOut
cubic-bezier(.65, 0, .35, 1)
Drawers, sheets, page-level moves
spring.pop
cubic-bezier(.34, 1.56, .64, 1), or Motion spring stiffness 500, damping 22
Hearts, counters, gift items landing
spring.soft
stiffness 260, damping 30
Layout changes, tabs, shared elements
Durations
120 / 200 / 320 / 560 / 900 ms
press / hover / small UI / entrances / hero
Stagger
60–120 ms between siblings, at most 6 staggered items
Lists, grids, hero lines
Animate only transform and opacity (and clip-path for reveals). Never animate layout properties such as width, height or top.
6.2 Every animation, by where it happens
Where
What happens
Hero, page load
Eyebrow, three headline lines, paragraph and buttons rise 24 px and fade in, staggered 120 / 220 / 320 / 440 / 560 ms, 600 ms each. Illustration and product chips float ±10 px over 6 s, each with its own phase.
Sections on scroll
Rise + fade as each section enters, once (IntersectionObserver via Motion whileInView, once: true, amount 0.2). Cards in a grid stagger 60 ms.
Announcement bar
Seamless marquee, 30 s per loop, pauses on hover and focus.
Nav links
Rosegold 1 px underline grows from left, 320 ms.
Mega menu
Panel fades and drops 8 px, 200 ms; columns stagger 40 ms; closes after a 120 ms hover-out grace period.
Product card
Hover: second image cross-fades in (450 ms) while the first scales to 1.04 (700 ms); quick-add pill rises 10 px into view (320 ms); low-stock pill fades out. Touch devices show quick add permanently.
Wishlist heart
Pop scale 1 → 1.3 → 0.92 → 1 (500 ms, spring) and a burst of 5 heart-petals flying outward and fading (600 ms); header wishlist count bumps.
Add to bag
Button morphs to "✓ added" (shared layout, 200 ms) for 1.6 s; a small thumbnail flies along a curve to the bag icon (500 ms); bag count bumps 1 → 1.35 → 1; drawer opens.
Bag drawer and filter sheet
Drawer slides in from the right, sheet up from the bottom, 340 ms ease-in-out; scrim fades 300 ms; focus is trapped; Esc and swipe-down close. Lines added inside rise in.
Free-shipping bar
Width animates 450 ms; when it reaches 100% the bar turns sage and a heart pops.
Category niche tile
Lifts 6 px with a soft rose shadow, 350 ms.
Variant change (PDP)
Gallery cross-fades to the variant's image (320 ms); price digits roll; out-of-stock chips shake once if tapped.
Personalisation preview
Typed name appears on the product image letter by letter in Pinyon Script, with a soft fade per letter.
Gift builder
Picked item flies from its tile into the next box slot (550 ms, spring overshoot); slot count and price update with a number roll; at full box the ribbon draws itself (SVG stroke-dashoffset, 900 ms) and the nudge reads "box complete ♡ ribbon tied". Step changes slide horizontally 320 ms.
Gift finder
Questions slide left on answer; result cards stagger in.
Checkout
Total pops when it changes; the COD card's disabled reason fades in; the pay button shows a progress state; success page draws the confirmed tick and floats hearts once.
Shop the look
Hotspots pulse (1.8 s loop); tapping one highlights its product row.
Page transitions
Route content fades and rises 8 px in 240 ms (Motion AnimatePresence in the store layout). No full-page wipes.
Loading
Skeletons with a slow rosegold shimmer (1.6 s) in the exact shape of the content; no spinners except inside buttons.
6.3 Rules
• prefers-reduced-motion: reduce turns every movement into a 120 ms opacity fade, stops the marquee, floats, pulses and flying items. Use Motion's useReducedMotion() and a CSS media query.
• No animation may block input or delay navigation. Nothing loops in view except the marquee, hero float and hotspot pulse.
• Target 60 fps on a mid-range Android phone; test with CPU 4× slowdown.
• Every interactive element has hover, focus-visible (2 px ink outline, 2 px offset), active (scale 0.97) and disabled states.
7. Technical architecture
Two deployable apps share one TypeScript package. The browser talks only to the Next.js app; Next.js proxies /api/* to the Express API so cookies stay first-party, and only the API touches the database and the payment secret.
Razorpay Checkout opens in the browser, but the API creates every Razorpay order and verifies every payment, by signature check and by webhook.
Layer
Choice
Why
Language
TypeScript 5, strict, everywhere
Owner requirement; shared types end to end
Monorepo
pnpm workspaces: apps/web, apps/api, packages/shared
One install, one CI, shared zod schemas and pricing
Web
Next.js 16 App Router, React 19, Server Components
SEO, fast first load, streaming
Styling
Tailwind CSS v4 with @theme tokens from tokens.css; shadcn/ui primitives (Radix) restyled
Accessible primitives, exact brand look
Motion
Motion for React (motion/react); CSS keyframes for simple loops; GSAP only if needed
Springs, layout animation, gestures, reduced motion
Client state
zustand with persist for bag, wishlist and gift box; server data via fetch + Next cache tags
Small, no boilerplate
Forms
React Hook Form + zod resolver using the shared schemas
Same validation in browser and server
API
Node 20+, Express 5, helmet, cors, cookie-parser, express-rate-limit, pino logs
Simple and well known
Database
PostgreSQL 16 + Drizzle ORM + drizzle-kit migrations
Typed SQL, transactions and advisory locks
Auth
JWT access (15 min) + refresh (30 days customers, 12 h admins) in httpOnly cookies; bcrypt
No tokens exposed to JavaScript
Payments
Razorpay Orders API + Checkout.js + webhook; a mock provider for local development
Indian UPI-first payments
Media
Cloudinary signed uploads from the admin; f_auto,q_auto delivery
Fast images, no file storage on the server
Email
Resend (or any SMTP) for password reset and order confirmation
Behind a notify service so the provider can change
Testing
Vitest (shared + API), Supertest against a test database, Playwright end to end
Every money path tested
Hosting
Web on Vercel; API on Railway, Render or a VPS in Mumbai; managed Postgres (Neon, Supabase or RDS ap-south-1)
Low cost, close to Indian users
Request flow for a purchase:
1.  The bag lives in the browser (variant IDs and quantities only).
2.  Checkout calls POST /api/checkout/quote on every change (debounced 250 ms); the server prices everything and decides COD eligibility.
3.  POST /api/orders re-prices, reserves stock in one transaction and creates the order. COD orders are confirmed immediately.
4.  For online payment the API creates a Razorpay order; the browser opens Razorpay Checkout; the API verifies the returned signature and confirms the order. The webhook confirms it too if the tab closes first.
5.  The success page loads the order with a signed access token, so guests need no account.
8. Repository structure
A pnpm workspace monorepo with two apps and one shared package. Create exactly this layout; add files inside it as needed.
blush-and-bae/
├─ CLAUDE.md                      # short rules for every Claude Code session
├─ README.md                      # setup, env, deploy, Razorpay, roles
├─ .env.example                   # every variable, documented
├─ docker-compose.yml             # postgres:16 for local dev
├─ package.json                   # workspace scripts: dev, build, typecheck, lint, test, e2e, db:*
├─ pnpm-workspace.yaml
├─ tsconfig.base.json             # strict, noUncheckedIndexedAccess, moduleResolution Bundler
├─ eslint.config.ts · .prettierrc
├─ .github/workflows/ci.yml       # install → typecheck → lint → unit → build → e2e
├─ docs/
│  ├─ MASTER_PROMPT.md            # this document
│  └─ design/                     # canvas artboards (*.html), tokens.css, assets/
├─ packages/
│  └─ shared/                     # @bb/shared: used by api and web
│     └─ src/
│        ├─ money.ts              # formatINR, rupees, percentOff
│        ├─ domain.ts             # roles, permissions, MAX_ACTIVE_ADMINS, order statuses + transitions
│        ├─ schemas.ts            # every zod schema (auth, address, cart, checkout, admin forms)
│        ├─ pricing.ts            # computeQuote, evaluateCod, applyCoupon, giftBoxPrice
│        ├─ pricing.test.ts
│        └─ index.ts
├─ apps/
│  ├─ api/                        # @bb/api: Express 5 + Drizzle + PostgreSQL
│  │  ├─ drizzle/                 # generated SQL migrations (committed)
│  │  ├─ drizzle.config.ts · tsup.config.ts
│  │  ├─ src/
│  │  │  ├─ env.ts                # zod-validated environment
│  │  │  ├─ app.ts                # middleware order + route mounting
│  │  │  ├─ server.ts             # listen + background jobs (payment expiry sweeper)
│  │  │  ├─ db/                   # schema.ts, client.ts, migrate.ts, seed.ts, reset-owner-password.ts
│  │  │  ├─ lib/                  # http.ts (errors, parse, paging), auth.ts, audit.ts, rate-limit.ts, logger.ts
│  │  │  ├─ services/             # settings, pricing, orders, payments, giftbox, reviews, media, notify
│  │  │  └─ routes/               # auth, catalog, checkout, account, reviews, gifting, admin, team
│  │  └─ test/                    # API integration tests (supertest + test database)
│  └─ web/                        # @bb/web: Next.js App Router
│     ├─ next.config.ts           # transpile @bb/shared, rewrite /api/* to API_URL, image domains
│     ├─ postcss.config.mjs       # the one allowed non-TS file
│     ├─ public/brand/            # wordmark, monogram, illustration, hearts.svg, favicon
│     ├─ e2e/                     # Playwright specs
│     └─ src/
│        ├─ app/
│        │  ├─ layout.tsx · globals.css · not-found.tsx · error.tsx · sitemap.ts · robots.ts
│        │  ├─ (store)/             # header + footer + bag drawer layout
│        │  │  ├─ page.tsx          # home
│        │  │  ├─ shop/ · shop/[category]/ · collections/[slug]/ · search/
│        │  │  ├─ products/[slug]/
│        │  │  ├─ gifting/ · gifting/build/ · gifting/finder/
│        │  │  ├─ bag/ · checkout/ · orders/[number]/success/ · track/
│        │  │  ├─ login/ · register/ · forgot-password/ · reset-password/
│        │  │  ├─ account/ (orders, orders/[number], addresses, profile) · wishlist/
│        │  │  └─ about/ · contact/ · policies/[slug]/
│        │  └─ admin/               # own layout + sidebar; every page in section 3
│        ├─ components/
│        │  ├─ ui/                  # Button, Chip, Badge, Input, Select, Checkbox, Switch, Sheet, Drawer, Dialog, Toast, Skeleton, Accordion, Tabs (shadcn/ui primitives restyled to tokens)
│        │  ├─ brand/               # Ornament, Wordmark, HeartsBand, ScriptWord, ArchFrame, Placeholder
│        │  ├─ layout/              # AnnouncementBar, Header, MegaMenu, MobileMenu, SearchPanel, Footer, BagDrawer
│        │  ├─ product/             # ProductCard, ProductGrid, Gallery, BuyBox, VariantPicker, Personalise, DeliveryCheck, Reviews
│        │  ├─ home/                # one component per home section
│        │  ├─ gifting/             # BoxPicker, ItemPicker, WrapAndNote, BoxPreview, BundleGrid, GiftFinder
│        │  ├─ checkout/            # ContactCard, AddressCard, PaymentOptions, OrderSummary, MockPaymentDialog
│        │  ├─ order/               # OrderTimeline, OrderView
│        │  └─ admin/               # PageHead, DataTable, StatusPill, RupeeField, Toggle, ProductEditor, ImageUploader
│        └─ lib/
│           ├─ api.ts                # client fetch: x-bb-client header, 401 → refresh once → retry, typed errors
│           ├─ server.ts             # server-side fetch to API_URL with revalidate tags
│           ├─ cart.ts · session.ts · wishlist.ts · giftbox.ts · admin.ts   # zustand stores
│           ├─ payment.ts            # Razorpay loader + verify
│           ├─ motion.ts             # motion tokens + reusable variants
│           ├─ config.ts             # store facts: address, phone, socials, policy text (TODO(owner))
│           └─ types.ts
9. Data model (PostgreSQL 16 via Drizzle ORM)
All IDs are UUIDs, all money is integer paise, all timestamps are timestamptz. Migrations are generated with drizzle-kit and committed.
Table
Key columns
Notes
users
id, email (unique, lowercase), phone, name, password_hash, role (customer | admin | super_admin), status (active | disabled), permissions jsonb (string[]), cod_blocked bool, token_version int, last_login_at, created_at
One table for customers and staff. bcrypt cost 11.
addresses
id, user_id, name, phone, line1, line2, city, state, pincode, is_default
At most one default per user (partial unique index).
categories
id, name, slug (unique), sort, is_visible, hero_image

collections
id, title, slug, story, hero_image, sort, is_visible

collection_products
collection_id, product_id, sort

products
id, name, slug (unique), description, details, category_id, tags text[], images text[], status (active | draft | archived), is_new, is_featured, is_box_eligible, gift_item_category, personalisation jsonb (null or {maxLength, fonts[], label}), rating_avg, rating_count, created_at
Full-text search index on name + tags.
variants
id, product_id, name, sku (unique), price, mrp, stock (check ≥ 0), swatch_hex, image_index, is_active, sort
Removed variants are deactivated, never deleted (orders reference them).
wishlist_items
user_id, product_id, created_at
Composite primary key.
gift_boxes
id, name, capacity, price, image, sort, is_active
mini 3 / ₹149, classic 6 / ₹199, grand 9 / ₹299 seeded.
gift_wraps
id, name, hex, price, is_active
blush satin, ivory & gold, deep rose.
bundles
id, product_id (a normal product of type bundle), occasions text[], inside text
Ready-made bundles are products so stock and checkout just work.
coupons
id, code (unique, uppercase), type (flat | percent), value, max_discount, min_order, max_uses, used_count, first_order_only, starts_at, ends_at, is_active

settings
id = 1 (singleton), checkout jsonb (section 11), updated_at, updated_by
Cached 10 s in the API; cache cleared on save.
orders
id, number (unique, BB + sequence from 10001), user_id (nullable for guests), customer_name, email, phone, shipping_address jsonb, status, payment_method (online | cod), payment_status (pending | paid | failed | refunded), subtotal, coupon_code, coupon_discount, shipping_fee, gift_wrap_fee, gift_note, prepaid_discount, cod_fee, total, gateway_order_id, gateway_payment_id, courier, awb, expires_at, created_at
Totals are a frozen snapshot.
order_items
id, order_id, variant_id, product_name, variant_name, sku, image, unit_price, quantity, personalisation jsonb, gift_box_line_id
Snapshot of what was bought.
gift_box_lines
id, order_id, box_id, box_name, box_price, wrap_name, note_to, note_from, note_message, hide_prices, bundle_saving
One row per built box; its items are order_items pointing to it.
order_events
id, order_id, type, note, actor_id, created_at
Timeline for customers and admins.
reviews
id, product_id, user_id, order_item_id (verified purchase), rating 1–5, title, body, photos text[], status (pending | approved | hidden), reply, created_at
One review per order item.
payment_events
id, event_id (unique), type, payload jsonb, received_at
Webhook idempotency.
audit_logs
id, actor_id, actor_email, action, entity, entity_id, data jsonb, ip, created_at
Admin actions and sign-ins.
password_resets
id, user_id, token_hash, expires_at, used_at
Single-use, 30 min.
newsletter_signups
id, phone, source, created_at
"the bae list".
Sequences: order_number_seq starting at 10001.
10. API contract (Express 5, all under /api)
Every write request must send header x-bb-client: web (CSRF guard) except the Razorpay webhook. Every body is validated by a shared zod schema. Errors are JSON { error: { code, message, fields? } } with the right HTTP status. Lists accept page and limit (max 50).
Area
Method + path
Auth
Behaviour
Health
GET /health
none
{ ok: true }
Customer auth
POST /auth/register, /auth/login, /auth/refresh, /auth/logout; GET /auth/me; POST /auth/forgot, /auth/reset
none / customer
httpOnly cookies bb_at (15 min) and bb_rt (30 days, path /api/auth). Rate-limited. Login never reveals whether the email exists.
Catalogue
GET /catalog/categories, /catalog/collections, /catalog/collections/:slug, /catalog/home, /catalog/products (filters: category, collection, q, min, max, tag, inStock, sort, page), /catalog/products/:slug (with related and "complete the set"), /catalog/search/suggest?q=, /catalog/delivery-check?pincode=&value=, /catalog/variants?ids=
none
Cached with Cache-Control and Next revalidate tags. Delivery check returns ETA and the COD decision with its reason.
Reviews
GET /products/:id/reviews; POST /me/reviews
none / customer
Only for delivered order items not yet reviewed; new reviews are pending.
Gifting
GET /gifting/config (boxes, wraps, saving tiers, eligible items), /gifting/bundles?occasion=; POST /gifting/finder (answers → picks)
none

Checkout
POST /checkout/quote
optional customer
Body: items (variant IDs, qty, personalisation), giftBoxes, couponCode, pincode, phone, paymentMethod, giftWrap. Returns lines, problems (stock/price changes), breakdown, coupon result, COD decision, totals for online and COD, free-shipping remaining.
Orders
POST /orders
optional customer
Re-quotes on the server, reserves stock atomically, creates the order. COD → confirmed. Online → pending_payment + Razorpay order; returns payment (keyId, gatewayOrderId, amount, prefill) and an order access token.
Orders
GET /orders/:number?t= or ?phone=; POST /orders/:number/pay
token, phone or owner
View an order; restart payment for a pending order.
Payments
POST /payments/verify, /payments/failed; POST /payments/webhook (raw body, signature header); POST /payments/mock/pay (only when provider is mock)
none
Verify the HMAC signature, then mark paid idempotently.
Account
GET /me/orders; CRUD /me/addresses; GET/POST/DELETE /me/wishlist; PATCH /me/profile; POST /me/password
customer

Newsletter
POST /newsletter
none
Stores the WhatsApp number (consent text shown in the UI).
Admin auth
POST /admin/auth/login, /refresh, /logout, /logout-all; GET /admin/auth/me
admin
Cookies bb_admin_at / bb_admin_rt (12 h). Admin is re-read from the DB on every request; disabled or changed token_version is rejected.
Admin
GET /admin/dashboard
any admin

Admin orders
GET /admin/orders, /admin/orders/:id; PATCH /admin/orders/:id/status, /admin/orders/:id/cod-paid; POST /admin/orders/:id/notes
orders
Status transitions enforced (section 11).
Admin catalogue
CRUD /admin/products, /admin/categories, /admin/collections, /admin/gift-boxes, /admin/gift-wraps, /admin/bundles; POST /admin/media/sign (Cloudinary signed upload); GET/PATCH /admin/reviews
products
Product delete = archive.
Admin settings
GET/PUT /admin/settings/checkout
settings
Rejects turning off both payment methods; audits only changed keys.
Admin coupons
CRUD /admin/coupons
coupons

Admin customers
GET /admin/customers; PATCH /admin/customers/:id (codBlocked)
customers

Team
GET/POST /admin/team; PATCH/DELETE /admin/team/:id
super admin only
Enforces the 3-admin cap; returns { admins, limit, active, slotsLeft }.
Audit
GET /admin/audit
super admin only

11. Business rules
All pricing and eligibility logic lives in packages/shared/src/pricing.ts as pure functions with unit tests, so the web preview and the server agree exactly. The server always has the final word.
11.1 Admin-editable checkout settings (defaults)
Setting
Default
Meaning
onlinePaymentsEnabled
true
Razorpay available
codEnabled
true
COD available at all
codMinOrder / codMaxOrder
₹299 / ₹3,000
COD only inside this order value
codFee
₹39
Added to COD orders
codPincodeMode + codPincodes
all, []
all, allow (only these) or block (all except these); 110* matches a prefix
codFirstOrderAllowed
true
If false, a customer with no delivered order must prepay (matched by account and phone)
codBlockAfterRto
true
Anyone with an RTO order must prepay
prepaidDiscount
₹50
Taken off prepaid orders
shippingFee / freeShippingThreshold
₹79 / ₹799
Free shipping when the discounted subtotal reaches the threshold
giftWrapFee
₹49
Per order
giftBoxSavingTiers
8% at 4+ items, 12% at 6+
Applied to items inside a built box
paymentWindowMinutes
30
Unpaid online orders expire and release stock
At least one payment method must stay on.
11.2 Quote order of operations
1.  Resolve each line from the database (active product and variant, current price, stock). Report problems instead of silently changing the cart.
2.  Subtotal = Σ price × qty, plus built boxes (box price + items − tier saving).
3.  Coupon: check active, dates, uses left, minimum order, first-order rule; percent discounts respect maxDiscount.
4.  Shipping: free if subtotal − coupon ≥ threshold, else shippingFee.
5.  Gift wrap fee if chosen.
6.  Online total = that − prepaidDiscount. COD total = that + codFee.
7.  COD decision, checked in this order, returning the first reason: disabled → customer blocked → RTO history → first order → below minimum → above maximum → pincode missing → pincode not allowed → ok. Each reason has a friendly message shown at checkout.
11.3 Orders, stock and payments
• Stock is reserved in the same transaction that creates the order with a conditional update (stock >= qty). If any line fails, nothing is created and the shopper sees which item ran out.
• Online: order pending_payment, expires_at = now + window. A sweeper every 60 s cancels expired orders, marks the payment failed and restores stock.
• Payment confirmation (verify endpoint or webhook, whichever comes first) is idempotent: it only moves pending_payment → confirmed once; duplicate webhooks are ignored through payment_events.
• Status transitions (anything else is rejected):
pending_payment → confirmed (paid) | cancelled (expired or failed)
confirmed       → packed | cancelled
packed          → shipped (courier + AWB required) | cancelled
shipped         → delivered | rto
• Cancelled and RTO restock the items. Delivered COD orders become paid. RTO on a COD order marks the customer for the RTO rule.
• Coupon used_count increments only when an order is confirmed.
• Guests can view their order with the access token from checkout or with order number + phone.
11.4 Admin roles and the 3-admin cap
• Exactly one super_admin, created by db:seed from SUPER_ADMIN_EMAIL / SUPER_ADMIN_PASSWORD. The role can never be granted through the API.
• MAX_ACTIVE_ADMINS = 3. Creating or re-enabling an admin takes a Postgres advisory transaction lock, counts active admins, and refuses at 3. Disabling frees a slot.
• Only the super admin can call /admin/team/* and /admin/audit. Admins cannot see, edit or create other admins.
• Permissions: orders, products, settings, coupons, customers. The super admin implicitly has all. Every admin route checks its permission on the server.
• Disable, permission change or password reset increments token_version, which signs that admin out everywhere at once.
• Every admin sign-in and write is recorded in audit_logs with the changed fields.
12. Security, accessibility, performance and SEO
Security
• JWTs in httpOnly, SameSite=Lax, Secure (production) cookies only; never in localStorage. Separate secrets for access and refresh tokens; separate cookie names for admins.
• CSRF: the x-bb-client header on all writes plus SameSite cookies. CORS allows only WEB_ORIGIN.
• helmet, a strict Content Security Policy that allows checkout.razorpay.com and Cloudinary, rate limits on auth, checkout, newsletter and reviews.
• Razorpay: verify the payment signature with HMAC-SHA256 and a constant-time compare; verify the webhook on the raw body. The mock provider refuses to start when NODE_ENV=production.
• Passwords bcrypt (cost 11); a dummy hash on unknown emails to keep timing equal. Zod validation on every input; Drizzle parameterised queries only.
• Never trust client prices, totals or roles. Log errors without personal data.
Accessibility (WCAG 2.2 AA)
• Body text in ink or cocoa-700 only; rosegold and deeprose only for large text or decoration (contrast values in section 4.1).
• Every control reachable by keyboard with a visible focus ring; drawers, sheets and dialogs trap focus, restore it on close and close on Esc.
• Correct semantics: one h1 per page, role=radiogroup for payment and variants, aria-pressed for wishlist, aria-live for bag count, toasts and quote totals, labelled inputs with aria-invalid and error text.
• Touch targets at least 44 × 44 px. Images have alt text; decorative hearts are aria-hidden.
• Reduced motion respected everywhere (section 6.3).
Performance
• Server Components by default; client components only for interactive islands. Catalogue pages statically rendered and revalidated by tag when an admin saves.
• Targets on 4G mobile: LCP < 2.5 s, INP < 200 ms, CLS < 0.05, first-load JS under 180 KB for the home page.
• Images through Cloudinary with f_auto,q_auto and responsive sizes; the hero image is priority. Fonts self-hosted with font-display: swap and only the weights listed.
• Lazy-load below-the-fold sections and the Razorpay script (only on checkout).
SEO and sharing
• generateMetadata on every page, Open Graph images for products and collections, Product and BreadcrumbList JSON-LD with price in INR and availability, sitemap.ts, robots.ts, canonical URLs, en-IN language tag.
13. Build phases, acceptance criteria and definition of done
Build in this order. Stop after each phase, run everything, and report against its checklist before continuing.
Phase
Build
Done when
0. Foundation
Monorepo, TS configs, lint, Prettier, CI, docker-compose, env validation, @bb/shared with money, domain, schemas and pricing + unit tests
pnpm typecheck lint test pass; pricing tests cover every COD reason, coupons and shipping threshold
1. Design system
Tailwind tokens from tokens.css, fonts, components/ui, components/brand, layout (announcement bar, header, mega menu, mobile menu, search panel, footer, bag drawer), motion tokens, a hidden /styleguide page
/styleguide matches DesignSystem.html side by side; keyboard and reduced-motion checks pass
2. API core
DB schema + migrations + seed (super admin, settings, categories, 20+ realistic products with INR prices, coupon HELLOBAE, gift boxes and wraps), auth for customers and admins, catalogue routes
Seeded DB; API integration tests for auth and catalogue pass
3. Storefront browse
Home (all 14 sections), shop, category, collection, search + suggestions, product detail with gallery, variants, personalisation, delivery check, complete the set, related
Each page matches its desktop and mobile artboard; Lighthouse mobile ≥ 90 performance and ≥ 95 accessibility
4. Bag, checkout and payments
Cart store, bag drawer and page, quote endpoint, checkout page, order creation with stock reservation, Razorpay (and mock), verify + webhook, expiry sweeper, success page, track page
Playwright: prepaid order paid; COD order placed; COD blocked by each rule shows its reason; tampered signature rejected; duplicate webhook ignored; expired order restocks
5. Gifting Studio
Gift config, builder with live preview and tier savings, ready bundles, gift finder, box as one bag line, box details on the order
Playwright: build a classic box with 6 items, saving 12%, note and ribbon → pay → admin sees the box contents and note
6. Accounts
Register, login, forgot/reset password (email via Resend or similar), account orders and order detail, addresses, profile, wishlist sync, reviews (write from delivered items)
Guest wishlist merges on login; review appears after approval
7. Admin panel
Every admin page in section 3, Cloudinary uploads, permission-filtered sidebar, team with the 3-admin cap, audit log
Playwright: super admin creates 3 admins, the 4th is refused; an orders-only admin gets 403 on products and settings; turning COD off is reflected at checkout within 10 s; ship requires AWB
8. Polish and launch
Motion pass against section 6, empty/loading/error states everywhere, SEO, analytics events (view item, add to cart, begin checkout, purchase), README, deploy
Definition of done below
Definition of done (whole project)
[ ] No .js source files; tsc --noEmit passes in every package with strict settings.
[ ] Every screen matches its canvas artboard on desktop (1440) and mobile (390), checked side by side.
[ ] All flows work with real Razorpay test keys, including the webhook.
[ ] Every COD rule and setting is editable in the admin and changes checkout behaviour.
[ ] The 3-admin cap, permissions and audit log are enforced on the server and covered by tests.
[ ] Unit, API integration and Playwright end-to-end suites pass in CI.
[ ] Lighthouse mobile: performance ≥ 90, accessibility ≥ 95, SEO ≥ 95 on home, listing and product pages.
[ ] Reduced motion, keyboard-only and screen reader passes on home, product, gifting and checkout.
[ ] README.md explains setup, environment, Razorpay test → live, webhook URL, roles, deployment and the owner's pre-launch to-dos (policies with business address and grievance officer, GST invoices, real photos).