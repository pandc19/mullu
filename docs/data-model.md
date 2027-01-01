# Data model

Status: accepted, 2026-12-30. See [ADR-0003](adr/0003-double-entry-ledger.md) for the reasoning.

## Core idea

Each **transaction** has two or more **postings**, and the postings add up to zero. Money always leaves one place and arrives in another. The user sees "expense", "income" and "transfer"; postings stay behind the scenes.

Accounts have a class:

| Class | Examples | Shown to the user as |
|---|---|---|
| Asset | Bank, cash, investments | Account |
| Liability | Credit card, loan | Account |
| Expense | Food, transport, bank fees | Category |
| Income | Salary, interest | Category |
| Equity | Opening balances, adjustments, imported records without an account | Hidden |

Sign convention: positive increases assets and expenses. Money coming from income, liabilities or equity is negative.

## Worked examples

**Dinner for $25 on a card, of which a friend owes $5**

| Posting | Amount |
|---|---|
| Expense: Dining | +25.00 |
| Liability: Credit card | -25.00 |

The $5 is a `share` of the dinner, and moves nothing yet. When the friend pays:

| Posting | Amount |
|---|---|
| Asset: Bank | +5.00 |
| Expense: Dining | -5.00 |

It never counts as income ([ADR-0017](adr/0017-splitting-an-expense.md)).

**Laptop for $600 in 6 months of $108** ([ADR-0019](adr/0019-installments.md)). The purchase is a normal expense on the card. An entry with its same date, never shown, takes it out of that month:

| Posting | Amount |
|---|---|
| Expense: Electronics | -600.00 |
| Equity: Installments to come | +600.00 |

And each month, when it comes:

| Posting | Amount |
|---|---|
| Expense: Electronics | +100.00 |
| Equity: Installments to come | -100.00 |
| Expense: Bank fees (charge) | +8.00 |
| Liability: Credit card | -8.00 |

**Transfer of $100 with a $0.40 fee**

| Posting | Amount |
|---|---|
| Asset: Savings | +100.00 |
| Expense: Bank fees | +0.40 |
| Asset: Checking | -100.40 |

**A friend pays $10 for their part of a $30 dinner** ([ADR-0012](adr/0012-money-others-pay.md)). A record of its own, linked to the dinner:

| Posting | Amount |
|---|---|
| Asset: Bank | +10.00 |
| Expense: Dining | -10.00 |

**Subscription of $10 with 15% VAT and an operating cost of $0.35** ([ADR-0011](adr/0011-charges-inside-the-expense.md))

| Posting | Amount |
|---|---|
| Expense: Subscriptions | +10.00 |
| Expense: Tax on digital services (charge, 15%) | +1.50 |
| Expense: Bank fees (charge) | +0.35 |
| Liability: Credit card | -11.85 |

**Salary of $1,000 from which the bank takes $20** ([ADR-0014](adr/0014-charges-on-income.md))

| Posting | Amount |
|---|---|
| Income: Salary | -1,000.00 |
| Expense: Bank fees (charge) | +20.00 |
| Asset: Bank | +980.00 |

**ATM withdrawal:** cash +50, checking -50. Not spending until the cash is used.

**Investing:** brokerage +500, checking -500. It counts as saving.

**Card payment:** card +300, checking -300. The purchases were already counted.

## Tables

```mermaid
erDiagram
  WORKSPACE ||--o{ MEMBER : has
  WORKSPACE ||--o{ ACCOUNT : owns
  WORKSPACE ||--o{ TRANSACTION : owns
  TRANSACTION ||--|{ POSTING : contains
  ACCOUNT ||--o{ POSTING : receives
  ACCOUNT ||--o| CARD_TERMS : "if credit card"
  MERCHANT ||--o{ TRANSACTION : names
  RECURRING_RULE ||--|{ RULE_VERSION : "changes over time"
  RECURRING_RULE ||--o{ OCCURRENCE : schedules
  OCCURRENCE |o--o| TRANSACTION : becomes
  ACCOUNT ||--o{ BUDGET : limits
  ACCOUNT ||--o{ GOAL : fills
  TRANSACTION ||--o{ SHARE : "is owed by others"
  INSTALLMENT_PLAN ||--o{ INSTALLMENT_PURCHASE : divides
  TRANSACTION ||--o{ INSTALLMENT_PURCHASE : "is divided by"
  IMPORT_BATCH ||--o{ IMPORT_ITEM : contains
```

