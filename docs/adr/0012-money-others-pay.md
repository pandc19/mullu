# ADR-0012: Money that others pay for an expense lowers that spending

Status: Accepted | Date: 2026-12-31

## Context

The owner pays for things others share, such as subscriptions and dinners, and gets their part or all of it back. As income, this inflates both what was earned and what was spent, and a budget compares against money that was never theirs to pay.

## Decision

1. **It is a record of its own**, with its date, its account and who paid. `transaction.pays_back` points to the expense.
2. **Its other side is the category of the expense**, so it lowers the spending there and is not income. In the ledger it is an `income` transaction against an expense category.
3. **It counts in the month when the money arrived.** A past month never changes because somebody paid late.
4. **Several people can pay for one expense.** The expense shows how much came back and what is left as the user's.
5. **It follows its expense** to another category, Undo included. Its own category can't be changed.
6. **It can be for a whole category instead**, such as somebody's part of several subscriptions. It lowers that category and points to no expense.
7. **Saying what it is for is optional.** Without it, the money stays in the income category "Paid by others", and can be linked later. That is also how imported records are linked.
8. **It never repeats by itself.** People who pay every month are a list of their own, and the user confirms each payment ([ADR-0013](0013-people-who-pay-every-month.md)).

## Alternatives

- **An income category only:** what there was. Simple, but the totals are wrong.
- **Lowering the amount of the expense:** loses what the bank statement says and who paid.
- **Accounts for what each person owes (A8):** right for splitting a bill and following debts. It asks for a decision when the expense is recorded, which is slower. It can be added later for who still owes.

## Consequences

- A category can go below zero in a month when more came back than was spent.
- Deleting the expense leaves the money that came in, because it did come in.
- Mullu says who has not paid only for people who pay every month (ADR-0013).
