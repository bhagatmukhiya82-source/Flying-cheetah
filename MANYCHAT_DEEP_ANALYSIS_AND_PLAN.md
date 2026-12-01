# ManyChat Deep Analysis & Production Implementation Plan (`flying-cheetah`)

**Project**: Flying Cheetah — ManyChat-Inspired Instagram Automation Studio  
**Target URL Inspected**: `https://app.manychat.com/fb6030346/dashboard`  
**Target Codebase**: `c:\AUTOMATION BUSSNIESS\flying-cheetah` (deployed to `https://flying-cheetah.vercel.app`)  
**Target Infrastructure**: Supabase (`txqtkpxdyoatzdgkcsry`), n8n (`R0bBl2WdNu5o8kAS` on `http://127.0.0.1:5678`), Vercel Hobby  
**Document Purpose**: Requirement R1 deliverable (`M1_analysis_plan`) — complete platform analysis, UX/frontend architecture, Supabase data model & RPC design, Vercel Hobby API & n8n dual-mode integration, E2E verification & Playwright walkthrough plan, and execution roadmap prior to modifying production systems.

---

## Section 1: Honest Live Inspection & Documented ManyChat Platform Analysis

### 1.1 Directly Observed Facts (Live Inspection Attempt & Local Codebase)

In accordance with strict evidence integrity, direct observations from live tools are explicitly separated from documented platform behavior:

1. **Unauthenticated Inspection of `https://app.manychat.com/fb6030346/dashboard`**:
   - **`fetch` MCP**: Returned `<error>Page failed to be simplified from HTML</error>`.
   - **`puppeteer_navigate` + `puppeteer_evaluate`**: Navigating to `https://app.manychat.com/fb6030346/dashboard` redirected immediately to:
     - **Final URL**: `https://app.manychat.com/signin?return=%2Ffb6030346%2Fdashboard`
     - **Page Title**: `"Let's confirm you are human"`
     - **Page Text**: `"Let's confirm you are human\n\nComplete the security check before continuing. This step verifies that you are not a bot, which helps to protect your account and prevent spam.\n\nBegin\nSelect language..."`
     - **HTML Length**: `12379` bytes (AWS WAF bot/human verification interstitial; screenshot captured at `1280x800`).
   - **`fetch` on `https://support.manychat.com/hc/en-us/articles/...`**: Blocked at `robots.txt` with HTTP `403` (`When fetching robots.txt (https://support.manychat.com/robots.txt), received status 403`).
   - **Scope Boundary**: Authenticated internal DOM trees, internal React component hierarchies, exact pixel spacing, and live account metrics inside `/fb6030346/dashboard` were **not** directly observed and are never fabricated below.

2. **Directly Observed Target Repository State (`c:\AUTOMATION BUSSNIESS\flying-cheetah`)**:
   - `flying-cheetah/instagram-automation.html` (1,729 lines): Uses compiled `css/styles.min.css` (line 21), Google Fonts (`Inter`, `Outfit`, `Plus Jakarta Sans`, `Space Grotesk`), FontAwesome `6.4.0`, `js/supabase-client.js`, `js/auth.js`, `js/leads.js`, `js/fc-widgets.js`. Currently contains a marketing landing page and `#ig-live-n8n-sandbox` (lines 365–570), where `runIgHumanAutomation()` (lines 1653–1725) directly calls `buildLocalHumanFallback(payload)` at line 1676 without issuing a `fetch` to any backend or n8n webhook, and does **not** link to a dedicated Automation Studio page.
   - `flying-cheetah/api/`: Contains **8** non-underscore `.js` endpoints (`auth.js`, `borzo-dispatch.js`, `demos.js`, `fleet.js`, `health.js`, `leads.js`, `send-email.js`, `telemetry.js`) and **2** `_`-prefixed helpers (`_auth.js`, `_mailer.js`).
   - `flying-cheetah/package.json`: `"dependencies": {}` (strictly empty), `"devDependencies": { "tailwindcss": "^3.4.17" }`, `build:css` compiles `./css/input.css` -> `./css/styles.min.css`.
   - `n8n_instagram_human_automation_workflow.json` & live n8n (`http://127.0.0.1:5678`): Workflow `R0bBl2WdNu5o8kAS` (`Flying Cheetah - Human-Like Instagram DM & Reel Automation Engine`, 24 nodes, `active: true`, `POST /webhook/ig-human-automation`). Note: `http://localhost:5678` timed out on Windows IPv6 `::1`, whereas `http://127.0.0.1:5678` responded immediately (`{"status":"ok"}`).

---

### 1.2 Documented ManyChat Platform Specifications (22 Core Features)

All architectural behaviors below are grounded in ManyChat's indexed official Help Center documentation (`help.manychat.com` / `manychat.com/blog`, retrieved via `search_web`).

#### A. Workspace Shell
| # | Feature | Documented Specification | Inputs & Controls | Outputs & Error Behavior |
|---|---------|--------------------------|-------------------|--------------------------|
| **1** | **Workspace / Account Switcher** | Top-of-sidebar dropdown/popover switching between workspace accounts (`/fb<ID>/...`), linked to `My Profile > Accounts` hub with search, sort, pin, hide, and `+ Add New Account`. Each workspace owns isolated channels, contacts, flows, and billing tier. | Click workspace pill/avatar; search query; pin/hide toggle; switch account. | Switches active workspace context & updates connected channel badges. Expired IG token displays reconnect warning. |
| **2** | **Left Vertical Navigation Sidebar** | Persistent left rail anchoring primary modules: `Home` (`/dashboard`), `Contacts` (`/contacts`), `Automation` (`/cms`), `Live Chat` (`/chat`), `Broadcasting` (`/broadcasting`), `Analytics` (paid/beta), `Settings` (`/settings`), plus bottom `Help` and `My Profile`. Studio adaptation adds collapsible icon-rail (`240px` <-> `68px`) and mobile off-canvas drawer. | Click nav item; toggle rail collapse; open mobile drawer. | Switches main studio view while keeping workspace shell mounted; highlights active route; Pro-gated features show plan badge. |

#### B. Home Dashboard (`/dashboard`)
| # | Feature | Documented Specification | Inputs & Controls | Outputs & Error Behavior |
|---|---------|--------------------------|-------------------|--------------------------|
| **3** | **User Greeting & Connected Channels** | Personalized greeting (`Hello, <Name>!`) paired with Connected Channels status strip (Instagram Business/Creator, Facebook Messenger, WhatsApp, Telegram, SMS), handle, connection health, and Settings deep-link. | Page load; click channel pill/manage CTA. | Displays personalized greeting and live channel pills; missing IG `"Allow access to messages"` permission prompts reconnection banner. |
| **4** | **Insights & Contacts Summary** | Summarizes `Active Contacts`, `Net Contacts` (daily subscribed minus unsubscribed), and `Active & Inactive Contacts` over `Yesterday`, `Last 7 days`, or custom date ranges. | Date window selector (`7d`, `14d`, `30d`); channel filter. | Renders metric summary cards and time-series deltas; brand-new workspaces show zero-state setup guidance. |
| **5** | **Quick Automation Templates & Onboarding Checklist** | Goal-oriented Quick Automation starter cards (`Auto-DM links from comments`, `Generate leads with stories`, `Respond to all your DMs`) and interactive Onboarding Checklist (`Send affiliate product links`, `Grow followers from comments`, `Set up default reply`). | Click Quick Template card; check/launch checklist item. | Launches pre-populated creation wizard/flow and persists checklist completion progress. Missing IG professional link blocks activation. |
| **6** | **7-Day Analytics Carousel / Summary & Content Leaderboard** | Summary KPI cards (`Automations Running`, `Automation Sends`, `Contacts Captured` / `Leads Collected`, `Engagement winners` / `Top lead-collector` Content Leaderboard attributing conversions/clicks to specific Reels/Posts). **Explicit Distinction**: `"Time saved"` is a **derived/estimated metric** computed from `Automation Sends` volume (e.g., `~2 minutes saved per automated DM reply`), not a raw native ManyChat API field. | Period selector (`Last 7 days`); carousel prev/next; post drill-down. | Renders 7-day metric cards with derived `Time saved` formula disclosure and Content Leaderboard rankings; zero traffic shows onboarding CTA. |

#### C. Automation Manager (`/cms`)
| # | Feature | Documented Specification | Inputs & Controls | Outputs & Error Behavior |
|---|---------|--------------------------|-------------------|--------------------------|
| **7** | **Sub-Navigation Tabs** | Divides Automation Manager into `My Automations` (custom flows + folders), `Basic` (`Default Reply`, `Welcome Message`, `Conversation Starters`, `Main Menu`), `Keywords`, `Sequences` (drip campaigns), and `Rules`. | Click sub-tab (`My Automations`, `Basic`, `Sequences`, etc.). | Switches manager sub-view in-place; unsaved flow edits display a yellow unpublished indicator dot. |
| **8** | **`+ New Automation` Creation Flow** | Primary CTA opens Quick Automation template picker modal with a `Start From Scratch` button in the upper-right; scratch mode opens Flow Builder with `+ New Trigger` selector (`Instagram` channel triggers). | Click `+ New Automation` -> choose template OR `Start From Scratch`. | Creates draft automation and opens trigger + DM flow editor. Incomplete trigger or empty message node blocks publishing (`LIVE`). |
| **9** | **Search, Trigger Filters, Folders & View Toggle** | Text search (automation name / keyword), Trigger type dropdown, Trigger state filter (`Active` / `Disabled` / `Paused`), folder tree (`All`, `Reels & Comments`, `Stories`, `DM Funnels`, `Trash` recovery), and List/Grid view toggle. | Search text; trigger/status select; folder filter; Grid/List toggle. | Filters automations dynamically and groups by folder; zero matches displays `"No automations match"` empty state with `"Clear filters"` action. |
| **10** | **Automations Table & Row Actions** | Columns: Status toggle (`LIVE` / `STOPPED` + yellow unpublished dot), Automation Name, Trigger summary (Post/Reel comment, Story reply, DM keyword), `Runs`, `CTR` (%), `Modified` timestamp, and row actions (`Edit`, `Rename`, `Duplicate`, `Move to`, `Flow Converter`, `Delete` to Trash). | Toggle status; click row to edit; open row menu (`Duplicate`, `Move`, `Delete`). | Persists status toggle immediately, clones flow into same folder, moves to folder, or soft-deletes to `Trash`. Conflicting active keywords warn operator. |

