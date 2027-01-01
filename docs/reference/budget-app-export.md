# The Budget app's export

What its file holds and how it maps to our model. To run an import, see [Local setup](../guides/local-setup.md#import-from-the-budget-app) or [Importing a past year](../guides/import-past-year.md).

Based on a real export: format `com.budget.portable-xlsx`, schema version 7, app version 1.17.7. This format is undocumented, so meanings marked **inferred** come from checking the data.

## Before importing

The first export covered 2026 only. Later ones hold the full history, including records from before the old app had accounts (trap 14). Put files in `data/`, which git ignores.

## Sheets

| Sheet | Maps to |
|---|---|
| `_Manifest` | Version check, time zone, base currency, expected row counts |
| `Accounts` | `account`, `card_terms` |
| `Categories`, `Subcategories` | Expense and income accounts, two levels |
| `Records` | Income and expense transactions |
| `AccountTransactions` | Transfers, fees, balance adjustments |
| `SubscriptionModels` | `recurring_rule` |
| `SubscriptionRecords` | Expense transactions |
| `RecordLabels` | Tags |
| `Ledgers`, `Users` | Workspace context |
| `Savings`, `Loans` and their records | Empty in the sample; stop with a clear message if present |
| `Attachments` | Empty in the sample; report if present |

## Traps

1. **Subscription charges are not in `Records`.** None of the sample's subscription charges matched a record by ID, or by date and amount. Reading only `Records` understates spending.
2. **Transfers appear twice.** Each internal transfer has two rows linked by `counterpart_entry_id`. Create one transaction.
3. **Fees are separate rows.** `entry_type = fee` has no link to its transfer. Match on timestamp, source and destination, then add it as a posting. If there is no single match, import it separately and report it.
4. **"Out Source" is not an account.** It marks money leaving or entering from outside. In the sample these are mostly payments to people. Send them to a review category.
5. **`credit_limit` has two meanings (inferred).** For cards (`account_type = 0`) it is the limit, and `liability` is the opening debt. For other accounts (`account_type = 1`) it is the opening balance. The export has no other types, so savings, cash and investments arrive as "Bank"; the owner changes them in Accounts.
6. **Recurring rules are missing.** `booking_id` on a record points to a rule that is not exported. Group records by `booking_id` to propose rules for the user to confirm. The sample has 8 series. Name each from the notes of its paid records, then its tag, then its subcategory, and ask the user when the result is unclear. Amount changes within a series become rule versions.
7. **Use the typed columns.** `Price` is text with a decimal comma. Use `original_amount`, rounded to cents, since it holds floats such as `34.48999999999999`.
8. **Headers differ only by case.** `Note` and `note`, for example. Match headers exactly.
9. **Two date styles.** Use `occurred_at_utc` and the time zone, not display text such as `19 Nov 2026 at 08:33`.
10. **Zero amounts exist.** They mark recurring months covered by a credit. Import them as skipped occurrences, with the note as the reason.
11. **Text needs trimming.** The same merchant appears with trailing spaces and different capitals.

12. **Small negative amounts exist.** One record was -0.01, a rounding correction. Import it as money returned.
13. **A subscription's first bill can be later than its first charge.** Start the rule at the first charge.
14. **Older records have no account.** `account_id` is empty in records made before accounts were in use. Post them against the hidden equity account `no-account`: they count in the history and in each month's totals, and no balance changes, as in the old app. Their recurring series are imported as separate records, since a rule needs an account to pay from.

## Reclassification, with the user's approval

The importer first reproduces the old data exactly. These changes are then offered as a separate step:

| Old entry | Proposed |
|---|---|
| Cash withdrawal category | Transfer to a cash account |
| Investment expense | Transfer to an investment account |
| Income from people paying their share | Settlement of money owed, or a reduction of the original expense |
| VAT on digital services | Attach to the original purchase and propose a charge rule |

## Checks

- Row counts match `_Manifest`.
- Each balance equals opening balance plus movements, and matches the balance shown in the app.
- Income and expense totals per month match before reclassification.
- `source_uid` is stored as the external ID, so a second run creates nothing.

The formula `opening + records + account transactions - subscriptions` gave plausible closing balances for all 12 sample accounts, including one card at exactly zero. After the import, the owner compared every balance with the app and they all match.
