# ADR-0007: Recurring rules, versions and occurrences

Status: Accepted | Date: 2026-12-30

## Context

Recurring payments are the owner's main complaint about the current app:

- Deleting a rule leaves its past records without saying what they were for.
- Changing a date or amount does not make clear whether it affects the past, the future or both.
- A month deleted by mistake cannot be brought back.

The export supports this. Records point to rules that no longer have a definition anywhere, and months covered by a credit were entered as zero.

## Decision

Separate three things:

1. **Rule:** the identity of the commitment, such as "Internet". It is ended or archived, never erased while it has history.
2. **Rule version:** amount, account, category and schedule, valid from a given date. A price change adds a version.
3. **Occurrence:** one row per due date, with its own state: pending, posted or skipped. It may override the amount, date or account for that month only.

When an occurrence is posted, the transaction **copies** the name, merchant, category and amount. It also keeps a link to the rule. The history therefore stays readable whatever happens to the rule.

### Editing

Every change to a recurring item asks one question:

| Choice | Effect |
|---|---|
| Only this one | Override on that occurrence |
| This and future ones (default) | New rule version from that date |
| All, including past ones | New values for past records too, after a preview of what changes |

Changing how often a payment repeats is only offered for "this and future ones". Skips and one-off changes after that point no longer have a matching month, so the preview lists them before they are cleared.

Reconciled records are left out of "all" unless the user includes them explicitly.

### Deleting

| Action | Effect |
|---|---|
| Delete one month | Occurrence becomes skipped and its transaction is voided. The month stays visible as skipped, with **Restore** |
| Stop the rule | Ends it from a date. History is untouched, and it can be resumed |
| Delete the rule and its history | Separate, explicit action. Goes to the trash first |

Each deletion also offers immediate **Undo**.

### Dates

An occurrence is identified by its position in the series (first, second, third), not by its date. Moving a rule from the 15th to the 20th therefore keeps every skipped month and one-off change attached to the right month. The actual payment date can differ from the due date, so a bill due on the 1st and charged on the 4th still belongs to the right month. In months without the chosen day, the last day is used.

## Alternatives

- **Generate plain transactions from a template:** simple, but causes exactly these problems.
- **Compute occurrences on the fly from the schedule:** less storage, but changing the schedule loses skipped months and overrides.

## Consequences

- Past, present and future are handled the same way, and mistakes are reversible.
- Installment purchases reuse occurrences with a fixed number of payments.
- More states to test: this needs thorough unit tests, especially edits after a skip or override.
