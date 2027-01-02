# Monietar Blueprint

## Overview

Monietar is a merchant finance dashboard with authentication, transaction tracking,
bank statement imports, connected bank accounts, cash vaults, sales, inventory,
reports, and plan-based feature access.

## Current functionality

- Retail Starter includes one connected bank account, 30 automatic bank transactions
  per month, unlimited statement imports and manual entries, basic reporting,
  one included Cash Vault (up to three total), and basic sales/product management.
- Cash Vault plan limits are Retail Starter: 100,000 units per vault with paid
  capacity increments up to 300,000 and at most three total vaults; Growing
  Merchant: two included vaults at 500,000 units each; Borderless Pro: three
  included vaults with unlimited capacity. Paid extra vaults and existing purchase
  entitlements are retained.
- Cash Vault creation, capacity changes, subscription sync, and incoming balance
  changes are enforced in Supabase. Downgraded vaults remain readable, while the
  plan-eligible vaults are marked to accept new deposits and sales.
- Retail Starter includes stock tracking, automatic stock reduction, and in-app
  low-stock warnings. Growing Merchant and Borderless Pro add low-stock email
  alerts, restock suggestions, and fast/slow-moving inventory insights.
- Paid feature access is centralized in Supabase plan entitlements and is checked
  against the currently effective subscription, including start and expiry dates.
- Transaction exports, AI endpoints, exchange-rate endpoints, bank limits, and
  team access use the same current-plan source instead of Auth metadata.
- Borderless Pro is marked Coming Soon on both pricing surfaces, and its
  checkout action is disabled.
- Contact submissions send branded two-way email notifications.
- New email signups trigger a branded welcome email through Resend; email delivery
  failures do not undo a successful account signup.
- The Supabase Auth profile trigger handles duplicate emails in `public.users`
  without aborting Auth signup.
- Authentication pages show inline feedback and navigate immediately after success.
- Dashboard sign-out requires confirmation.
- Sign-out confirmations use an accessible in-app modal with cancel and confirm actions.
- Bank account connection, synchronization, disconnection, and statement imports
  derive ownership from the authenticated session.
- Settings can open Mono Connect, save the authorized account, sync its transactions,
  refresh connection details, and disconnect the account. Disconnecting soft-deletes
  the connection locally so historical transactions remain available.
- `user_accounts` is the source of truth for active bank connections; active and
  connected records count as connected, while disconnected records do not.
- Signup stores the requested business name in Auth metadata; the bank connection
  endpoint provisions the primary `businesses` row when one does not yet exist.
- Server-side bank synchronization enforces monthly automatic transaction limits.
- The admin workspace uses Monietar's light editorial dashboard styling across
  its access gate, navigation, metrics, tables, support panels, flags, audit
  log, and system-health views.
- Admin metrics cover users, businesses, transactions, budgets, accounts, bank
  connections, sales, products, cash vaults, contact messages, and waitlist
  activity, with dedicated product-usage and banking-operations views.
- Users can manually record immutable income and expense transactions in NGN
  or XOF. NGN uses a fixed rate of 1; each manual XOF entry requires its actual
  NGN-per-XOF rate, and stores the converted naira amount.
- Transaction history is responsive on desktop and mobile, displays original
  currency, exchange rate, transaction date, and entry timestamp, and exports
  both conversion details and entry time to CSV.
- XOF bank-statement imports are unavailable until imports can capture the
  actual exchange rate for each transaction; NGN statement imports remain
  supported.
- Inventory sales use the product's currency, require an actual per-sale XOF
  exchange rate, create a linked income transaction with the converted NGN
  value, and snapshot the product cost and cost currency at sale time.
- Inventory-sale transactions have a distinct manual-entry source so they
  remain excluded from automatic bank-sync counts while legacy XOF sales with
  the old hard-coded rate are identified as unconverted.
- Overview profit uses saved sale-time cost snapshots; legacy sales without a
  snapshot are called out and excluded instead of using the product's current
  cost.
- The Overview counts linked sales through their transactions and includes
  standalone sales without counting them twice. It excludes unconverted XOF
  amounts from naira totals and charts, and warns about missing exchange rates
  and older sales without saved cost snapshots.
- Overview profit is sales less saved product costs and other spending for the
  selected period. Business Cash Position is all-time money received less
  all-time spending.

## Completed change plan

1. Enforced connected-bank and automatic-transaction plan limits on server APIs.
2. Removed trust in client-supplied user IDs for account and statement operations.
3. Added confirmation before dashboard sign-out actions.
4. Validated the changes with TypeScript and repository diff checks.

## Completed transaction MVP checklist

1. Reviewed manual income and expense creation, NGN/XOF rate handling,
   immutable history, responsive transaction history, and CSV export fields.
2. Corrected conversion-validity handling so any positive manual XOF rate,
   including 1, is treated as valid throughout transaction history and
   overview calculations.
