# COMPOUND

Personal finance and capital-management app focused on cash-flow control, deliberate saving, and long-term asset tracking.

## Stack
- React + TypeScript + Vite
- Capacitor Android shell (application ID: `com.deniz0706.compound`)
- Installable PWA for iPhone Safari (GitHub Pages deployment)
- IndexedDB local persistence (repository abstraction)
- Vitest for financial-domain and repository tests

## Current prototype
- Create cash, bank, savings, and investment accounts with opening balances.
- Record income, expenses, and same-currency transfers.
- Edit and soft-delete transactions.
- Search transactions and filter by type or account.
- Add custom income and expense categories; protect categories referenced by existing transactions or budgets from deletion.
- Create, edit, and delete monthly TRY category budgets; compare limits with categorized spending.
- Track dated payment obligations in TRY, USD, or EUR; mark them pending or paid.
- Configure credit-card statement closing day, payment due day, and a user-defined minimum-payment percentage; show an explicitly labelled estimate.
- Create 2–36-part credit-card installment schedules with exact minor-unit allocation and month-end-safe due dates; track each planned installment without double-counting the purchase or automatically changing balances.
- Calculate spendable balances by currency after reserving all pending obligations; never combine currencies using an implicit exchange rate.
- Save percentage-based TRY income allocation rules for daily spending, emergency reserve, and investable capital; reserve obligations due this month before splitting the remainder.
- Create weekly, monthly, or yearly recurring income/expense templates; explicitly convert or skip each due occurrence, with duplicate-safe atomic schedule advancement.
- Create emergency-reserve and investment-capital goals linked to dedicated non-credit accounts;
- Simulate compound growth from starting capital, monthly contributions, an assumed annual return, and duration, with an annual growth chart; simulation never changes real account balances; calculate live progress, remaining amount, and optional target date from the linked account balance; estimate the monthly contribution needed to reach a dated target (without assuming investment returns), and derive monthly balance, contribution, and withdrawal history from linked-account transactions.
- View TRY account balances, monthly income/expenses, and recent activity.
- Store data locally in IndexedDB; no account or cloud service is required.

The UI and workflows are an early prototype. Automatic reference rates can be imported on demand from Frankfurter's ECB series; they are daily mid/reference rates, not bank buy/sell quotes. Goal contribution history and automated allocation execution/reconciliation, recurring obligations, asset valuation, export/restore and cloud sync are not implemented yet. Capital goals currently read the full balance of one dedicated linked account; use a separate account for each goal to avoid counting the same money twice. Income allocation is a planning simulation only; it does not move money between accounts. The current preview uses recorded TRY income and pending TRY obligations due in the current calendar month. Installment schedules are currently a manual planning tracker; marking a part paid does not create a bank-to-card transfer, which must be recorded separately. The spendable-balance figure is a manual planning estimate based on recorded account balances and pending obligations, not a bank-verified available balance. Budgets currently support TRY and the current calendar month only. The overview's consolidated net-worth figure is converted to TRY using saved historical rates. If any account currency has no applicable rate, the total is marked incomplete rather than silently omitting that account.

## Development
- `npm install`
- `npm run dev`
- `npm test`
- `npm run build`

The first release is local-only: no sign-in, Supabase integration, or cloud sync. The hosted PWA serves the app shell only; financial records remain in the device's IndexedDB. Records are designed for future sync using UUIDs and canonical timestamps.

## Android
After dependencies are installed:
- `npm run build`
- `npx cap add android` (one-time platform generation)
- `npx cap sync android`
- `npx cap open android`

Release signing must use a private keystore that is never committed to this repository. Keep the application ID stable for in-place upgrades.


## Signed Android updates
The Android package ID is `com.deniz0706.compound`. Every installable APK must be signed with the same private release keystore; never commit that keystore or its passwords.
Add these GitHub Actions repository secrets once:
- `COMPOUND_KEYSTORE_BASE64`: the Base64 contents of the private JKS keystore.
- `COMPOUND_KEYSTORE_PASSWORD`: keystore password.

The workflow uses the fixed alias `compoundrelease` and the same password for the private key. The package ID is `com.deniz0706.compound`; keep it unchanged after the first distributed release.

Pushes to `main` run tests only. To produce the single signed APK, run the **Verify and build signed Android APK** workflow manually or push a version tag such as `v0.1.1`. Download the sole `COMPOUND.apk` artifact and install it over the existing app. The workflow assigns an increasing Android versionCode. Keep an offline backup of the JKS file and its passwords: losing them prevents future in-place updates.
