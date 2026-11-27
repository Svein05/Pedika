# Pedika — project context

## Purpose and agreed decisions

Free web application for independent catalog consultants (initial motivation: the user's mother). Multiple consultants sign up independently; each has a private business. Spanish for Chile, CLP integer money, America/Santiago dates. Phone, tablet and desktop support.

Public homepage has header, concise product explanation, example product view, account actions and informational footer. Private application focuses on Summary, Clients, Orders, Inventory and Finances. White, dark text, plum accent (#623c58), Manrope headings and DM Sans body, responsive layouts, little motion. No copied artwork from the reference project.

Supports manual product entry with brand/variant, home stock and campaign orders, delivery stages, full payment by default, outstanding balances, dated installments and free partial payments. Updated user decision: payments target the selected order, including initial payments; the previous FIFO rule has been removed. Existing saved allocations remain unchanged. Actual supplier invoices belong to campaigns and support partial payments. Margin is estimated sale value minus recorded product cost, separate from cash received/paid and excluding fees. WhatsApp opens a prefilled message for manual review/send only. JSON export is available.

Orders screen is campaign-first: active campaigns, archived campaigns, then extra orders without campaigns. A campaign opens its own order list, add-order action and finish/archive flow. Archive is reversible, hides the campaign from active lists, preserves all balances and prevents new orders until reopened. Archived orders may still be paid. A new order can belong to one campaign; legacy line-level campaign links are recognized in listing. Campaign context preselects the campaign and filters products to its brand.

Each order card has its own Pay action (full or partial amount), installment/payment disclosure and correction actions. No global client-payment modal. New client dialog opens from order form, saves without dismissing parent and selects the new client while retaining all order fields. Shared styled/searchable combobox replaces native select popups. Registration includes matching confirmation, five live password checks (8 characters, uppercase, lowercase, number, special) and password visibility in registration/login. Reset visibility when changing auth screen. Configure matching Firebase provider policy when Firebase becomes available.

Design feedback: remove redundant descriptive labels, duplicated account avatars and workspace slogans. Account name appears once in sidebar, with a small Demo indicator rather than a full-width banner. Desktop uses the page heading without duplicated header breadcrumbs. Public illustration labels and redundant benefit strip removed. All dialogs use the same visual system.

## Technology decision

TypeScript across React/Vite frontend, shared domain and Workers backend. JavaScript would reduce data-contract checks; Python/PHP would require another server environment; Go/Rust add compilation and browser interoperability complexity without improving this form-heavy UI. Visual quality depends on CSS, typography and interaction design, not a special backend language. React supplies mature accessible form/UI patterns without a heavyweight SSR framework; landing page currently renders client-side.

Cloudflare Workers Static Assets serves frontend and /api endpoints; D1 stores business metadata, tenant-scoped records, mutation ids and revision counters. Firebase Authentication handles Google, email/password, email verification and password recovery. No Firebase Firestore, paid SMS, paid WhatsApp API or Cloudflare Access login. All providers must remain on free plans; quotas are finite. GitHub holds source; GitHub Pages was considered then replaced because of its commercial-use restrictions and static-only hosting.

Cloudflare's required cf CLI and Vite plugin currently use official release candidates (pinned cf 1.0.0-rc.6, plugin 2.0.0-rc.5); configuration is cloudflare.config.ts. The installed host Node 26.5.1 runs the verified commands but is below cf's supported 26.12 minimum; use current Node 26.12+ or supported LTS when setting up another environment.

## Code and data flow

- src/main.tsx: public pages, auth screens, private app and forms. src/orders.tsx: campaign navigation and contextual order payment. src/ui.tsx: shared searchable Select and PasswordField. src/CorrectionDialog.tsx: styled correction dialog. src/styles.css and src/workflow.css: responsive visual system. src/password.ts: shared registration rules. src/auth.ts: Firebase browser adapter. src/api.ts: authenticated API adapter and explicit in-memory demo.
- src/domain.ts: validated command union, business rules, totals, immutable state transitions, demo fixture. Never mutate business state directly from UI.
- worker/index.ts: Firebase RS256 JWT verification (Google public signing keys, issuer/audience/expiry/auth_time/verified email), tenant identity from sub, same-origin JSON commands, bounded body, no-cache private responses. Types infer from Cloudflare config.
- migrations/0001_initial.sql: businesses, records (collection/id/JSON body scoped by owner), mutations with revision trigger. Data is normalized per entity at storage boundaries, not a single whole-business JSON blob. GET loads a business snapshot; POST computes changed records and commits them with revision guard, audit event and mutation id in a single D1 batch. Conflicting updates fail with 409; no silent overwrite.
- API: GET /api/health, authenticated GET /api/state -> {state,revision}, POST /api/commands -> {state,revision}; body {mutationId,revision,command}. Payment command now requires saleId; validates order/client match and caps amount to that order balance. archiveCampaign command takes campaignId and archive boolean. Campaign archivedAt and sale campaignId are optional for existing records; no SQL migration needed for these JSON entity extensions. Validations run on server. No arbitrary state replacement endpoint. A known mutation id returns current state without replay.
- Sales retain product name, brand, variant, price and cost at sale time. Home stock is reserved/deducted when recording sale; a cancellation restores only home stock once. Campaign items do not enter home stock. Delivery state is separate from payment state.
- Full cancellation/return requires zero allocated payments; reverse payments and arrange actual refunds first. Reversal corrects records only, never moves money. No partial returns yet.

## Local workflow and Git

Workspace began empty. Remote https://github.com/Svein05/Pedika.git verified empty. Initialized develop with empty bootstrap commit, then feature/pedika-platform. main has not been populated. No merge or push authorized. Keep working on this feature branch; user must separately authorize integration and production publication.

`npm install` / `npm ci`; `npm run dev` opens frontend/demo. Copy .env.example to .env.local and supply Firebase browser configuration for real access (public identifiers, not service-account keys). `npm run worker:dev` runs combined Workers application on 8787. `npm run build` checks TypeScript and builds static frontend into dist. `npm run worker:build` checks and builds deployable Workers output under .cloudflare/output. `npm test` runs domain and API tests.

## Validation and known limits

Current validation: 29 passing tests for stock, cancellations, installments, order-specific payments, reversals, campaign archive/reopen, archived-order payment, password rules, actual supplier balances, signed identity validation, forged/cross-project/unverified tokens, cross-tenant isolation, idempotency, stale revisions, SQLite revision rollback, origin validation and cache headers. Worker tests use Node SQLite plus test signing keys, not live D1/Google. Worker production bundle compiles. npm dependency audit reports zero known vulnerabilities after overriding transitive @grpc/grpc-js to patched ^1.13.6 (unused Firestore dependency brought by umbrella Firebase package).

Browser regression verified campaign detail -> new order -> select product -> nested new client -> parent draft retained/new client selected -> save campaign order -> partial payment changes only that order ($24,990 -> $20,000) -> finish campaign -> hidden from active and visible under archived with debt intact. Registration live checks and confirmation match verified; eye changes input to text. Real provider creation remains disabled while Firebase is unconfigured.

Current iteration also visually verified at 390 × 844: login, mobile navigation, campaign list with extras and new-order dialog; viewport restored afterward. This supersedes the initial mobile tooling failure noted below. No real-device or live provider validation claimed.

Browser tested desktop homepage, demo dashboard and partial payment ($14,990 -> $10,000 after $4,990). Worker local runtime starts and the D1 migration passes with `npm run db:local`; local health returns ok/configured:false as expected without Firebase. Mobile viewport QA was attempted but blocked by browser debugger synchronization timeout; the viewport override was reset. Real OAuth, email delivery, quota behavior and remote D1 not verified yet.

First-version tradeoffs: loads all one-business records as snapshot (no pagination yet); audit log and mutation ids grow; no offline writes, partial returns, historical stock cost valuation, catalog imports, attachments, team accounts, account-deletion UI or backup restoration. Export is not an automatic backup solution. Client name/contact/notes can be edited from client detail; product/campaign edits are limited; corrections use stock adjustments and financial reversals. Sales allow up to 20 lines to stay within free D1 query budgets per mutation. Public privacy/terms text is preliminary and needs owner identity/contact and deletion process before public registration. Never describe this as production-ready until setup and real end-to-end checks are complete.

## Next provider setup

User confirmed no Firebase project exists yet. Create a new Spark project, enable email/password and Google; configure authorized local/deployed domains, public app env values and email templates. Cloudflare connector authentication is available; no remote resources created. Cloudflare free account needs D1 created/bound, SQL migration applied and FIREBASE_PROJECT_ID equal to frontend. Do not activate billing. Local mode uses the fixed test D1 ID in config; production reads CLOUDFLARE_D1_ID or provisions by name, never the local ID. Production push, merges and deployment require user authorization under their Git Flow. Continue local review and all independent checks before requesting that final authorization.