3. Prevented XOF statement imports from silently assigning a false rate of 1;
   manual XOF entry remains available with a required per-transaction rate.
4. Validated the changes with TypeScript and focused code checks.

## Completed sales and expenses MVP checklist

1. Kept the sale linked to the selected product and its income transaction,
   with inventory stock checks and deductions handled atomically by the
   database function.
2. Added an actual per-sale XOF rate, enforced product-currency matching, and
   calculated the transaction's NGN base value in `record_inventory_sale`.
3. Snapshot the product's cost and cost currency in each new sale; Overview
   uses those historical snapshots and warns when legacy sales lack one.
4. Validated the frontend and migration changes with TypeScript and diff checks.

## Completed Overview dashboard MVP checklist

1. Made period comparisons use matching elapsed time, including month-end and
   leap-year date clamping.
2. Counted standalone sales in Overview totals, charts, and recent activity
   without counting linked sales twice.
3. Kept all naira totals in NGN, excluded XOF records without reliable rates,
   and added clear warnings for missing rates and sale-time cost snapshots.
4. Added the all-time Business Cash Position and kept Money You Have focused on
   profit after product costs and other spending for the selected period.
5. Validated with TypeScript and repository diff checks.

## Completed transaction-entry modal checklist

1. Connected dashboard add-record actions to the Transactions page's income and
   expense modal, including add actions on Overview and the shared dashboard header.
2. Kept the shared header add action working when already on the Transactions page.
3. Reviewed the related code paths and checked diff formatting.

## Approved Growing Merchant team change plan

1. Replace configurable staff permissions with two access roles: Owner and
   Assistant. Assistants can record sales and payments, view stock, and see only
   their own entries and outstanding customers. Owner-only features include
   billing, staff management, reporting/profit, vault and price management,
   exports, and reversals.
2. Preserve accepted memberships and existing business records while adding
   owner-controlled disable/remove actions. Block assistants when their
   membership is disabled/removed or the owner's eligible subscription expires.
3. Enforce business boundaries, role permissions, and owner-only reversals in
   authenticated server and database paths; do not rely on navigation or hidden
   controls.
4. Keep the recorder and reversal actor, server timestamp, reason, and original
   entry link in immutable history. Preserve unknown legacy attribution as
   Unknown and bind offline entries to the user who recorded them.
5. Add an additive Supabase migration only after checking existing deployed
   schema compatibility. Validate direct API/RPC access, tenant isolation,
   membership/plan revocation, offline attribution, and owner audit visibility.

## Completed team page loading fix

1. When the team API reports that no active business exists, provision or
   reactivate the owner's business through the existing business endpoint and
   retry loading team data.
2. Keep other team API errors visible without triggering business provisioning.
3. Validate the team page change with TypeScript and diff checks.

## Completed team access migration compatibility fix

1. Preserve existing PostgreSQL argument defaults when replacing
   `has_business_module_permission`, using its catalog definition rather than
   assuming defaults or dropping the function.
2. Validate the migration text and repository diff; apply the migration to the
   Supabase project configured for this app.

## Completed assistant dashboard alignment

1. Match the owner dashboard's grouped navigation, sidebar, header, and sign-out
   confirmation flow in the assistant workspace.
2. Continue to show only modules and actions allowed by the current fixed
   assistant permissions; keep assistant-specific, business-scoped API checks.
3. Validate the layout and permission-gated actions with TypeScript and diff
   checks.

## Completed assistant sales workflow alignment

1. Use one paid/credit sale flow with a multi-product cart, quantity and stock
   validation, same-currency enforcement, and actual XOF exchange rates.
2. Support cash/transfer split payments and require an assigned, matching Cash
   Vault whenever cash is collected.
3. Support product-based and total-only NGN credit sales, initial split
   payments, customer contact details, and due dates through the existing
   permission-checked offline path.
4. Group assistant sales history by transaction or credit sale, matching owner
   history while keeping the view scoped to the assistant's own entries.
5. Keep assistant sale visibility and fixed permissions unchanged, and use
   catalog prices without granting assistants price-edit access.
6. Validate the changed pages with editor diagnostics.

## Completed team transaction attribution display

1. Show team members' names in Cash Vault movement activity instead of exposing
   a truncated user ID.
2. Resolve recorder names from the owner-authorized team API; keep a clear
   "Unknown team member" label and log lookup failures.
3. Validate the Cash Vault page with editor diagnostics.

## Cash Vault plan-limits implementation

1. Added plan-derived included vault provisioning and capacity synchronization,
   with no deletion of existing vault rows or purchase records.
2. Restricted incoming balance changes to plan-eligible vaults and enforced the
   Retail Starter three-vault and 300,000-unit limits in database functions and
   payment-order validation.
3. Kept withdrawals and reversals available when a vault is over capacity or
   no longer eligible for new deposits; surfaced the active state in owner and
   sales UI.
