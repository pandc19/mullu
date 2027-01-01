# ADR-0013: People who pay every month are a list, not a recurring payment

Status: Accepted | Date: 2026-12-31

## Context

Some people pay the owner their part every month, for example of shared subscriptions. The app should remember them and say who has not paid. They don't pay on a fixed day: some pay late, some early, and some pay two months at once. The owner wants to confirm every payment.

Recurring payments (ADR-0007) are built around a due date. Each one must fall after the one before, they can be overdue, and they can record themselves. None of that fits.

## Decision

1. **A `payer` is a person, a usual amount, a spending category and an account**, from a given month on.
2. **Each month is paid or not.** There is no due date. A month is paid when it has a posted record that points to the payer and to that month (`payer_id`, `payer_month`).
3. **Nothing records itself.** The user confirms each payment, in one tap with the usual amount and today's date, or changing the amount, date, account or month first.
4. **The record is ordinary money from others (ADR-0012):** it lowers its category in the month it arrives, even when it is for another month. Deleting it makes the month wait again.
5. **A month can be paid up to one month early**, and only once. The database enforces the second.
6. **A month can be marked as not paying**, and asked for again. Removing a person keeps what they paid. Both offer Undo.

## Alternatives

- **A recurring income that asks first:** reuses code, but brings due dates, "overdue" and an order between payments, which would have to be switched off one by one.
- **Accounts for what each person owes (A8):** follows debts to the cent. More than is needed to know who has not paid.

## Consequences

- Any amount marks the month as paid. Somebody who pays half is not followed for the rest.
- A new usual amount also applies to earlier months that are still waiting.
- It answers two points ADR-0012 left open: money for a category that repeats, and who has not paid.
