# Importing from the Budget app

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

## Bringing a past year into a budget in use

For comparing with an earlier year when the budget was started by hand. `pnpm import:budget` creates a new budget; `pnpm import:history` adds to an existing one.

1. `pnpm import:history data/<export>.xlsx --year 2026` writes `data/history-2026.xlsx`, a review file with one row per old account and category.
2. Fill in **Goes to** with a category of the app, in English or Spanish: `Food > Groceries`, or only `Groceries` when no other has that name. Accounts are matched by name and need an answer only when the name differs. Other answers:

   | Answer | Meaning |
   |---|---|
   | `By name` | Run step 1 again: the category gets a row for each record name. Answers are kept |
   | `New: Shopping > Courier` | Creates the category if it does not exist |
   | `Account: Fund` | Not spending: a transfer to that investment account, or from it when the old record was income. The account is created if it does not exist |
   | `Closed` | For an old account no longer used. It is created hidden, with nothing in it |
   | `Leave out` | Not imported |
   | `No account` | For an old account that is not in the app. Its records count in the month, and its name is kept as a note |

3. Add `--email <who signs in>` to try it on the database in `DATABASE_URL`. It shows the totals and saves nothing.
4. Add `--commit` to save.

How it behaves:

- **No balance changes.** The balances typed in the app already include that year. Each account's starting balance is lowered or raised by exactly what the records add. If any balance would differ, nothing is saved.
- An investment the import creates starts with what was put in minus what came back, and never below zero. With nothing left in it, it is created hidden. Correct its balance in the app afterwards.
- A record with a tag and a note is named after both, as in `Delivery - Pizza place`.
- Income, spending, transfers and fees are imported. Opening balances, corrections and recurring series are not: old subscription charges arrive as separate records.
- A transfer needs both accounts. Otherwise it is left out.
- A second run adds only new records. To change where something goes, take the import out and repeat.
- It warns about records already in the app with the same day, kind and amount.
- `--remove --commit` with the email, and no file, takes it all out again, with the accounts and categories it created unless they are in use.
- An imported record is like any other: deleting it in the app changes that account's balance.

### On staging

The staging database can't be reached from outside the droplet, so the import goes through an SSH tunnel. Without these steps, the same command uses the local database. `<ip>` is the droplet's address.

**Before:** deploy the latest `main`, replace the export in `data/` with a new one, complete the review file, and run a backup of `mullu-staging` in Coolify.

**1. Find the database.** In Coolify, open the terminal of the server (not of the app) and run this. It prints the private address of each PostgreSQL container. Use the one of `shared-postgres`; `coolify-db` is Coolify's own:

```sh
docker inspect -f '{{.Name}} {{range .NetworkSettings.Networks}}{{.IPAddress}} {{end}}' $(docker ps --format '{{.Names}} {{.Image}}' | grep postgres | cut -d' ' -f1)
```

The rest runs on the laptop, because the export and the import command are only there.

**2. Open the tunnel,** with that address. It prints nothing and stays open: leave this terminal alone.

```sh
ssh -N -L 5433:<private address>:5432 -o IdentitiesOnly=yes -i ~/.ssh/shared_apps_ed25519 root@<ip>
```

**3. In a second terminal, in this repository,** type the password of `mullu_app`. It is in `DATABASE_URL` in Coolify, between `mullu_app:` and `@`. Nothing shows while typing:

```sh
read -s PGPASSWORD && export PGPASSWORD
```

**4. Point this terminal at staging:**

```sh
export DATABASE_URL='postgresql://mullu_app@localhost:5433/mullu-staging'
```

**5. Try it.** The first line must say `Database: mullu-staging`. Nothing is saved:

```sh
pnpm import:history data/<export>.xlsx --year 2026 --email <who signs in>
```

**6. Save it,** if the totals look right: the same command with `--commit` at the end.

**7. Close both terminals.** The password and the connection go with them.

## Checks

- Row counts match `_Manifest`.
- Each balance equals opening balance plus movements, and matches the balance shown in the app.
- Income and expense totals per month match before reclassification.
- `source_uid` is stored as the external ID, so a second run creates nothing.

The formula `opening + records + account transactions - subscriptions` gave plausible closing balances for all 12 sample accounts, including one card at exactly zero. After the import, the owner compared every balance with the app and they all match.