4. Added plan-specific limits to the pricing pages.
5. The migration is local only; apply it to the intended Supabase project and
   run the database integration checks before considering this slice deployed.

## Prepared Growing Merchant Cash Vault capacity correction

1. Added a Supabase migration to raise active Growing Merchant vaults to at
   least 500,000 NGN, without reducing higher stored limits or changing active
   Borderless Pro vaults.
2. Cash Vault screens already display and enforce the stored `capacity_limit`,
   so the migration corrects both the recorded limit and its displayed value.
3. The migration has not been applied to a remote Supabase project; verify the
   target project before applying it.

## Approved plan-entitlement implementation

1. Added a central Supabase entitlement table and current-plan functions that
   ignore queued subscriptions until their start date and revoke access at expiry.
2. Added owner-only, database-gated inventory insights for restock quantities
   and reversed-sale-aware fast/slow movement rankings over rolling 7- and
   30-day windows. Retail Starter keeps stock tracking and in-app warnings.
3. Added send-time low-stock email entitlement checks; ineligible queued emails
   are cancelled rather than delivered or retried.
4. Updated server and UI plan checks, plan stacking during payment fulfilment,
   and pricing copy.
5. The migration file is present locally but has not been applied to Supabase.
   Verify the target project before applying it; runtime features requiring the
   migration will remain unavailable until deployment.

## Dashboard responsiveness and plan-source audit

1. Shared dashboard plan access through one provider, deduplicated its request,
   and reused the current plan for 60 seconds before refreshing in the
   background.
2. Added user-scoped, 60-second stale-while-revalidate data caches for
   Overview, Inventory, Sales, Transactions, Reports, and Cash Vault. Explicit
   refreshes and data mutations continue to query current server data.
3. Plan entitlements and active subscriptions are fetched through the central
   plan-access API/helper; the admin plan mix now counts effective, unexpired
   subscriptions rather than the legacy `users.plan` field.
4. Static plan names and pricing remain presentation configuration. The
   Overview includes all retained Cash Vault balances and counts on every plan.
   The Assistant Cash Vault is outside the dashboard provider and still makes
   its own plan-access request. The shared provider starts with Retail Starter
   while loading and keeps that fallback after an initial access-request
   failure; this affects displayed labels, not server-side entitlement checks.
5. IDE diagnostics reported no errors in the modified dashboard/cache/plan
   files. A deployment build later exposed JSX in `lib/use-plan-access.ts`;
   the provider was renamed to `.tsx`. A subsequent type check found that the
   admin plan pagination helper expected `Promise` instead of Supabase's
   `PromiseLike` query builder; the helper now accepts `PromiseLike`. IDE
   diagnostics are clean, but a full production build has not been rerun after
   these fixes.

## Transaction export entitlement refresh

1. If the export API rejects an export with `upgradeRequired`, disable the
   client export action until the shared plan changes.
2. Reset the local denial when the provider reports a different plan, so a
   newly eligible plan can export without a page reload.
3. IDE diagnostics report no errors in the Transactions page.

## Instant operational data and export quotas

1. Persist user-scoped Overview, Inventory, Reports, and Cash Vault snapshots
   in IndexedDB, and restore Sales and Transactions snapshots while online as
   well as offline. Pages show saved data before starting background refreshes.
2. Sales and manual transactions are saved to the existing local queue first.
   Their forms no longer wait for network synchronization or a full data reload;
   one silent refresh reconciles a completed sync batch.
3. Cash Vault restores saved snapshots and applies confirmed movements locally
   without reloading all Cash Vault data. The offline queue notice is hidden
   when entries are synced and appears for offline queued work or failures.
4. Growing Merchant receives five transaction CSV exports per Monday–Sunday
   week in Africa/Lagos; Borderless Pro remains unlimited. A database-backed
   atomic quota check enforces the limit, and both pricing views state it.
5. The quota change requires applying
   `20270101030000_growing_merchant_export_quota.sql` after the central plan
   entitlement migration. The migration has not been applied remotely.

## Approved plan split and dashboard reporting update

1. Retail Starter keeps the basic Profit & Loss statement: recorded money in,
   money out, net operating result, sales summary, and transaction analysis.
   Growing Merchant and Borderless Pro unlock net margin, period comparisons,
   six-month trends, spending breakdowns, and detailed insights through the
   server-sourced `live_profit_loss` entitlement.
2. Added `end_of_day_summary` as a Growing Merchant entitlement; Borderless
   Pro inherits it by plan rank. Both pricing views advertise the in-app,
   owner-controlled end-of-day summary. Summary generation, settings, history,
   idempotency, and scheduling are still pending.
3. All owner and assistant dashboard period filters include an “All time”
   choice. Assistant Sales and Transactions use that label consistently;
   the owner Transactions page now filters and charts the full history.
4. Cash Vault policy, monthly statement-import quotas, and the end-of-day
   summary runtime remain to be implemented in separate, tested stages. The
   new entitlement change has not been applied to Supabase.
