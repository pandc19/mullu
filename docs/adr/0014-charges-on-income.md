# ADR-0014: An income can have charges too

Status: Accepted | Date: 2027-01-01

## Context

Some banks take a fee when money arrives, for example a salary from abroad. ADR-0011 gave charges only to expenses, so the owner had to record the salary and the fee apart, every month.

## Decision

This replaces point 4 of [ADR-0011](0011-charges-inside-the-expense.md). The rest of it stays.

1. **An income can have charges.** `amount` is what was sent and `total` is what arrived: the amount less its charges.
2. **The whole amount is income, and the charge is spending** in its own category. What banks take over a year can be seen, and the salary is the real one.
3. **The charges must be less than the income.** In a series this is checked for every payment when it is saved, because one that records itself would fail each time the app is opened.
4. **What others pay for an expense (ADR-0012) has no charges.** Everything in that record lowers the spending of one category.
5. **The screen offers one typed cost,** and no tax: the one on digital services is for purchases.

## Alternatives

- **Record only what arrived:** one step less, but it hides the fee and understates the income.
- **Type what arrived and add the fee to it:** the bank often shows both lines, the whole amount first, so typing that one is copying.

## Consequences

- Transfers still keep their fee apart (ADR-0003).
- No change in the database: a charge is already a posting marked with `charge`.
