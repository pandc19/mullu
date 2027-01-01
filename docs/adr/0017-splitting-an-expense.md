# ADR-0017: What people owe for an expense is a list, not money

Status: Accepted | Date: 2027-01-01

## Context

The owner pays for a dinner and the others pay their part later, or never. The app has to remember who owes what. ADR-0012 already records the money when it arrives, and left open how to follow who still owes.

## Decision

1. **The expense keeps its whole amount**, as the bank shows it. It can have a `share` for each person who owes a part: a name and an amount.
2. **A share is not money.** It is in no balance, total or budget. All of the expense is the user's spending until somebody pays.
3. **A payment is the record of ADR-0012.** It lowers the category of the expense in the month when it arrives. The share points to it (`paid_by`), and waits again if that record is deleted.
4. **Paying less splits the share in two:** the part that is paid and the one that still waits. Paying more settles it.
5. **A payment for several expenses is one record for each**, the oldest first, saved together and undone together.
6. **People are names, not accounts.** The same name, whatever its capitals, is the same person.
7. **A share can be dropped** when they won't pay, with Undo. Nothing else changes, because the spending was already the user's.
8. **An expense that repeats is not split.** People who pay every month have their own list (ADR-0013).

## Alternatives

- **An account for what each person owes:** spending would be right from the first day, and a debt would be part of what the user has. But it would count money that may never come, past months would change when somebody doesn't pay, and there would be two ways of recording the same payment.
- **Lowering the expense at once:** it no longer matches the bank, and forgets who owes.

## Consequences

- A budget shows the whole dinner until the others pay, and a later month goes down if they pay late.
- What the user owes to others is not followed. It is recorded when they pay it.
- Changing the amount of an expense does not change its shares.
