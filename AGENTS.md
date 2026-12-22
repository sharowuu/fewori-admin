# Morrow Project Agent Instructions

## Project

This is an existing Next.js 14 + TypeScript multi-merchant marketplace MVP, not a new project.

Core product:

- Merchants publish standalone product pages.
- Buyers can check out as guests without creating an account.
- Merchant, buyer, and platform admin identities are separate.
- Product publishing requires both platform product approval and an approved merchant payment/KYC case.

Repository layout:

- App root: `morrow-app/`
- Database: `data/morrow.db`
- Product uploads: `data/uploads/`
- KYC uploads: `data/kyc-uploads/`
- Main code: `app/`, `lib/`, `scripts/`

Do not run `create-next-app` or replace the existing application.

## First Commands

Run every npm command from `morrow-app/`:

```bash
npm run typecheck
npm run build
```

Run locally:

```bash
MORROW_SECURE_COOKIE=0 npm run dev -- -H localhost -p 3001
```

Default URL for this independent copy: `http://localhost:3001`.

Do not run two app processes against the same `data/morrow.db`. The database uses `sql.js` and is a single-process local store.

## Source Of Truth

Read these first:

1. `../DOUBAO_PROJECT_CONTEXT.md`
2. `AGENTS.md`
3. `README.md`
4. `TEAM_HANDOFF.md`
5. `STRIPE_SETUP.md`

Older documents contain stale statements. If documentation conflicts, trust the current source and `../DOUBAO_PROJECT_CONTEXT.md`.

## Current Routes

Merchant:

- `/login`, `/register`
- `/merchant/products`, `/merchant/products/new`, `/merchant/products/[id]/edit`
- `/merchant/orders`, `/merchant/orders/[id]`
- `/merchant/finance`, `/merchant/finance/withdraw`, `/merchant/finance/withdrawals/[id]`
- `/merchant/notifications`
- `/merchant/settings/shipping`
- `/merchant/settings/stripe`
- `/merchant/settings/stripe/kyc`

Buyer:

- `/buyer/login`, `/buyer/register`
- `/account`, `/account/orders`, `/account/claim-orders`
- `/orders/lookup`

Public:

- `/` redirects to `/merchant/products`
- `/p/[slug]`
- `/checkout/[slug]`
- `/order/[token]`

Admin:

- `/ops/login`
- `/ops`
- `/ops/merchants`, `/ops/merchants/[id]`
- `/ops/products`, `/ops/products/[id]`
- `/ops/kyc`, `/ops/kyc/[id]`
- `/ops/finance`, `/ops/finance/transactions`
- `/ops/finance/withdrawals`, `/ops/finance/withdrawals/[id]`

API and file routes:

- `/api/stripe/webhook`
- `/api/kyc/documents/[id]`
- `/media/[...path]`

## Identity Boundaries

Do not mix these systems:

- Merchant session: `morrow_session`, table `merchant_users` + `sessions`
- Buyer session: `morrow_buyer_session`, table `buyer_users` + `buyer_sessions`
- Admin session: `morrow_admin_session`, table `admin_users` + `admin_sessions`

Authorization helpers:

- `requireMerchant()` in `lib/auth.ts`
- `requireBuyer()` in `lib/buyer-auth.ts`
- `requireAdmin()` in `lib/admin-auth.ts`

Rules:

- Pass the authenticated merchant ID through data functions; never trust a client-supplied merchant ID.
- Never use one identity's session as another identity.
- Public product and checkout pages must remain public.
- Buyer order access must be checked by `buyer_id` or by the phone-verification flow.
- Admin-only moderation, KYC, merchant-status, and finance actions must call `requireAdmin()`.

## Core Flows To Preserve

1. Merchant creates a product and selects a shipping template/refund policy.
2. Merchant submits the product for review.
3. Admin approves the product review.
4. Merchant KYC must be approved and unexpired before publishing.
5. Buyer checks out as a guest or while logged in.
6. Only server-side code computes prices, totals, stock, and merchant ownership.
7. Mock payment updates order/payment/finance state and stock.
8. Merchant ships; buyer confirms receipt; settlement becomes available after 30 days.
9. Merchant can request withdrawal; admin reviews and simulates payout.

Any change to order creation, payment, stock, settlement, or withdrawals must preserve idempotency and financial-event immutability.

## Current Payment State

Real Stripe payment is not implemented.

