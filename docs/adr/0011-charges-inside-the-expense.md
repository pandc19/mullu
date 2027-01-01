# ADR-0011: Charges are part of the expense they come with

Status: Accepted | Date: 2026-12-31

## Context

A subscription from abroad costs more than its price: 15% VAT, and sometimes an operating cost that the bank decides. In the old app each one was a separate record typed by hand, about one in five records. The owner wants to add them once, see both parts, and have them remembered each month.

## Decision

1. **A charge is one more posting of the same transaction**, marked with `charge`, in its own category. The account loses the whole amount; each category gets its part. Editing, deleting, restoring and searching the record include it.
2. **A charge is a percentage or a typed amount.** `rate` keeps the percentage in hundredths of a percent. When the price changes, the server works out the charge again and rounds half a cent up. A typed amount stays until someone changes it.
3. **A series remembers its charges** in `rule_version.charges`, and one payment can have other ones in `occurrence.override_charges`. They follow the same choices as any change: only this one, this and future ones, or all.
4. **Only expenses have charges.** A transfer keeps its fee as before (ADR-0003).
5. **The screen offers two:** the tax on digital services (15%) and one typed cost. The API accepts up to four, in any spending category.
6. **Imported records stay as they are.** Their charges were separate records, and the totals are the same.

## Alternatives

- **A separate record linked to the expense:** closer to some bank statements, but two things to keep in step on every edit, and two lines for one purchase.
- **Rules that add charges by themselves** (`charge_rule`, for example by merchant): guesses wrong in silence. Remembering them in the series covers the payments that repeat.
- **A table for the charges of a series:** foreign keys, for a list of one or two items that is always read and written whole. The API checks the categories instead.

## Consequences

- `amount` is the price and `total` is what left the account. Lists show the total.
- The category of a record is its only category posting without `charge`.
- Categories are hidden and not deleted, so a remembered charge always finds its category. The one exception, taking an import out, checks for it.
- If the tax rate changes, records and series keep the rate they were saved with.
