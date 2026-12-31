# ADR-0010: Budgets belong to main categories and change from a month on

Status: Accepted | Date: 2026-12-31

## Context

The owner wants to know what is left to spend this month. Setting it up must take one visit, and changing a budget must not rewrite how past months went.

## Decision

1. **A budget belongs to a main category** and covers its subcategories.
2. **It applies from a month on.** Each change is a row with the month it starts. A month uses the latest row on or before it. A row without an amount means no budget from then on.
3. **Changes always start this month.** Past months can be read, not edited. Setting the amount it had before removes this month's row, so Undo leaves nothing behind.
4. **There is no separate overall budget.** The total is the sum of the categories that have one, compared only with the spending in those. The rest is shown apart as "Without a budget".
5. **Nothing carries over** to the next month.

## Alternatives

- **One row per category and month:** needs copying every month, and someone to do it.
- **Budgets for subcategories too:** more precise, but it raises the question of how both limits add up. It can be added later without changing the table.
- **Carrying over what is left:** harder to understand at a glance. It can be computed later from the same rows.

## Consequences

- No monthly task and no setup in January.
- Hiding a category, or placing it inside another, takes its budget out of the total.
