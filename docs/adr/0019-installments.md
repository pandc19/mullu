# ADR-0019: An installment counts in its month, and the card owes everything

Status: Accepted | Date: 2027-01-01

## Context

The bank lets the owner pay a purchase in months (*diferidos*), often with interest, and sometimes puts several purchases together. The whole debt and the whole use of the limit are there from the first day, but each statement only asks for one part. The owner divides a purchase so that it does not use up one month's budget, so each part has to count as spending in its own month.

## Decision

1. **The purchase stays as it is**, whole, on its date, as the bank shows it. The card owes all of it and its limit goes down by all of it.
2. **A plan** (`installment_plan`) has one or more purchases of the same card (`installment_purchase`), a number of months, a first month and, with interest, the amount the bank asks for each month.
3. **The app adds entries of its own** to the ledger. They move money only between categories and a system account, "Installments to come":
   - one `deferral` for each purchase, on its date, takes it out of the spending of that month. It is never shown;
   - one `installment` for each month, on its first day, counts a part of every purchase in its own category, and the interest. Only the interest is new debt on the card.
4. **The interest is what is left** of the monthly amount after the parts, so each month is exactly what the bank asks for.
5. **A month is counted when it comes**, when the app is opened, like recurring payments. Nothing is dated in the future.
6. **These entries can always be made again** from the plan and its purchases. Changing the plan replaces them, and taking it out deletes them. They can't be edited one by one.
7. **The amount and the card of a purchase in a plan can't change**, and one of several can't be deleted: it has to leave the plan first. Its name, category and date can change.
8. **To pay on a card** leaves out the parts of months after the last cut-off.

## Alternatives

- **Recurring payments with a fixed number of times**, as ADR-0007 foresaw: simple, but the card would not owe the whole purchase, and its available limit would be wrong.
- **All of it as spending on the first day:** nothing new in the ledger, but one laptop would break the budget of its month, which is what installments avoid.
- **Working out the months in each report:** no extra entries, but every total, budget and average would need the same rule.

## Consequences

- Budgets, averages and every month's spending are right without changes, because they read the ledger.
- The list of a month shows the whole purchase, marked "in 6 installments", and its part. The month's total counts only the part.
- A purchase that repeats can't be in installments.
- Paying a plan early is not followed: take it out, or change the number of months.
- The interest of a month is counted on its first day, not on the day the bank adds it.