#### D. Basic Automations
| # | Feature | Documented Specification | Inputs & Controls | Outputs & Error Behavior |
|---|---------|--------------------------|-------------------|--------------------------|
| **11** | **Default Reply** | Fallback flow triggered when an incoming DM matches no active keyword, quick reply, or sequence step. Supports cooldown frequency (`Once per 24h` / `Every time`) and excludes Story replies. | Enable toggle; cooldown cap; linked fallback flow. | Responds to unmatched DMs or routes to human Live Chat; if disabled, unmatched DMs wait in Inbox. |
| **12** | **Conversation Starters (Ice Breakers)** | Up to **4** tappable prompt buttons shown in Instagram DM **only on first-time empty threads** (no prior chat history). | Up to 4 question labels + linked flow IDs. | Renders native IG ice-breaker chips on empty threads; >4 starters rejected by Meta IG API. |
| **13** | **Main Menu (Persistent Menu)** | Persistent hamburger menu (`≡`) inside the IG DM thread header supporting up to **3** items (Free) or **20** items (Pro), linking to flows or external URLs. | Menu item label + action (`Open Flow` / `Open URL`). | Persists across ongoing DM conversations; exceeding plan limit blocks save until upgraded/trimmed. |

#### E. Instagram Triggers
| # | Feature | Documented Specification | Inputs & Controls | Outputs & Error Behavior |
|---|---------|--------------------------|-------------------|--------------------------|
| **14** | **Post or Reel Comment (Comment-to-DM)** | Scope: `Specific post/reel`, `All posts/reels`, or `Next post/reel`. Keyword rules: `Any comment`, `Include specific words`, `Exclude specific words`. Supports **3–5+ randomized Public Reply variations** + 1 **Private Reply (DM)**. | Post scope; include/exclude words; public reply variations[]; DM flow. | Posts 1 randomized public comment reply and sends 1 opening Private Reply DM. Triggers **only on user's first comment** per post; paced at Meta's ~750 Private Replies/hr cap. |
| **15** | **Story Reply** | Triggers on text or emoji reaction reply to an IG Story (`All stories` or `Specific story` posted within last 24h). | Story scope (`all`/`specific`); optional keyword match. | Launches DM flow and opens the 24-hour Meta messaging window. Story "Likes" do **not** trigger; specific stories expire after 24h. |
| **16** | **Story Mention** | Fires when a public IG account `@mentions` your handle in their Story. | `@mention` webhook event. | Sends automated gratitude / UGC reward DM (e.g., ₹300 voucher). Private accounts do **not** emit webhooks per Meta privacy rules. |
| **17** | **DM Keywords (`Incoming Message`)** | Case-insensitive keyword matching (`"GUIDE"` == `"guide"`) with 4 operators: `Message is`, `Message contains`, `Message contains whole word` (recommended for short words), `Message begins with`. | Keyword list; match operator; priority/flow link. | Triggers attached DM flow immediately. Short `contains` tokens (`"hi"`) false-match substrings (`"within"`). |
| **18** | **Live Comments & Instagram Ads** | `Live Comments` triggers during active IG Live broadcasts (`Any`, `is`, `contains`, `contains_whole_word`, `begins_with`); `IG Ads` triggers from Click-to-IG-Direct Meta Ads referral payloads. | Live comment event or Meta Ad referral JSON. | Sends immediate DM flow while live or on ad tap; Live Comments fire only during active broadcast. |

#### F. Flow Builder, Sequences & Analytics
| # | Feature | Documented Specification | Inputs & Controls | Outputs & Error Behavior |
|---|---------|--------------------------|-------------------|--------------------------|
| **19** | **Message Blocks & IG Element Limits** | **Send Message** block limits: Text up to **1,000 chars** (without buttons) or **640 chars** (with buttons); up to **3 Buttons** per text/card (`<= 20` char labels); up to **11 Quick Replies** (`<= 20` char labels, disappear after tap); **Gallery/Carousel** up to **10 cards** (`~80` char title/subtitle, 3 buttons/card). | Message copy, media URL, buttons, quick replies, gallery cards. | Renders native IG DM bubbles/cards and wraps button URLs for `CTR` click tracking. Exceeding char/count limits blocks publish with red highlight. |
| **20** | **Smart Delay, Actions, Conditions & User Input** | **Smart Delay** (`minutes`/`hours`/`days`/date); **Actions** (Add/remove `Tags`, set `Custom User Fields`, subscribe/unsubscribe `Sequence`, `External Request` HTTP POST with **10s hard timeout**); **Conditions** (`Tag`, `Custom Field`, `Sequence`, or **Follows your account** Follow Gate); **User Input** (`Email`/`Phone`/`Text` validation + 1-tap IG profile autofill). | Delay interval; action mutations; branch predicates; input validation type. | Branches flow execution, segments CRM contacts, calls external webhooks (`200 OK` < 10s), captures leads. Webhook > 10s fails (`Response is null`). |
| **21** | **Sequences (Drip Campaigns)** | Managed under `Automation > Sequences`. Ordered multi-step follow-up messages with per-step `LIVE`/`STOPPED` toggles and timezone-aware delays, subscribed manually or via Tag/Flow Action. | Sequence steps `[delay, message/flow, enabled]`; subscription trigger. | Dispatches scheduled follow-up messages. Steps firing >24h after user's last DM interaction are blocked by Meta's **24-hour messaging window** unless user re-engages or falls back to Email/SMS. |
| **22** | **Analytics & Conversion Attribution** | Tracks `Runs`, `Automation Sends`, `CTR` (tracked button/link clicks / opens), `Contacts Captured` (`Leads Collected`), `Content Leaderboard` (`Engagement winners` / `Top lead-collector`), and derived `Time Saved`. | Run events, tracked button clicks, User Input lead captures. | Updates Automation Table (`Runs`, `CTR`, `Modified`) and Home 7-day summary cards. Plain untracked URLs in body text do not increment `CTR`. |

---

### 1.3 Documented Edge Cases & Meta/Instagram API Constraints (All 13 Cases)

