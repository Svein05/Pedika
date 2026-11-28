# Pedika

Read `context.md` before changing this project. It records product decisions, architecture, validation and pending real-provider setup.

- Follow the user's Git Flow: main is production, develop is integration, work continues in feature/pedika-platform. No merges, pushes or branch deletion without explicit authorization for those actions. Do not add remotes beyond the authorized origin.
- Use TypeScript, React and Vite; Cloudflare Pages frontend with an internal service binding to Workers + D1; Firebase Authentication. Pages production branch is main, and only develop deploys previews. Use cf for Cloudflare CLI operations; do not add Wrangler configuration.
- Keep every provider on its free plan. Never enable billing or purchase services.
- Never trust a client-supplied business owner; derive it from a verified Firebase token. Business mutations belong in the shared domain command layer and persist atomically.
- CLP uses integer amounts. Preserve payment history through reversals. Every new payment targets a specific order (saleId required), including initial payments. Do not redistribute it across the client's other orders.
- Demo data must remain clearly labeled, held in memory and isolated from real accounts. Never silently fall back to demo or browser storage for real records.
- Spanish UI, mobile first, accessible forms, clear task labels, no fabricated testimonials or claims. Run npm test and npm run worker:build for domain/backend changes.
- Orders are organized around active campaigns; archived campaigns retain orders, payments and debts. Extras appear below campaigns. Use the shared custom Select, password visibility controls and styled dialogs; avoid native select popups, details menus and browser prompts. Keep drafts when adding a client from an order.
- Use semantic atomic commits. Document material decisions and remaining limitations in context.md. Real Google, email and device workflows require real validation.