| Table | Main fields |
|---|---|
| `workspace` | name, base currency, time zone, locale |
| `member` | workspace, user, role |
| `account` | class, kind, name, starter key, parent, currency, icon, colour, used first, counts in the total, archived (hidden), deleted (in no list or total; its records stay) |
| `account_image` | account, small JPEG (40 KB at most) |
| `card_terms` | credit limit, statement day, last day to pay. Each can be empty, the two days together |
| `transaction` | description, local date, timestamp, status (draft, posted, void), merchant, note, source, `pays_back` (the expense it pays for; empty when it is for a whole category), `payer_id` and `payer_month` (who pays every month, and for which month), `plan_id` and `plan_seq` (only in the entries of a plan of installments) |
| `payer` | name, usual amount, account, spending category, `since` (first month), `skipped` (months they don't pay), archived ([ADR-0013](adr/0013-people-who-pay-every-month.md)) |
| `share` | expense, name, amount, `paid_by` (the record of their payment), dropped (they won't pay). It waits while it has no posted payment and is not dropped ([ADR-0017](adr/0017-splitting-an-expense.md)) |
| `goal` | name, target, account, `by_month`, `position` (the lowest is filled first), archived. What it has is not stored ([ADR-0015](adr/0015-savings-goals.md)) |
| `posting` | transaction, account, amount in minor units, currency, `charge` (comes with an expense or an income), `rate` (its percentage, in hundredths), reconciled |
| `merchant` | name, aliases, default category |
| `tag`, `transaction_tag` | labels from an import. The app does not show them |
| `recurring_rule` | name, start, end, archived, `auto_from` (records itself from that day; empty means ask), `undo` (how it was before its last change) |
| `rule_version` | rule, valid from, amount, account, `category_id` (the category or, for a transfer, the account that receives), schedule, `charges`. `auto_post` is no longer used |
| `occurrence` | rule, due date, status (pending, posted, skipped), overrides, skip reason, transaction |
| `installment_plan` | card, name, number of months, first month, `monthly` (what the bank asks for, null without interest), category of the interest, archived. Its entries in `transaction` have its `plan_id` ([ADR-0019](adr/0019-installments.md)) |
| `installment_purchase` | plan, expense. An expense is in one plan in use at most |
| `budget` | `category_id` (a main category, or the account where money is set aside, [ADR-0018](adr/0018-money-set-aside.md)), first month, amount (empty: no budget from then on) |
| `import_batch`, `import_item` | source, external ID, resulting transaction |
| `ai_run` | feature, model, tokens, cost, user feedback |

All tables except `workspace` carry `workspace_id`. Users, sessions and passwords live apart, in the `auth` schema, which Better Auth manages.

## Rules the database enforces

1. Postings sum to zero per transaction and currency, checked at commit.
2. Amounts are `bigint` minor units. No floats.
3. A posting's currency matches its account's currency.
4. A posting, its transaction and its account belong to the same workspace.
5. `(workspace_id, source, external_id)` is unique for imports.
6. `(rule_id, seq)` is unique for occurrences. `seq` is the occurrence's position in the series.
7. Posted transactions are voided, not deleted, except when the user erases their data. Voided items can be restored.
8. A recurring rule with history cannot be deleted; it is ended or archived.
9. A posted transaction keeps its own description and category, so it never depends on its rule to be understood.
10. A category has at most one level above it, of the same class. Hiding one keeps its records.
11. An account's type can change only between places that hold money, or between debts (checked by the API).
12. A person can read which workspaces they belong to, and nothing else, before one is chosen.

A starter category keeps a key until the user renames it, so its name follows the language.

Editing a posted transaction (not built yet) replaces its postings in one database transaction and keeps an audit record.

## Definitions used in every report

- **Spending:** sum of expense postings. Refunds, and what others pay for an expense or a category, reduce it in the month they arrive. Transfers, investments and card payments are excluded.
- **Budget:** spending in a main category and its subcategories, against the latest amount set on or before that month. Hidden categories have none ([ADR-0010](adr/0010-budgets.md)).
- **Set aside:** how much the balance of a savings, investment or loan account changed in the month, without `opening` and `adjustment`, against its budget.
- **Left without a plan:** income received this month and recurring income still to come in it, less the budgets, what was spent over or without one, and the larger of what is planned and moved in each account where money is set aside.
- **Average of a category:** its total, with its subcategories, in the full months of a year, divided by all those months. They start with the oldest record, when it is in that year, and the current month never counts. Months without spending do count, so the averages add up.
- **Income:** sum of income postings with the sign reversed. What others pay is excluded once it is linked to an expense or is in a spending category ([ADR-0012](adr/0012-money-others-pay.md)).
- **Savings rate:** (income - spending) / income.
- **Net worth:** sum of asset and liability balances.
- **Corrected balance:** the difference is posted against equity, as an `adjustment` dated today or as another `opening` on the day the account started. Neither is income or spending. An `opening` is not listed as a record. In an investment, whatever is not an `opening` or a `transfer` is its profit or loss.
- **To pay on a card:** what was owed at the end of the last cut-off day, less all the money that came in since, and never below zero. The cut-off day itself is still open until it ends. The starting balance counts as owed by then. Purchases in installments leave out the parts of later months.
- **Backup file:** one hidden sheet per tenant table, with every row as text and amounts in minor units. A new tenant table must be added to `backupTables`; a test fails otherwise.

## Dates and currencies

Reports group by local date, stored separately from the UTC timestamp, so an evening purchase does not shift to the next day.

The first version uses one currency in the interface, but currency is stored on every account and posting. Conversions between currencies will go through an exchange account so each currency still sums to zero. That needs its own ADR before it is built.