Implemented:

- Stripe SDK foundation
- Express Connected Account creation
- Stripe-hosted onboarding
- capability requests
- basic `account.updated` webhook sync

Not implemented:

- Payment Element
- PaymentIntent
- Direct Charge
- application fee
- payment-success webhook-driven order state
- real refunds, disputes, or Payouts
- multi-currency/FX/settlement reconciliation
- end-to-end sandbox verification

Current order payment uses `mockPayOrderAction`. Never describe it as a real charge.

## Financial Rules

- Platform commission: 5%
- Settlement delay: 30 days after confirmed receipt
- Minimum withdrawal: CNY 10.00
- Withdrawal fee: CNY 0.00 in the current MVP
- Current MVP currency: CNY
- One active/processing withdrawal per merchant
- Withdrawal requires approved KYC
- Financial events and finance audit logs are append-only via database triggers

All balances and payouts are simulated. Never call a real Payout or bank API.

## Security Rules

- Never print, commit, copy, or expose `.env.local` or any secret.
- Never expose Stripe secret keys or webhook secrets to client code.
- Do not call real PaymentIntent, Payout, or financial endpoints.
- Use Stripe test mode only, after explicit approval.
- Do not commit `data/morrow.db`, `data/uploads/`, `data/kyc-uploads/`, `.next/`, or `node_modules/`.
- Do not upload KYC files to public storage.
- Fixed verification code `123456` is a local MVP-only fallback; never call it production-ready.

## Workflow

1. Inspect the implementation before changing behavior.
2. Explain the proposed change and wait for approval when the user requests discussion first.
3. Make the smallest safe change.
4. Preserve tenant isolation and server-side validation.
5. Run `npm run typecheck` and `npm run build`.
6. Report changed files, verification, remaining risks, and any migration concerns.

## Known Constraints

- `sql.js` is single-process and unsuitable for production concurrency.
- Local file uploads need private object storage and malware scanning before production.
- There is no production migration/backup/CI/CD system.
- The project is not currently a Git repository.
- Internal KYC is not Stripe identity verification or full AML/KYC compliance.
- No production SMS, email verification, password recovery, MFA, or rate limiting.
## UI 与组件系统规则（强约束）

任何涉及页面、组件、样式或前端界面的新增与改动，必须严格遵守以下规则：

### 1. 强制阅读顺序
动手写任何 UI 代码前，按以下顺序阅读规范：
1. `DESIGN.md`（视觉与语义 Token 唯一真相源）
2. `USAGE.md`（27 个组件模块路由表、历史写法替换对照与页面组合范式）
3. `component-guides/<Component>.md`（按需读取本次要用到的单组件 Props 与约束，避免上下文膨胀）

### 2. 组件与样式硬规则
- **统一入口引入**：必须从 `@/components/morrow-ui` 引入组件，禁止深层路径引入。
- **禁止裸 HTML 控件**：在 `app/**/*.tsx` 中禁止直接编写 `<button>`、`<input>`（`type="hidden"` 及组件库内部文件输入除外）、`<textarea>`、`<select>`、`<table>`，必须使用对应的 Morrow UI 组件（`Button` / `ButtonLink`、`Input`、`Textarea`、`Select`、`Checkbox`、`Upload`、`Table` 家族）。
- **禁止内联样式**：禁止在 TSX 中使用 `style={{ ... }}` 编写布局、间距、圆角、边框、阴影、字号或颜色；优先复用 `components/morrow-ui/components.css` 中的布局类与 `tokens.css` 的语义 CSS 变量。
- **禁止硬编码色值**：禁止在 TSX 中出现 `#RGB` / `#RRGGBB` 等字面量色值。
- **禁止向旧样式表追加规则**：`app/globals.css` 与 `components/morrow-ui/legacy-in-mui.css` 均已冻结，禁止向其中添加新样式或在新代码里使用历史类名（如 `primary-button`、`quiet-button`、`platform-table`）。

### 3. 强制验证门禁
每次修改 UI 或页面代码后，必须运行并通过以下两条命令（缺一不可）：

```bash
npm run ds:check
npm run typecheck
```

- `npm run ds:check` 会对照 `scripts/design-system-baseline.json` 逐文件校验，**任何文件新增 1 条违规都会返回非零退出码并阻断**。
- 可运行 `npm run ds:report` 查看全仓各规则违规分布与待迁移文件清单。
