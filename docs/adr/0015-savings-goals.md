# ADR-0015: The balance of an account fills its savings goals

Status: Accepted | Date: 2027-01-01

## Context

The owner wants to save for things and see how close they are. Setup and daily use must stay quick, and figures must match the real balances.

## Decision

1. **A goal is a name, an amount, an account and, optionally, a month.** The account is a savings or investment one, where money is kept and not spent.
2. **Nothing is recorded for a goal.** What the account holds fills its goals one after another, in an order the user can change. What a goal has is worked out each time and never stored.
3. **With a month, the app says what to save each month:** what is missing over the months left, this one and the last included, rounded up.
4. **A goal never changes the ledger.** Removing one leaves the money where it is, and offers Undo.
5. **An account with goals can't be deleted,** like one that a recurring payment uses.

## Alternatives

- **Assign each deposit to a goal:** lets several goals grow at once, but adds a question to every transfer, and what is assigned drifts from the balance after a correction or a withdrawal.
- **One account per goal:** simple, but banks don't work that way, and the accounts would not match theirs.

## Consequences

- Goals in one account fill in turn, not at the same time. Sharing by percentage can be added later without changing what is stored.
- After using the money, the user removes the goal. Until then, the goals after it look emptier.
- A loss in an investment empties its last goal first.
