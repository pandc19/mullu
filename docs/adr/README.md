# Architecture decision records

| ADR | Decision | Status |
|---|---|---|
| [0001](0001-expo-universal-app.md) | One Expo app for iOS, web and Android | Accepted |
| [0002](0002-digitalocean-postgres.md) | Own API with PostgreSQL, tested on the shared droplet | Accepted |
| [0003](0003-double-entry-ledger.md) | Double-entry ledger behind a simple interface | Accepted |
| [0004](0004-online-first-with-outbox.md) | Online-first with a cache and outbox | Accepted |
| [0005](0005-ai-explains-code-computes.md) | Code computes, AI explains | Accepted |
| [0006](0006-workspaces-from-day-one.md) | Workspaces from day one | Accepted |
| [0007](0007-recurring-rules-and-occurrences.md) | Recurring rules, versions and occurrences | Accepted |
| [0008](0008-testing.md) | Three test suites, one real database | Accepted |
| [0009](0009-recurring-in-the-app.md) | Recurring payments record themselves when the app is opened | Accepted |
| [0010](0010-budgets.md) | Budgets belong to main categories and change from a month on | Accepted |
| [0011](0011-charges-inside-the-expense.md) | Charges are part of the expense they come with | Accepted |
| [0012](0012-money-others-pay.md) | Money that others pay for an expense lowers that spending | Accepted |
| [0013](0013-people-who-pay-every-month.md) | People who pay every month are a list, not a recurring payment | Accepted |
| [0014](0014-charges-on-income.md) | An income can have charges too | Accepted |
| [0015](0015-savings-goals.md) | The balance of an account fills its savings goals | Accepted |
| [0016](0016-fees-of-repeating-transfers.md) | A repeating transfer keeps its fee with the charges of the series | Accepted |
| [0017](0017-splitting-an-expense.md) | What people owe for an expense is a list, not money | Accepted |
| [0018](0018-money-set-aside.md) | Money set aside is a budget of the account where it goes | Accepted |
| [0019](0019-installments.md) | An installment counts in its month, and the card owes everything | Accepted |

Copy [template.md](template.md) for new records. Statuses: Proposed, Accepted, Superseded by ADR-NNNN.
