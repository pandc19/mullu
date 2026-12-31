# ADR-0009: Recurring payments record themselves when the app is opened

Status: Accepted | Date: 2026-12-31

## Context

[ADR-0007](0007-recurring-rules-and-occurrences.md) defines rules, versions and occurrences. Building the screens left four questions open: when a due payment becomes a record, how a transfer repeats, how Undo works, and how a retry after a lost connection does no harm.

## Decision

1. **Due payments are recorded when the app is opened**, before the book is read, and before any change. The rule is locked while this happens, so two devices can't record a payment twice. Each record is dated on its due date, not on the day the app was opened.
2. **A rule records itself or asks.** `auto_from` holds the day from which it records itself. Payments due before that day, and every payment of a rule that asks, wait as "Due". Switching a rule to automatic therefore never fills in old months by surprise. Imported rules ask.
3. **A transfer keeps the account that receives in `rule_version.category_id`.** In the ledger, a category and an account are both the other side of the record, so the type follows from its class. A repeating transfer has no fee yet.
4. **Undo takes back only the last change.** The rule keeps a copy of how it was before that change. If something else changed since, Undo is refused instead of guessing.
5. **Every change carries an ID made by the app.** Sending the same change again has no further effect.
6. **Deleting a series lets go of its records.** They become ordinary records, which is safe because each one has its own name, category and amount. A month skipped earlier moves to the trash. The rule is archived so Undo can join them again, unless one of those records changed in the meantime. ADR-0007's "delete the rule and its history" is not built.

## Alternatives

- **A daily job:** another process to run and watch on a small server. Nobody sees the balance between two visits, so the result is the same. Notifications would need one.
- **A separate column for the receiving account:** clearer to read, but two columns that must never both be set.
- **A full history of changes per rule:** allows undoing several steps, which nobody asked for. The versions and records already keep the history that matters.

## Consequences

- Nothing runs in the background, and staging needs no scheduler.
- A report or notification made without opening the app must record due payments first.
- `rule_version.auto_post` is unused. A later deployment removes it.