| # | Area | Condition / Edge Case | Verified / Documented System Behavior & Studio Design Guardrail |
|---|------|-----------------------|-----------------------------------------------------------------|
| **1** | Live Access | Unauthenticated `GET https://app.manychat.com/fb6030346/dashboard` | Redirects to `/signin?return=%2Ffb6030346%2Fdashboard` behind AWS WAF CAPTCHA; `support.manychat.com/robots.txt` returns 403. |
| **2** | Comment-to-DM | Same user posts a 2nd comment on the same Post/Reel | Meta Graph API fires Comment-to-DM **only on the user's first comment** per post/reel; duplicates do not re-trigger. |
| **3** | Opening Private Reply | First DM from Comment trigger includes Smart Delay, User Input, or multiple bubbles | Blocked by Meta/ManyChat validation; opening Private Reply must be a single valid message/button block until user replies/taps to open the 24h chat window. |
| **4** | Viral Comment Spike | >750 comments/hour on a viral Reel | Meta enforces ~750 Private Reply requests/hour; excess comment events queue and pace across rolling hourly windows. |
| **5** | Public Comment Spam | Single identical public comment reply posted across hundreds of comments | Triggers Instagram anti-spam throttling; Studio requires/encourages **3–5+ randomized public reply variations** (matching n8n `ig-node-agent-reel-07`'s 12x rotator). |
| **6** | Story Reply | Viewer taps Story "Like" (heart) or Story is >24h old | Story Likes do **not** fire Story Reply triggers; specific stories expire after 24h. |
| **7** | Story Mention | Private IG account `@mentions` your brand in their Story | Webhook does not fire due to Meta privacy protections on private accounts. |
| **8** | DM Keywords | Short keyword `"hi"` with `contains` operator vs `"This is high"` | `contains` matches substrings; Studio defaults short tokens to `contains_whole_word` or `is` (always case-insensitive) and warns on ambiguous overlap. |
| **9** | Sequences & 24h Window | Drip step scheduled >24 hours after user's last DM interaction | Meta 24-hour messaging window blocks IG DM delivery; Studio flags `>24h` sequence steps with an explicit warning badge & Email/WhatsApp fallback option. |
| **10** | Drafts & Publishing | Flow edited while `LIVE` with missing URL or invalid block | Shows amber `"Unpublished changes"` dot; clicking `Publish` / `Set Live` highlights offending node and prevents corrupt overwrite. |
| **11** | External Request Timeout | Downstream webhook (e.g., n8n AI pipeline) takes >10 seconds | ManyChat `External Request` aborts at **10s hard timeout** (`Response is null`). Server proxy `/api/ig-studio?action=trigger` enforces `8.5s–9.5s` timeout + deterministic fallback so UI/flows never hang. |
| **12** | Meta Element Limits | Button label >20 chars, >3 buttons/card, text+buttons >640 chars, text-only >1000 chars, >11 Quick Replies | Enforced live in Studio Flow Builder client & `/api/ig-studio` server validation before persisting `LIVE` flows. |
| **13** | Follow Gate Loop | Non-follower triggers comment -> receives Follow Gate prompt -> follows -> taps `"I'm Following"` | Routes back to Condition (`is_follower === true`); unlocks gated link/perk only once verified. |

---

## Section 2: UX & Frontend Architecture (`instagram-automation.html` & `instagram-studio.html`)

### 2.1 Upgrades to `flying-cheetah/instagram-automation.html`

`flying-cheetah/instagram-automation.html` (1,729 lines) stays as the high-converting public overview & interactive sandbox entry page, upgraded cleanly at four exact points:

1. **Products & Automations Mega-Menu (`lines 157–163`)**:
   - Inside `#fcProductsMenu`'s `AUTOMATIONS` list (currently `store-automation.html`, `instagram-automation.html`, `whatsapp-automation.html`, `ctwa-automation.html`, `ai-voice-agents.html`), add:
     ```html
     <li><a href="instagram-studio.html" class="hover:text-pink-700 transition flex items-center justify-between"><span>Instagram Automation Studio</span><span class="text-[10px] font-bold px-1.5 py-0.5 rounded bg-pink-100 text-pink-700">STUDIO</span></a></li>
     ```
2. **Hero CTA Bar (`lines 227–234`)**:
   - Preserve `Book Free Live Demo` (`openAuditModal('Instagram DM Automation')`, line 228) and `Chat on WhatsApp` (line 231) so `e2e_automation_cdp.js` `T1.content_and_depth` (`auditCtaCount >= 1`) and `T4.audit_modal_flow` remain green, and add a high-visibility Studio link CTA:
     ```html
     <a href="instagram-studio.html" class="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-4 rounded-xl border border-pink-300 bg-pink-50 hover:bg-pink-100 text-pink-800 font-bold text-sm transition">
         <i class="fa-solid fa-layer-group" aria-hidden="true"></i>
         <span>Open IG Automation Studio</span>
     </a>
     ```
   - **Trap Avoidance**: Button text strictly avoids `auth.js:3887-3937` `setupTrialClickInterceptors()` phrases (`"Start for Free"`, `"Get Started Free"`, etc.).
3. **`#ig-live-n8n-sandbox` Header Action Bar (`lines 380–385`)**:
   - Add an adjacent secondary action link beside `Deploy Custom Instagram Workflow ↗`:
     ```html
     <a href="instagram-studio.html" class="px-4 py-2.5 rounded-xl bg-pink-700 hover:bg-pink-800 text-xs font-bold text-white flex items-center gap-2 transition shadow-sm">
         <i class="fa-solid fa-sliders" aria-hidden="true"></i>
         <span>Open ManyChat-Style IG Studio ↗</span>
     </a>
     ```
4. **`runIgHumanAutomation()` Live Backend Wiring (`lines 1653–1725`)**:
   - Replace the static `let data = buildLocalHumanFallback(payload);` call at line 1676 with an asynchronous call to `POST /api/ig-studio?action=trigger`:
     - Sends `{ trigger_type: channel, username, name: fullName, is_follower: isFollower, text, source: 'landing_sandbox' }` with an `AbortController` timeout (`8000ms`).
     - When `/api/ig-studio?action=trigger` succeeds (whether backed by live `N8N_IG_WEBHOOK_URL` or server-side human simulator + Supabase `fc_ig_record_run`), renders `res.response` and updates `#igTelStatusBadge` (`● n8n LIVE` vs `● STUDIO API + SUPABASE SYNCED`) and `#igTelSupabase` with the real `run.id` / `supabase_lead_uuid`.
     - If offline/network-unreachable (e.g., static `file://` preview), catches cleanly and falls back to `buildLocalHumanFallback(payload)` without throwing console errors (`T1.runtime_and_network` compliant).

---

### 2.2 Dedicated Studio Architecture: `instagram-studio.html` & `js/instagram-studio.js`

#### File & Asset Dependencies
- **HTML**: `c:\AUTOMATION BUSSNIESS\flying-cheetah\instagram-studio.html` (served cleanly at `/instagram-studio` via `vercel.json` `cleanUrls: true`).
- **Controller JS**: `c:\AUTOMATION BUSSNIESS\flying-cheetah\js\instagram-studio.js` (vanilla ES6 IIFE exposing `window.FC_IG_STUDIO` for deterministic E2E inspection).
- **Stylesheet**: `<link rel="stylesheet" href="css/styles.min.css">` (zero `cdn.tailwindcss.com`!), compiled via `npm run build:css` from `tailwind.config.js` (`content: ['./*.html', './js/**/*.js']` already scans both files) + `css/input.css`, plus `css/fx.css`, `css/mobile-app.css`, Google Fonts (`Inter`, `Outfit`, `Plus Jakarta Sans`, `Space Grotesk`), and FontAwesome `6.4.0`.
- **Shared Runtime Scripts**: `@supabase/supabase-js@2` CDN, `js/supabase-client.js` (`window.FC_BACKEND`), `js/auth.js` (`window.FC_AUTH`), `js/leads.js` (`window.FC_LEADS`), `js/fc-widgets.js` (`window.FC_WIDGETS`, `window.fcToast`), `js/instagram-studio.js`.
- **Auth & Access Policy**: Unlike `admin.html` (`#authGuardOverlay` hard lockout), `instagram-studio.html` is **publicly interactive** (required for R2/R4 user and automated E2E workflows) and integrates `.fc-auth-slot` + `window.FC_AUTH?.getUser()` / `fc:auth-state-changed` to personalize the greeting (`Hello, <First Name>!` or `Hello, Creator!` when guest) and display signed-in workspace status.

#### Visual System & `flying-cheetah` Token Mapping
- **Light-First Workspace (`T2.pure_white_compliance` + `ui-ux-pro-max`)**:
  - Canvas: `bg-slate-50` (`#F8FAFC`)
  - Cards / Sidebar / Modals / Table: `bg-white` (`#FFFFFF`) with `border border-slate-200` (`#E2E8F0` / `pastelBorder`)
  - Primary Typography: `text-bikDark` (`#121624`) / `text-slate-900`, Secondary: `text-slateText` (`#4E5A71`) / `text-slate-600` (>= 4.5:1 WCAG AA contrast)
  - Primary Action CTA: `bg-pink-700 hover:bg-pink-800 text-white` (`#BE185D`) and `bg-blue-700 hover:bg-blue-800 text-white` (`metaBlue` family) with `focus-visible:ring-2 focus-visible:ring-bikOrange focus-visible:ring-offset-2`
  - Semantic Badges:
    - `LIVE`: `bg-emerald-50 text-emerald-700 border-emerald-200` + `#10B981` dot
    - `STOPPED`: `bg-slate-100 text-slate-600 border-slate-200`
    - `UNPUBLISHED`: `bg-amber-50 text-amber-700 border-amber-200` (amber dot)
    - `DELETE / ERROR`: `bg-rose-50 text-rose-700 border-rose-200`
  - **KPI Numerals (`fc-widgets.js:583` Guardrail)**: `fc-widgets.js:583` executes `document.querySelectorAll('main .font-display, main .font-black')`, which matches **all** descendants of `<main>` carrying `.font-display` or `.font-black` (not only top-level or bare elements). Therefore, **avoid both `font-display` and `font-black` completely** on dynamic KPI numerals and their ancestor wrappers inside `<main>`, using `font-mono tabular-nums font-bold` instead so `initStudioMotionAndCounters()` never overwrites dynamically updated Supabase numbers.

#### Studio Surfaces & Component Breakdown

1. **Shell: Top Context Header + Collapsible Left Vertical Sidebar + Workspace Switcher**:
   - **Skip Link**: `<a href="#main-content" class="sr-only focus:not-sr-only ...">Skip to studio workspace</a>`.
   - **Top Header (`<header>` + semantic `<main>` + single `<h1>`)**:
     - Left: Mobile sidebar drawer toggle (`44x44px`, `lg:hidden`), Flying Cheetah brand link (`index.html`), and breadcrumb (`Instagram Automation Studio` + `Overview` link back to `instagram-automation.html`).
     - Right: Live IG connection pill (`@flyingcheetah.labs • IG Connected`), primary `+ New Automation` CTA, `.fc-auth-slot`, `Book Audit` (`openAuditModal('Instagram Automation Studio')`), and mobile menu `#fcMobileMenuBtn` (`hidden sm:inline-flex` rules respected for public CTA).
   - **Offline / Static-Host Guard**: When `instagram-studio.html` is opened directly via `file://` or a static file server without `/api/ig-studio` mounted (detected via `window.location.protocol === 'file:'` or explicit `window.__FC_STATIC_PREVIEW__` / non-API static mode check), `js/instagram-studio.js` renders pre-seeded demo workspace state cleanly without issuing failing `404` API fetches, keeping browser console/network errors at zero. Under Vercel dev/prod (`https:` / `vercel dev`), it boots live via `GET /api/ig-studio?action=bootstrap`.
   - **Left Vertical Sidebar (`<aside id="studioSidebar">`)**:
     - Desktop: Expandable (`w-60` / `240px`) <-> Collapsed Icon-Rail (`w-[68px]` with centered icons, `aria-label`, and tooltips) controlled by `#btnToggleSidebar` (`aria-expanded`).
     - Mobile (`<1024px`): Off-canvas slide-over drawer with dark backdrop (`bg-slate-900/40`), `Esc` close, and `pb-24 md:pb-8` bottom padding on `<main>` so `#fcMobileBottomNav` (`fc-widgets.js:58-115`) never overlaps bottom controls.
     - **Workspace Switcher (Top of Sidebar)**: Button showing workspace avatar, name (`Flying Cheetah Labs`), `@flyingcheetah.labs`, `PRO` pill, and channel dots (IG, WA). Clicking opens a popover listing workspaces from `ig_workspaces`, search filter, and active selection state.
     - **Primary Nav Items**: `Home` (`dashboard`), `Automations` (`automations`), `Sequences` (`sequences`), `Basic` (`basic`), `Analytics` (`analytics`), plus bottom `Overview Page` (`instagram-automation.html`) & `Book Audit` (`openAuditModal`).

2. **Surface A: Home Dashboard View (`#view-home`)**:
   - **Greeting & Connected Channels Bar**: `Hello, <Name>!` + channel status pills (`Instagram Business @flyingcheetah.labs — Active`, `n8n Engine R0bBl2WdNu5o8kAS — Ready`, `WhatsApp Bridge — Connected`).
   - **Contacts & Execution Summary Strip** (all metrics rendered in `font-mono tabular-nums`):
     - `Active Contacts` (`workspace.contacts_count`), `Net 7d Growth` (`+workspace.net_contacts_7d`), `Live Automations` (count of `status === 'LIVE'`), `Total Runs` (sum of `runs`).
   - **Quick Automation Templates (3-Card Grid)**:
     1. `Auto-DM links from comments` (`reel_comment`)
     2. `Generate leads with stories` (`story_reply`)
     3. `Respond to all your DMs` (`dm_keyword`)
     - Each card shows trigger icon, 1-line outcome summary, and `Use Template` button that opens the `+ New Automation` flow pre-populated with that template from `ig_templates`.
   - **Persistent Onboarding Checklist**:
     - Interactive progress bar (`X / 3 completed`) + 3 persisted checklist items (`Send affiliate product links`, `Grow followers from comments`, `Set up default reply`), each with checkbox toggle (`PATCH /api/ig-studio?action=checklist`) and `Launch` action opening the matching template.
   - **7-Day Analytics Carousel / Summary & Inline SVG Chart**:
     - Crisp inline 7-day analytics trend `<svg role="img" aria-label="7-day Instagram automation runs and leads chart">` (`>= 60x40px`, e.g., `320x96`, with `<title>`) visualizing daily runs vs. leads collected.
     - Responsive 4-card grid (with mobile prev/next carousel controls):
       1. `Engagement winners` — top Reel/Post automation by `Runs` & engagement.
       2. `Time saved` — derived estimate (`total_runs * 2 min`, explicitly labeled `"Est. 2m saved per automated DM"`).
       3. `Leads collected` — sum of `leads_collected` across `ig_automations` / 7d `ig_automation_runs`.
       4. `Top lead-collector` — highest-converting automation + `CTR %` + recent run attribution.

3. **Surface B: Automation Manager View (`#view-automations`)**:
   - **Sub-Navigation Tabs** (`role="tablist"` with `>= 2` `[role="tab"]`, `aria-selected`, `aria-controls` per `T3.a11y_and_contrast`):
     - `My Automations` (`my_automation`)
     - `Basic` (`basic`: `Default Reply`, `Conversation Starters` [max 4 visual slots + validation], `Main Menu` [3 Free / 20 Pro indicator])
     - `Sequences` (`sequence`: drip steps with delay badges, 24h Meta window warning pill, and per-step toggle)
   - **Toolbar Controls**:
     - Search input (`<label for="studioSearchInput">`, filters by automation name or trigger keywords)
     - Trigger filter `<select id="studioTriggerFilter">` (`All Triggers`, `Reel Comment`, `Post Comment`, `Story Reply`, `Story Mention`, `DM Keyword`)
     - Status filter `<select id="studioStatusFilter">` (`All Statuses`, `LIVE`, `STOPPED`)
     - Folder chips (`All`, `Reels & Comments`, `Stories`, `DM Funnels`, `Basic`, `Sequences`, `Trash`)
     - View mode toggle (`List View` / `Grid View`)
     - Primary CTA: `+ New Automation` button (`id="btnNewAutomation"`)
   - **Automations Table (`overflow-x-auto`) & Grid Cards**:
     - Columns:
       1. **Status Toggle**: Accessible pill switch (`LIVE` emerald / `STOPPED` slate, `aria-pressed`, `aria-busy` while saving via `PATCH /api/ig-studio?action=update`) + optional amber dot (`has_unpublished_changes`).
       2. **Automation Name**: Title, folder pill, last action snippet.
       3. **Trigger Details**: Icon + channel label (`Reel Comment`, `Story Reply`, `DM Keyword`, etc.) + scope (`All Reels` / `Specific Reel`) + keyword chips (`"PRICE"`, `"LINK"`, `"VIP"`).
       4. **`Runs`**: `font-mono tabular-nums` integer.
       5. **`CTR`**: `font-mono tabular-nums` percentage (`clicks / runs * 100`, e.g., `24.5%`).
       6. **`Modified`**: Relative time (`"2m ago"`) with full ISO timestamp `title` attribute.
       7. **Actions**: `Edit`, `Test Run` (opens live trigger modal calling `POST /api/ig-studio?action=trigger`), `Duplicate`, `Move Folder`, `Delete` (soft-moves to `Trash`; permanent delete inside `Trash`).
   - **`+ New Automation` Modal & Flow Builder Drawer**:
     - **Step 1 (Mode)**: Pick from `ig_templates` OR click `Start From Scratch`.
     - **Step 2 (Trigger Configuration)**: Select `trigger_type`, post/story scope (`all`/`specific`/`next`), keyword match operator (`contains_whole_word`, `is`, `contains`, `begins_with`), keywords list, and **Public Comment Reply Variations** (for `reel_comment`/`post_comment`, supporting 3–5 randomized variations with spam-protection helper note).
     - **Step 3 (Flow Builder & Meta Validator)**:
       - Opening DM text (`maxlength` + live counter enforcing **640 chars** when buttons > 0, **1,000 chars** when buttons == 0).
       - Buttons builder (`<= 3` buttons, `<= 20` char label, URL / tracked action).
       - Quick Replies (`<= 11` chips, `<= 20` char label).
       - Follow Gate toggle (`Check if user follows @flyingcheetah.labs` before link unlock), Tag/Sequence assignment, and Sequence delay step builder (`minutes`/`hours`/`days` with Meta 24h window validator).
       - `Save Draft` (`STOPPED`) or `Publish Live` (`LIVE`).
   - **Live Trigger Simulator Drawer (`#triggerTestModal`)**:
     - Allows testing any automation with custom `@username`, sample comment/DM text, and `is_follower` toggle -> calls `POST /api/ig-studio?action=trigger` -> displays real n8n/API execution payload, public reply, 2-bubble DM preview, interactive card with tracked click button (`POST /api/ig-studio?action=click` incrementing `CTR`), and increments `Runs` / `Leads Collected` live in the Automations Table and Home Dashboard!

#### Contract & Static Invariant Guardrails
| Contract / Test | Requirement | How Studio Complies |
|-----------------|-------------|---------------------|
| `auth.js:3887-3937` | `setupTrialClickInterceptors()` hijacks buttons named `"Start for Free"`, `"Get Started Free"`, etc. | Use `"Open IG Automation Studio"`, `"+ New Automation"`, `"Start From Scratch"`, `"Use Template"`, `"Publish Live"`. |
| `fc-widgets.js:583-590` | `document.querySelectorAll('main .font-display, main .font-black')` matches **all** descendants of `<main>` with `.font-display` or `.font-black` | Avoid **both** `font-display` and `font-black` completely on dynamic KPI numerals and their wrappers inside `<main>`; use `font-mono tabular-nums font-bold`. |
| Studio Verification Split (`e2e_automation_cdp.js` vs `tests/e2e/ig_studio/`) | `e2e_automation_cdp.js` (`lines 24–32`) enforces a 7-page `TARGET_PAGES` allowlist and marketing-page contracts (`<header> nav` + `.dropdown-parent > button`, `>=800` words, `>=1` `<img>`, `>=60x40` `<svg role="img">`, mobile-visible `openAuditModal`, `>=3` sibling `TARGET_PAGES` links, zero `>=400` responses from `startStaticServer()`) | `e2e_automation_cdp.js` verifies `instagram-automation.html`; `tests/e2e/ig_studio/` Playwright suite verifies `instagram-studio.html` (which still includes `<header>`, `<main>`, `<h1>`, `>=60x40` `<svg role="img">` 7-day chart, light-first `#FFFFFF`/`#F8FAFC` surfaces, WCAG AA contrast, explicit `type` on `<button>`, `<label>` on inputs, `[role="tablist"]` ARIA, and offline/static-host guard). |
| `helpers.js` (`F20.3`) | `Object.keys(helpers).length === 29` | Do **not** add or remove exports in `tests/e2e/helpers.js`. Place IG studio tests in `tests/e2e/ig_studio/`. |
| `sitemap.xml` (`F16.5`) | Every `<loc>` in `sitemap.xml` must exist as `.html` on disk | Add `/instagram-studio` to `sitemap.xml` **only** alongside creating `flying-cheetah/instagram-studio.html`. |
| `package.json` (`F20.2`) | `"dependencies": {}` must remain strictly empty | Zero runtime npm dependencies; Playwright/test tooling only in `devDependencies` or isolated runner. |

---

## Section 3: Supabase (`txqtkpxdyoatzdgkcsry`) Relational Data Model, RLS & `fc_ig_*` RPC Architecture

### 3.1 Relational Schema (`public`)

All 5 tables align 1:1 with `PROJECT.md § Interface Contracts`:

```sql
-- 1. Workspaces
CREATE TABLE IF NOT EXISTS public.ig_workspaces (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    slug text NOT NULL UNIQUE,
    name text NOT NULL,
    ig_handle text NOT NULL,
    plan_tier text NOT NULL DEFAULT 'PRO' CHECK (plan_tier IN ('FREE', 'PRO')),
    channels jsonb NOT NULL DEFAULT '{"instagram": true, "whatsapp": true, "messenger": false}'::jsonb,
    contacts_count integer NOT NULL DEFAULT 0 CHECK (contacts_count >= 0),
    net_contacts_7d integer NOT NULL DEFAULT 0,
    owner_user_id uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Automations (My Automations, Basic, Sequences)
CREATE TABLE IF NOT EXISTS public.ig_automations (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    workspace_id uuid NOT NULL REFERENCES public.ig_workspaces(id) ON DELETE CASCADE,
    name text NOT NULL CHECK (char_length(trim(name)) BETWEEN 1 AND 120),
    category text NOT NULL DEFAULT 'my_automation'
        CHECK (category IN ('my_automation', 'basic', 'sequence')),
    folder text NOT NULL DEFAULT 'Reels & Comments'
        CHECK (folder IN ('Reels & Comments', 'Stories', 'DM Funnels', 'Basic', 'Sequences', 'Trash')),
    status text NOT NULL DEFAULT 'STOPPED' CHECK (status IN ('LIVE', 'STOPPED')),
    has_unpublished_changes boolean NOT NULL DEFAULT false,
    trigger_type text NOT NULL CHECK (trigger_type IN (
        'reel_comment', 'post_comment', 'story_reply', 'story_mention',
        'dm_keyword', 'default_reply', 'conversation_starter', 'main_menu', 'sequence'
    )),
    trigger_config jsonb NOT NULL DEFAULT '{}'::jsonb,
    flow_steps jsonb NOT NULL DEFAULT '[]'::jsonb,
    runs integer NOT NULL DEFAULT 0 CHECK (runs >= 0),
    clicks integer NOT NULL DEFAULT 0 CHECK (clicks >= 0),
    ctr numeric(5,2) NOT NULL DEFAULT 0.00 CHECK (ctr >= 0 AND ctr <= 100),
    leads_collected integer NOT NULL DEFAULT 0 CHECK (leads_collected >= 0),
    modified_at timestamptz NOT NULL DEFAULT now(),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ig_automations_workspace_cat
    ON public.ig_automations (workspace_id, category, status, modified_at DESC);
CREATE INDEX IF NOT EXISTS idx_ig_automations_folder
    ON public.ig_automations (workspace_id, folder);

-- 3. Execution Runs & Telemetry Log
CREATE TABLE IF NOT EXISTS public.ig_automation_runs (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    automation_id uuid NULL REFERENCES public.ig_automations(id) ON DELETE SET NULL,
    workspace_id uuid NOT NULL REFERENCES public.ig_workspaces(id) ON DELETE CASCADE,
    trigger_channel text NOT NULL,
    ig_username text NOT NULL DEFAULT '@guest',
    input_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
    response_payload jsonb NOT NULL DEFAULT '{}'::jsonb,
    n8n_workflow_id text NOT NULL DEFAULT 'R0bBl2WdNu5o8kAS',
    n8n_execution_status text NOT NULL DEFAULT 'fallback'
        CHECK (n8n_execution_status IN ('n8n_live', 'fallback', 'error')),
    clicked boolean NOT NULL DEFAULT false,
    lead_captured boolean NOT NULL DEFAULT false,
    latency_ms integer NOT NULL DEFAULT 0 CHECK (latency_ms >= 0),
    created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_ig_runs_workspace_created
    ON public.ig_automation_runs (workspace_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ig_runs_automation
    ON public.ig_automation_runs (automation_id, created_at DESC);

-- 4. Quick Automation & Studio Templates
CREATE TABLE IF NOT EXISTS public.ig_templates (
    id text PRIMARY KEY,
    title text NOT NULL,
    description text NOT NULL,
    category text NOT NULL CHECK (category IN ('my_automation', 'basic', 'sequence')),
    trigger_type text NOT NULL,
    default_folder text NOT NULL,
    trigger_config jsonb NOT NULL DEFAULT '{}'::jsonb,
    flow_steps jsonb NOT NULL DEFAULT '[]'::jsonb,
    is_quick_template boolean NOT NULL DEFAULT false,
    sort_order integer NOT NULL DEFAULT 0
);

-- 5. Onboarding Checklist Progress
CREATE TABLE IF NOT EXISTS public.ig_onboarding_progress (
    id text PRIMARY KEY,
    workspace_id uuid NOT NULL REFERENCES public.ig_workspaces(id) ON DELETE CASCADE,
    step_key text NOT NULL,
    title text NOT NULL,
    description text NOT NULL,
    target_template_id text NULL REFERENCES public.ig_templates(id) ON DELETE SET NULL,
    completed boolean NOT NULL DEFAULT false,
    completed_at timestamptz NULL,
    sort_order integer NOT NULL DEFAULT 0,
    UNIQUE (workspace_id, step_key)
);
```

#### Seed Data Plan (`M2` Migration)
- **Workspace**: `slug = 'flying-cheetah-main'`, `name = 'Flying Cheetah Labs'`, `ig_handle = '@flyingcheetah.labs'`, `plan_tier = 'PRO'`, `contacts_count = 1482`, `net_contacts_7d = 214`.
- **Templates (`ig_templates`)**:
  - 3 Quick Templates (`is_quick_template = true`):
    1. `tpl_auto_dm_comments`: `Auto-DM links from comments` (`reel_comment`, folder `Reels & Comments`)
    2. `tpl_story_leads`: `Generate leads with stories` (`story_reply`, folder `Stories`)
    3. `tpl_respond_all_dms`: `Respond to all your DMs` (`dm_keyword`, folder `DM Funnels`)
  - Plus starter templates for `Follow-Before-Link Gate`, `Story @Mention ₹300 UGC Reward`, and `24h Post-Reel Drip Sequence`.
- **Onboarding Checklist (`ig_onboarding_progress`)**:
  1. `send_affiliate_links` — `"Send affiliate product links"` -> `tpl_auto_dm_comments`
  2. `grow_followers_comments` — `"Grow followers from comments"` -> `tpl_follow_gate`
  3. `setup_default_reply` — `"Set up default reply"` -> `tpl_default_reply`
- **Starter Automations (`ig_automations`)**: Seed realistic initial records across `my_automation` (Reel comment Hinglish price/link funnel, Story @mention UGC reward, Non-follower follow gate, DM sizing/stock flow), `basic` (`Default Reply`, `Conversation Starters`, `Main Menu`), and `sequence` (`24h Festive Silk Co-ord Follow-up`), plus realistic `ig_automation_runs` over the last 7 days so the Home Dashboard and 7-day Analytics Carousel render live Postgres data on first load.

---

### 3.2 Row-Level Security (RLS) & `private.server_secrets` Remediation

1. **Enable RLS on All 5 Studio Tables**:
   ```sql
   ALTER TABLE public.ig_workspaces ENABLE ROW LEVEL SECURITY;
   ALTER TABLE public.ig_automations ENABLE ROW LEVEL SECURITY;
   ALTER TABLE public.ig_automation_runs ENABLE ROW LEVEL SECURITY;
   ALTER TABLE public.ig_templates ENABLE ROW LEVEL SECURITY;
   ALTER TABLE public.ig_onboarding_progress ENABLE ROW LEVEL SECURITY;
   ```
2. **RLS Policy Design**:
   - `ig_templates`: Public read (`CREATE POLICY "Allow read templates" ON public.ig_templates FOR SELECT USING (true);`).
   - `ig_workspaces`: Allow `SELECT` / `ALL` only for `public.is_admin()` (`authenticated` admin) or `owner_user_id = auth.uid()`.
   - Child tables (`ig_automations`, `ig_automation_runs`, `ig_onboarding_progress` — which do **not** have an `owner_user_id` column): Allow `SELECT` / `ALL` only for `public.is_admin()` or workspace ownership via `EXISTS (SELECT 1 FROM public.ig_workspaces w WHERE w.id = workspace_id AND w.owner_user_id = auth.uid())`.
   - Direct anonymous PostgREST writes (`INSERT`/`UPDATE`/`DELETE`) are **denied** by RLS on all 5 tables; all browser mutations go through `/api/ig-studio`, which authenticates to `SECURITY DEFINER` `public.fc_ig_*` RPCs using `FC_INTERNAL_API_SECRET`.
3. **Verified Security Advisory Remediation (`private.server_secrets`)**:
   - Live Supabase inspection confirmed `private.server_secrets` currently has `rls_enabled: false` (critical lint `rls_disabled`). Although `anon`/`authenticated` lack SQL grants on `private.server_secrets`, `M2` migration will include:
     ```sql
     ALTER TABLE private.server_secrets ENABLE ROW LEVEL SECURITY;
     ```
     Because `private.verify_server_caller(p_secret)` is `SECURITY DEFINER` owned by `postgres` (which bypasses RLS by default unless `FORCE ROW LEVEL SECURITY` is set), enabling RLS on `private.server_secrets` with zero permissive policies clears the Supabase security advisory without breaking `verify_server_caller()`.

---

### 3.3 `SECURITY DEFINER` `public.fc_ig_*` RPC Architecture

Verified Supabase/Vercel environment state: Vercel does **not** have `SUPABASE_SERVICE_ROLE_KEY`; `flying-cheetah/api/_auth.js:281-295` sends PostgREST RPC requests using `SUPABASE_ANON_KEY` + `FC_INTERNAL_API_SECRET`. Therefore, every `public.fc_ig_*` RPC **must** follow the verified project pattern (`fc_admin_list_leads`, `fc_get_telemetry_counts`):

```sql
CREATE OR REPLACE FUNCTION public.fc_ig_bootstrap(
    p_server_secret text,
    p_workspace_slug text DEFAULT 'flying-cheetah-main'
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path TO 'public', 'private'
AS $$
DECLARE
    v_workspace jsonb;
    v_ws_id uuid;
BEGIN
    IF NOT private.verify_server_caller(p_server_secret) THEN
        RAISE EXCEPTION 'permission denied for function fc_ig_bootstrap' USING ERRCODE = '42501';
    END IF;
    -- Lookup workspace, automations, templates, onboarding, 7d analytics & recent runs
    ...
    RETURN jsonb_build_object('success', true, ...);
END;
$$;

REVOKE ALL ON FUNCTION public.fc_ig_bootstrap(text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.fc_ig_bootstrap(text, text) TO anon, authenticated, service_role;
```

#### Full RPC Inventory (8 Functions)
| RPC Name | Signature & Auth Guard | Responsibility |
|----------|------------------------|----------------|
| `public.fc_ig_bootstrap` | `(p_server_secret text, p_workspace_slug text DEFAULT 'flying-cheetah-main') -> jsonb` | Returns `workspace`, `workspaces` list, `automations`, `templates`, `onboarding`, computed `analytics_7d` (`engagement_winners`, `time_saved_minutes`, `leads_collected`, `top_lead_collector`, `total_runs`, `avg_ctr`), and `recent_runs`. |
| `public.fc_ig_create_automation` | `(p_server_secret text, p_payload jsonb) -> jsonb` | Validates workspace, category, folder, trigger_type, and creates row in `ig_automations`, returning `{'success': true, 'automation': <row>}`. |
| `public.fc_ig_update_automation` | `(p_server_secret text, p_id uuid, p_patch jsonb) -> jsonb` | Partial update (`name`, `status` `'LIVE'|'STOPPED'`, `folder`, `category`, `trigger_type`, `trigger_config`, `flow_steps`, `has_unpublished_changes`), updates `modified_at = now()`, returns updated row or `not_found: true`. |
| `public.fc_ig_duplicate_automation` | `(p_server_secret text, p_id uuid) -> jsonb` | Clones existing automation with `name || ' (Copy)'`, `status = 'STOPPED'`, `runs = 0`, `clicks = 0`, `ctr = 0`, `leads_collected = 0` in the same folder; returns `jsonb_build_object('success', false, 'not_found', true)` when `p_id` is not found so `api/ig-studio.js` returns HTTP `404`. |
| `public.fc_ig_delete_automation` | `(p_server_secret text, p_id uuid, p_hard boolean DEFAULT false) -> jsonb` | Soft-deletes by moving `folder = 'Trash'` and setting `status = 'STOPPED'`; when `p_hard = true` (or already in `Trash`), executes `DELETE`; returns `jsonb_build_object('success', false, 'not_found', true)` when `p_id` is not found so `api/ig-studio.js` returns HTTP `404`. |
| `public.fc_ig_toggle_checklist` | `(p_server_secret text, p_workspace_id uuid, p_step_key text, p_completed boolean) -> jsonb` | Updates `completed` and `completed_at` on `ig_onboarding_progress` and returns full updated checklist array. |
| `public.fc_ig_record_run` | `(p_server_secret text, p_payload jsonb) -> jsonb` | Inserts row into `ig_automation_runs`; if `automation_id` provided, atomically increments `ig_automations.runs` (+1), `leads_collected` (+1 if `lead_captured`), recalculates `ctr = LEAST(100.00, ROUND((clicks::numeric / GREATEST(runs, 1)) * 100, 2))` (preventing `SQLSTATE 23514` if `clicks > runs`), updates `modified_at`, and increments `ig_workspaces.contacts_count` / `net_contacts_7d` on new leads. |
| `public.fc_ig_record_click` | `(p_server_secret text, p_automation_id uuid, p_run_id uuid DEFAULT NULL) -> jsonb` | Marks `ig_automation_runs.clicked = true` (if `p_run_id` passed and not yet clicked), increments `ig_automations.clicks` (+1), and recalculates `ctr = LEAST(100.00, ROUND((clicks::numeric / GREATEST(runs, 1)) * 100, 2))` (clamped `<= 100.00`). |

---

## Section 4: Vercel Hobby API Design, n8n (`R0bBl2WdNu5o8kAS`) Dual-Mode Integration & Deployment Plan

### 4.1 Vercel Hobby Endpoint Budget & Module Structure

- **Endpoint Cap Accounting**:
  - Existing non-underscore `.js` endpoints in `flying-cheetah/api/`: **8** (`auth.js`, `borzo-dispatch.js`, `demos.js`, `fleet.js`, `health.js`, `leads.js`, `send-email.js`, `telemetry.js`).
  - Existing `_`-prefixed helpers: **2** (`_auth.js`, `_mailer.js`).
  - **Planned Additions**:
    - `flying-cheetah/api/ig-studio.js` (+1 endpoint -> **9/12** total, leaving 3 headroom slots under Vercel Hobby's 12-function limit).
    - `flying-cheetah/api/_ig_studio.js` (`_`-prefixed helper — excluded from endpoint cap; holds validation, Meta limit checks, n8n webhook bridge, deterministic fallback engine, and Supabase RPC client wrapper).
- **Module & Style Rules**:
  - Strictly **CommonJS** (`require`, `module.exports`) so `tests/e2e/tier1_feature.test.js` (`F21.2`) and `tier4_scenarios.test.js` Scenario 6 pass (`new vm.Script` + zero ESM `import`/`export`).
  - Resolve `_auth.js` and `_ig_studio.js` using the multi-path `_resolveHelper` pattern verified in `api/leads.js:8-29`, reading `getSupabaseServerConfig()` (`api/_auth.js:281-295`).
  - Set standard CORS headers (`Access-Control-Allow-Origin: *`, `Access-Control-Allow-Headers: Content-Type, Authorization`, `Access-Control-Allow-Methods: GET, POST, PATCH, DELETE, OPTIONS`) and return `200` on `OPTIONS` preflight.
- **`flying-cheetah/vercel.json` Rewrites**:
  ```json
  { "source": "/api/v1/ig-studio/:path*", "destination": "/api/ig-studio?action=:path*" },
  { "source": "/api/v1/ig-studio", "destination": "/api/ig-studio" }
  ```

### 4.2 Consolidated Endpoint Action Contract (`/api/ig-studio`)

| Method | `?action=` | Request Inputs | Response & Status |
|--------|------------|----------------|-------------------|
| `GET` | `bootstrap` (default) | Optional `workspace=flying-cheetah-main` | `200` `{ ok: true, data_source: 'supabase_live'\|'offline_fallback', workspace, workspaces, automations, templates, onboarding, analytics_7d, recent_runs }` |
| `GET` | `automations` | Optional `q`, `trigger_type`, `status`, `category`, `folder`, `workspace` (filtered in `api/_ig_studio.js` from `fc_ig_bootstrap` output; no separate `fc_ig_list_automations` RPC) | `200` `{ ok: true, items: [...] }` |
| `POST` | `create` | `{ workspace_id?, workspace_slug?, name, category, folder, status, trigger_type, trigger_config, flow_steps }` | `201` `{ ok: true, automation }` (`400` if Meta char/button limits violated or name empty) |
| `PATCH` | `update` | `{ id, ...partialFields }` (including `status: 'LIVE'|'STOPPED'`) | `200` `{ ok: true, automation }` (`400` invalid status/limits; `404` if missing) |
| `POST` | `duplicate` | `{ id }` | `201` `{ ok: true, automation }` (`404` if `not_found`) |
| `DELETE` | `delete` | `?id=<uuid>&hard=false` (or JSON body `{ id, hard }`) | `200` `{ ok: true, deleted_id, hard }` (`404` if `not_found`) |
| `PATCH` | `checklist` | `{ workspace_id, step_key, completed }` | `200` `{ ok: true, onboarding }` |
| `POST` | `trigger` | `{ automation_id?, workspace_id?, trigger_type, username, name?, is_follower?, text, reel_topic?, tone?, n8n_url? }` | `200` `{ ok: true, n8n_workflow_id: 'R0bBl2WdNu5o8kAS', n8n_execution_status, response, automation, run }` (`400` if `n8n_url` fails SSRF validation) |
| `POST` | `click` | `{ automation_id, run_id? }` | `200` `{ ok: true, automation }` |

- **Server-Side Validation & SSRF Protection (`_ig_studio.js`)**:
  - **List Filtering (`action=automations`)**: `api/_ig_studio.js` invokes `fc_ig_bootstrap` and filters the returned `automations` array in-memory by `q`, `trigger_type`, `status`, `category`, and `folder` (no separate `fc_ig_list_automations` RPC required).
  - **Meta Element Limits**: Enforce on `create`/`update` when `flow_steps` are provided: text `<= 640` chars if buttons present (`<= 1000` without buttons), `buttons.length <= 3`, button label `<= 20` chars, `quick_replies.length <= 11`, quick reply label `<= 20` chars, gallery cards `<= 10`.
  - **Strict `n8n_url` SSRF Validation (`action=trigger`)**: When an optional `n8n_url` override is supplied in the request body from cloud/Vercel invocations, `api/_ig_studio.js` MUST parse it via `new URL()`, enforce `protocol === 'https:'` only (reject `http:`, `file:`, credentials `user:pass@`, or non-443 arbitrary internal ports if restricted), and reject all loopback (`localhost`, `127.0.0.0/8`, `::1`), RFC1918 private (`10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`), link-local/cloud-metadata (`169.254.0.0/16`, `fe80::/10`), and CGNAT/ULA (`100.64.0.0/10`, `fc00::/7`) targets with HTTP `400`, using `redirect: 'error'` on outbound `fetch`.
  - **DB Error Handling**: When `Supabase` RPC fails due to unreachable host / missing config, return `502` on hard DB failure for write operations if DB is explicitly misconfigured/down (preserving `F6` error propagation principles) or structured JSON errors (`400`/`404`/`405`/`500`/`502`).

---

### 4.3 n8n Workflow `R0bBl2WdNu5o8kAS` Dual-Mode Integration & Bug Remediation

#### Verified Workflow Contract & `M2` Metadata/Routing Updates
- **Workflow ID**: `R0bBl2WdNu5o8kAS` (`Flying Cheetah - Human-Like Instagram DM & Reel Automation Engine`, 24 nodes, active).
- **Webhook Path**: `POST /webhook/ig-human-automation` (local URL `http://127.0.0.1:5678/webhook/ig-human-automation` — **must use `127.0.0.1` instead of `localhost` on Windows** to avoid the verified 8-second IPv6 `::1` timeout).
- **Normalizer (`ig-node-norm-02`, `n8n_instagram_human_automation_workflow.json:135`)**: Currently reads `{ trigger_type, username, name, is_follower, text, phone, reel_topic, tone }` and drops Studio metadata. **Planned `M2` update (in BOTH `n8n_instagram_human_automation_workflow.json` AND live workflow `R0bBl2WdNu5o8kAS`)**: update `ig-node-norm-02` to explicitly read and preserve `automation_id`, `automation_name`, and `dm_template` in its returned JSON payload (and forward into `automation_telemetry`).
- **Intent & Branch Router (`ig-node-nlp-04`, `n8n_instagram_human_automation_workflow.json:182`)**: Currently initializes `let routeBranch = 'reel_comment';` and only overrides for `story_mention`, `order_tracking`, `direct_dm`, or 5 specific keyword regexes — causing Studio triggers (`dm_keyword`, `story_reply`, `default_reply`, `conversation_starter`, `main_menu`, `sequence`) to fall through to `routeBranch = 'reel_comment'` (`ig-node-agent-reel-07`, line 290) and emit bogus `public_comment_reply` strings. **Planned `M2` update (in BOTH `n8n_instagram_human_automation_workflow.json` AND live workflow `R0bBl2WdNu5o8kAS` + `api/_ig_studio.js`)**:
  - Update `ig-node-nlp-04` to explicitly map `dm_keyword`, `default_reply`, `conversation_starter`, `main_menu`, and `sequence` -> `routeBranch = 'direct_dm'` (DM stylist/agent branch), and `story_reply` -> `routeBranch = 'story_mention'` (or dedicated `'story_reply'` branch wired to the story agent), while `reel_comment`, `post_comment`, and `follow_gate` continue to route to `'reel_comment'` (`ig-node-agent-reel-07`) unless overridden by `order_tracking`/DM intent.
  - Update `api/_ig_studio.js` to normalize/map Studio `trigger_type` values consistently before dispatching to n8n (and in local fallback mode).
- **Assembler (`ig-node-final-18`)**: Returns `{ status, trigger_channel, route_branch, detected_intent, detected_language, lead_score, instagram_response: { public_comment_reply, dm_bubble_1, dm_bubble_2, interactive_card, quick_replies }, human_simulation, supabase_crm_status, whatsapp_handoff_bridge, automation_telemetry }`.

#### Verified Bug to Fix in `M2` (`ig-node-supabase-16`)
- **Defect**: `ig-node-supabase-16` (`n8n_instagram_human_automation_workflow.json:410` and `deploy_instagram_human_workflow.py:725-772`) **already** sends `service` (excluding the generated column `service_interested`) in `body: { name, email, phone, service, message, source_page, status }`. Therefore, the **sole defect** causing `401/403` -> `supabase_crm_status: "cached_local_fallback"` under `public.leads_inquiries` RLS (which permits anonymous `INSERT` while restricting `SELECT` to `public.is_admin()`) is `'Prefer': 'return=representation'`.
- **Fix**: Update `ig-node-supabase-16` in both `n8n_instagram_human_automation_workflow.json` and the active n8n workflow `R0bBl2WdNu5o8kAS` (via `PUT http://127.0.0.1:5678/api/v1/workflows/R0bBl2WdNu5o8kAS`) to send `'Prefer': 'return=minimal'`.

#### Dual-Mode Cloud <-> Local Execution Topology
Because `https://flying-cheetah.vercel.app` runs in Vercel cloud while n8n `R0bBl2WdNu5o8kAS` currently runs locally on `127.0.0.1:5678` (no public tunnel active yet and `N8N_IG_WEBHOOK_URL` not yet set in Vercel env):
1. **Mode 1 — Server Proxy to Configured n8n URL (`POST /api/ig-studio?action=trigger`)**:
   - Reads `process.env.N8N_IG_WEBHOOK_URL` (or an explicitly validated HTTPS `n8n_url` from request when testing a tunneled instance; strictly SSRF-validated in `_ig_studio.js` to enforce `https:` only and reject loopback `localhost`/`127.0.0.0/8`/`::1`, RFC1918 private, link-local `169.254.0.0/16`/`fe80::/10`, and CGNAT/ULA targets from cloud Vercel invocations).
   - Sends `POST` with an `8500ms` timeout (safely under ManyChat's 10s External Request cap and Vercel Hobby's function timeout).
   - If n8n responds `200 OK`, records `n8n_execution_status: 'n8n_live'` via `fc_ig_record_run`.
2. **Mode 2 — Direct Local Browser Bridge + Studio Fallback**:
   - In the browser (when running locally on `localhost` / `127.0.0.1` or when user configures a local n8n endpoint in Studio Settings), the Studio can optionally ping `http://127.0.0.1:5678/webhook/ig-human-automation` directly (CORS `allowedOrigins: "*"` is already enabled on `ig-node-webhook-01`) and forward the live response, OR when cloud-to-local n8n is unreachable, `/api/ig-studio?action=trigger` executes the matching `_ig_studio.js` human-cadence engine (`n8n_execution_status: 'fallback'`) and **still persists a real run, lead, and telemetry record in Supabase** via `fc_ig_record_run` so `Runs`, `CTR`, `Leads Collected`, and 7-day analytics persist across reloads!

---

### 4.4 Vercel Production Deployment Checklist (`M4`)
1. Run `npm run build:css` inside `flying-cheetah/` so `css/styles.min.css` includes all new `instagram-studio.html` / `js/instagram-studio.js` utility classes.
2. Verify non-underscore `.js` file count in `flying-cheetah/api/` is `<= 12` (expected `9`).
3. Verify `FC_INTERNAL_API_SECRET`, `SUPABASE_URL`, `SUPABASE_ANON_KEY`, and (if tunneled) `N8N_IG_WEBHOOK_URL` are set in Vercel production env.
4. Run `npm test` (must exit `0`).
5. Deploy via `npx vercel --prod` inside `flying-cheetah/`.
6. Post-deploy verify `https://flying-cheetah.vercel.app/instagram-automation`, `/instagram-studio`, and `/api/ig-studio?action=bootstrap` return HTTP `200` with `data_source: 'supabase_live'`.

---

## Section 5: Verification & Playwright UI Walkthrough Recording Plan (R4)

### 5.1 Multi-Tier Automated Verification Matrix

1. **Existing Repository Static & Integration Suite (`flying-cheetah/package.json`)**:
   - `npm test` (`tests/m1_backend_security.test.js`, `m3_challenger_adversarial.test.js`, `m3_challenger_test.js`, `tests/e2e/tier3_cross_feature.test.js`, `tests/e2e/tier4_scenarios.test.js`).
   - Full 4-tier native runner: `node --test tests/e2e/*.test.js` (`tier1_feature.test.js`, `tier2_boundary.test.js`, `tier3_cross_feature.test.js`, `tier4_scenarios.test.js`) — ensuring `F20.3` (`helpers.js` exact 29 exports), `F16.5` (`sitemap.xml` links exist on disk), `F20.2` (`package.json` `"dependencies": {}`), and `F21.2` (`api/*.js` CommonJS syntax) remain 100% passing.
2. **Headless CDP Audit (`tests/e2e_automation_cdp.js`) — Scoped Verification Split**:
   - `tests/e2e_automation_cdp.js` enforces a 7-page `TARGET_PAGES` allowlist (`lines 24–32`: `store-automation.html`, `whatsapp-automation.html`, `instagram-automation.html`, `ctwa-automation.html`, `ai-voice-agents.html`, `customer-data-platform.html`, `delivery.html`) and marketing-page DOM contracts: visible desktop `<header> nav` (`lines 930–933`) with `.dropdown-parent > button` (`lines 1559–1576`), `>= 800` visible words (`lines 853–866`), `>= 1` loaded `<img>` (`lines 808–811`), `>= 1` inline `<svg role="img">` `>= 60x40` px (`lines 826–831`, `1157–1172`), mobile-visible `openAuditModal` trigger (`lines 850–851`), `>= 3` sibling `TARGET_PAGES` links (`lines 1898–1900`), and zero `>= 400` responses from `startStaticServer()` (`lines 265–392`, `1466–1477`).
   - **Exact Verification Split**:
     - `tests/e2e_automation_cdp.js` verifies the upgraded `flying-cheetah/instagram-automation.html` across `1440x900`, `1280x800`, and `390x844` viewports (`T1`–`T4`, including verifying that its new links to `instagram-studio.html` resolve with HTTP `200`, `0` 4xx/5xx, `0` console errors).
     - `flying-cheetah/tests/e2e/ig_studio/` (Playwright + native `node:test` Tiers 1–4 + Tier 5 suite) verifies `instagram-studio.html` directly (app-shell layout, `<header>`/`<main>`/`<h1>`, `>= 60x40` `<svg role="img">` 7-day analytics chart, offline/static-host guard with zero console/404 errors, sidebar, Home Dashboard, Automation Manager, and live reload persistence).
3. **Opaque-Box IG Studio E2E Suite (`flying-cheetah/tests/e2e/ig_studio/`)**:
   - Following `TEST_INFRA.md` / `TEST_READY.md` (`node:test` + `node:assert/strict`, zero `dependencies`), test count formula `~11 * N + max(5, N/2)` across Studio features covering:
     - **Tier 1 (Feature)**: API `bootstrap`, `create`, `update`, `duplicate`, `delete`, `checklist`, `trigger`, `click`; Meta character/button validation; endpoint count `<= 12`; HTML/JS structure of `instagram-automation.html` & `instagram-studio.html`.
     - **Tier 2 (Boundary)**: Empty/long names, >640 char DM with buttons, >3 buttons, >20 char button label, >11 quick replies, invalid `status`/`trigger_type`, missing `id` `404`, invalid `FC_INTERNAL_API_SECRET` RPC rejection (`42501`), unreachable n8n fallback, malformed JSON.
     - **Tier 3 (Cross-Feature)**: `instagram-automation.html` -> `instagram-studio.html` link + sandbox trigger -> `fc_ig_record_run`; `FC_AUTH` greeting + `.fc-auth-slot` + non-interference with `setupTrialClickInterceptors()`; `fc_ig_record_click` -> `CTR` recalculation.
     - **Tier 4 (Real-World Browser E2E via Playwright + Chrome)**: Live run against `https://flying-cheetah.vercel.app` covering navigation from `instagram-automation.html`, sidebar collapse & workspace switcher, Home Dashboard (greeting, Quick Templates, Onboarding Checklist toggle, 7-day analytics), Automation Manager (`My Automations`, `Basic`, `Sequences`, search/trigger filter, `+ New Automation` creation, `LIVE`/`STOPPED` toggle, Live Trigger, click tracking, **and reload persistence** verified against Supabase `txqtkpxdyoatzdgkcsry`).
     - **Tier 5 (Adversarial Hardening)**: Negative auth/secret checks, XSS escaping in automation names/DM previews, zero console/page errors on live production URL, and direct n8n `R0bBl2WdNu5o8kAS` execution log verification on `http://127.0.0.1:5678`.

---

### 5.2 Playwright UI Walkthrough Recording Plan (R4)

- **Environment Constraints Observed**:
  - `playwright` is **not yet installed** in `flying-cheetah/node_modules`, root `node_modules`, or Python.
  - `C:\Program Files\Google\Chrome\Application\chrome.exe` and `ffmpeg.exe` **are installed** locally.
  - `flying-cheetah/package.json` enforces `"dependencies": {}` (`F8.5`, `F20.2`).
- **Setup Strategy**:
  - Install `playwright` in `devDependencies` (e.g., `npm install -D playwright` inside `flying-cheetah/` with `PLAYWRIGHT_SKIP_BROWSER_DOWNLOAD=1`, or in an isolated E2E runner folder) so `"dependencies": {}` stays empty and `.vercelignore:56-60` excludes `tests/` from Vercel uploads.
  - Launch browser using `chromium.launch({ channel: 'chrome', headless: true })` (reusing local `chrome.exe` cleanly without downloading extra browsers) and `browser.newContext({ viewport: { width: 1440, height: 900 }, recordVideo: { dir: 'c:/AUTOMATION BUSSNIESS/artifacts/raw', size: { width: 1440, height: 900 } } })`.
- **Walkthrough Recording Script & Storyboard (`c:\AUTOMATION BUSSNIESS\artifacts\ig-studio-walkthrough.webm`)**:
  1. Open `https://flying-cheetah.vercel.app/instagram-automation`, scroll briefly to `#ig-live-n8n-sandbox`, trigger a preset or click `Open IG Automation Studio`.
  2. Land on `https://flying-cheetah.vercel.app/instagram-studio`: pause 1.5s to showcase Home Dashboard (`Hello, ...`, channels/contacts strip, Quick Automation templates, Onboarding Checklist, 7-day Analytics cards).
  3. Toggle Left Sidebar collapse -> expand -> open Workspace Switcher popover.
  4. Toggle an Onboarding Checklist item, then switch to `Automations` (`My Automations` -> `Basic` -> `Sequences` -> `My Automations`).
  5. Test Search & Trigger filter (`Reel Comment`), clear filter, click `+ New Automation`, select `Auto-DM links from comments` or `Start From Scratch`, configure keyword + DM message, publish `LIVE`.
  6. Toggle status (`LIVE` <-> `STOPPED`), run `Test Run` (Live Trigger -> 2-bubble DM + interactive card + tracked click), reload the page (`page.reload()`), and confirm the created automation, updated `Runs`/`CTR`, and checklist state persist from Supabase.
- **Verification of Video Output**:
  - Move/rename finalized `.webm` to `c:\AUTOMATION BUSSNIESS\artifacts\ig-studio-walkthrough.webm` (optionally transcode `.mp4` copy via `ffmpeg.exe` if desired), verify `file.size > 100KB`, and inspect duration/video stream with `ffprobe` / `ffmpeg` so the deliverable is guaranteed non-empty and playable.

---

## Section 6: Milestone Execution Sequence (`M2 -> M3 -> E2E -> M4`)

| Sequence | Milestone | Key Deliverables & Actions | Exit / Gate Criteria |
|----------|-----------|----------------------------|----------------------|
| **1** | **`M2_supabase_api_n8n`** | Apply Supabase migration for 5 `ig_*` tables, RLS (child tables via `EXISTS` on `ig_workspaces.owner_user_id` + `private.server_secrets` RLS), seed data, and 8 `fc_ig_*` `SECURITY DEFINER` RPCs (with `LEAST(100.00, ...)` `ctr` clamp & `not_found: true`); build `flying-cheetah/api/_ig_studio.js` (SSRF guard, `automations` filter on `fc_ig_bootstrap`, `trigger_type` normalization) & `api/ig-studio.js` (9/12 endpoints) + `vercel.json` rewrites; update **both** `n8n_instagram_human_automation_workflow.json` and live workflow `R0bBl2WdNu5o8kAS` (`ig-node-norm-02` studio metadata, `ig-node-nlp-04` Studio trigger routing, `ig-node-supabase-16` `'Prefer': 'return=minimal'`). | RPCs verified via SQL/PostgREST (including `ctr <= 100` clamp & `404` `not_found`); `api/ig-studio.js` CommonJS, SSRF guard & all actions tested; `R0bBl2WdNu5o8kAS` preserves studio metadata, routes DM/Story triggers accurately, and persists lead to `leads_inquiries` without RLS fallback error. |
| **2** | **`M3_studio_frontend`** | Upgrade `instagram-automation.html` (mega-menu, Hero CTA, sandbox CTA, live `runIgHumanAutomation()` `/api/ig-studio?action=trigger` fetch); create `instagram-studio.html` & `js/instagram-studio.js` (Sidebar, Switcher, Home Dashboard + `<svg role="img">` `>=60x40` 7-day chart, clean `<header>`/`<main>`/`<h1>`, offline/static-host guard, Automation Manager, Flow Builder, Live Trigger, `font-mono tabular-nums font-bold` KPIs); update `sitemap.xml` & rebuild `css/styles.min.css` (`npm run build:css`). | Zero CDN Tailwind; `npm test` passes; `e2e_automation_cdp.js` passes for `instagram-automation.html` (with `200` link to `instagram-studio.html`); `instagram-studio.html` renders cleanly with zero console/404 errors, WCAG AA contrast, light-first compliance, and zero `setupTrialClickInterceptors` or `fc-widgets.js:583` conflicts. |
| **3** | **`E2E_testing_track`** | Implement opaque-box Tiers 1–4 suite in `flying-cheetah/tests/e2e/ig_studio/` + Playwright recording harness (`channel: 'chrome'`) and publish `TEST_READY.md` signoff. | Independent tests cover every studio, API, Supabase, and n8n contract with zero modifications to `helpers.js` 29-export signature. |
| **4** | **`M4_final_verification`** | Deploy `flying-cheetah` to `https://flying-cheetah.vercel.app` (`npx vercel --prod`); run full `npm test`, `tests/e2e/ig_studio/` Tiers 1–4 + Tier 5 adversarial checks against live production; execute Playwright walkthrough recording & verify playable `c:\AUTOMATION BUSSNIESS\artifacts\ig-studio-walkthrough.webm`. | All acceptance criteria checked: live HTTP 200, zero console errors, Supabase persistence across reload, n8n `R0bBl2WdNu5o8kAS` execution verified, and playable video saved. |
