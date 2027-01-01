# Roadmap

Phases are ordered by dependency. Each one ends with something usable and a clear exit test.

## Phase 0: Ledger and import

- Monorepo, CI, local PostgreSQL, database schema, row-level security
- Clickable prototype of quick entry and the recurring timeline, tried on a phone
- `core` package: money, postings, balances, recurrence
- Budget app importer, run from the command line

**Done when:** the 2026 history imports, every account balance matches the old app, and a second import changes nothing.

**Progress, 2026-12-30**

- [x] Ledger, recurrence rules, database rules and importer, with tests
- [x] 2026 history imported locally; yearly spending equals an independent calculation from the spreadsheet; a second import adds nothing
- [x] Every balance compared with the old app by the owner: all match
- [x] Prototype and brand approved by the owner
- [x] Unit, integration and end-to-end tests ([testing](guides/testing.md))
- [x] Prototype of setup: recurring payments, categories, subcategories, English and Spanish
- [ ] Setup tried on a phone by the owner
- [x] Repository on GitHub with CI running

## Phase 1: Daily use

- [Test deployment](deployment.md) on the shared droplet, with a tested backup restore
- English and Spanish from the first screen; categories and subcategories
- Sign-in, accounts, quick entry, transfers with fees, credit cards, cash
- Recurring rules with safe edits, skip and restore, monthly budgets, reports, search, export
- Installed on the phone as a web app at first, then as a native iOS build

**Done when:** the owner has used only this app for 30 days.

**Progress**

- [x] Sign-in, quick entry, repeat, transfers with fees, credit cards, trash and undo
- [x] Accounts, categories and subcategories; English and Spanish
- [x] Docker image, built and started in CI
- [ ] Test deployment, with a tested backup restore
- [x] Accounts in sections, settings as a menu, and every record month by month
- [x] Each account opens with its records, and has an icon or the user's own picture (adding a picture needs the web app until the iOS build has its own picker)
- [x] Recurring payments in the app, transfers included, with a list of common services
- [x] A past year brought into a budget in use, to compare with it ([import](guides/import-past-year.md))
- [x] Editing a record
- [x] Monthly budgets, and charts by category and by month
- [x] Search and export
- [x] Taxes and fees that come with an expense
- [x] Entry without a connection, sent later
- [x] A guide in the app, updated with every feature
- [x] What is left to spend until the next salary
- [x] Savings goals
- [x] Limit and dates of credit cards
- [x] Monthly average of each category, to choose budgets
- [x] Splitting an expense, and who still owes their part
- [x] Money to set aside each month, and what was really saved
- [x] Purchases in installments, one or several together
- [ ] Native iOS build

## Phase 2: Insight

- Merchant rules
- AI: monthly review, savings plan, questions, text entry, category suggestions

**Done when:** AI figures match the SQL totals in every evaluation case, and the owner finds the monthly review useful two months in a row.

## Phase 3: Less typing

- Statement import, receipt capture, voice entry
- Forwarded bank emails to draft transactions
- Home screen widget and Siri shortcut

**Done when:** at least half of new transactions need only confirmation.

## Phase 4: SaaS (only after validating demand)

- Production hosting decided and tested
- Onboarding, billing, shared workspaces, Android release
- Account deletion, privacy documents, legal review, monitoring, support
- Full offline sync, if usage shows it is needed

**Done when:** people outside the owner's circle pay and stay.

## Main risks

| Risk | Response |
|---|---|
| Building for too long before using it | Phase 1 contains only P0 requirements |
| Entry becomes slow or confusing | Time it on a phone in every phase; experience principles outrank features |
| Manual entry fatigue | Rules and companion charges first, capture features in phase 3 |
| Wrong AI figures destroy trust | Code computes, AI explains; every figure links to its transactions |
| Crowded market | Focus on several banks, installments, shared spending and Spanish; validate before phase 4 |
