# ADR-0018: Money set aside is a budget of the account where it goes

Status: Accepted | Date: 2027-01-01

## Context

Budgets (ADR-0010) only cover spending. Saving and investing are not spending, because the money is still the user's, so nothing said how much to keep each month or whether it was kept. The owner wants to save for a house and, later, to pay its loan every month, and to know at the end of a month how much was really saved.

## Decision

1. **A budget can belong to a savings, investment or loan account**, as well as to a main spending category. It is the amount to move there each month. It uses the same table and the same rules: it starts this month, and past months keep theirs.
2. **Any record fills it.** What was moved is how much the balance of that account changed in the month, without starting balances and corrections. The gain of an investment is a correction, so it does not count.
3. **It is never spending**, and it is apart from the total of the budgets.
4. **The plan of the month** is the income received and the recurring income still to come, less the budgets, what was spent outside them and what is set aside. What is left has no plan.
5. **What was really saved** is income less spending, as before. It now says how much of it was moved, and how much stayed in the other accounts.
6. **Nothing moves by itself.** A transfer that repeats does that (ADR-0007).

## Alternatives

- **A spending category "Investments":** what the previous app had. It makes saving look like spending.
- **A plan for each savings goal:** a goal has no money of its own (ADR-0015), so what was moved could not be told apart. The form offers what the goals of an account need each month.
- **Typing the expected income:** one more number to keep up to date. Recurring income already says it.

## Consequences

- No migration. `budget.category_id` can be an account.
- Without a recurring salary, the plan only knows what was already received.
- The interest in the payment of a loan is spending, and is recorded as its fee. The rest is the transfer that lowers the debt.
- Hiding or deleting an account takes it out of the plan.
