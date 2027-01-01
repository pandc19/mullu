# Product requirements

Status: draft, 2026-12-30

## Problem

Manual budgeting apps make it easy to log spending but hard to learn from it. Analysis of one year of real use of the Budget app (about 1,300 entries, 12 accounts) and the owner's own experience show five problems:

1. **Categories hide the truth.** Investments and cash withdrawals are recorded as expenses, and reimbursements from friends as income. Reported spending and income are both inflated.
2. **Bank charges are typed by hand.** Transfer fees, VAT on foreign digital services and similar small charges each need their own entry. About 14% of ordinary records were bank charges under $2.
3. **Shared spending has no home.** Paying for others and being paid back is tracked in notes and catch-all categories, so nobody knows who still owes what.
4. **Recurring payments are fragile.** This is the owner's main frustration. Deleting a rule leaves past records without their meaning, edits do not say whether they affect the past or the future, and a month deleted by mistake cannot be recovered.
5. **There is no guidance.** The app shows charts. It does not say what changed, what is coming, or what could be cut.

## Users

- **Now:** the owner. Salaried with some freelance income, several banks and credit cards, based in Ecuador, uses USD, enters data on an iPhone.
- **Later:** people in Latin America with several banks and cards, where automatic bank connections are scarce. This is a hypothesis to validate before building SaaS features.

## Goals

1. Replace the Budget app for daily use without losing history.
2. Show true spending: excluding transfers, investments and money that was paid back.
3. Answer "what can I cut, and how much would it save?" with figures traceable to transactions.
4. Make recording effortless: a common expense in under 5 seconds, and nothing to learn before starting.

## Experience principles

These take priority over features. When a feature makes daily entry slower, it moves out of the main path or is dropped.

1. **Amount first.** The app opens ready to type. Only the amount and category are required.
2. **Smart defaults.** Account, date and category come from recent use. Frequent entries can be repeated with one tap.
3. **Everyday words.** Expense, income, transfer, owed. Never debit, credit, posting or ledger.
4. **Details are optional.** Notes, splits and receipts stay folded away and can be added later.
5. **Nothing is lost by mistake.** Every deletion can be undone, and removed items can be restored.
6. **Say what a change affects** before applying it to more than one record.
7. **One main question per screen.** Home answers "how am I doing this month, and what is coming?"

## Requirements

Priority: **P0** needed to switch from the current app, **P1** the reason to prefer ours, **P2** later.

### Accounts and transactions

| ID | Requirement | Priority |
|---|---|---|
| A1 | Checking, savings, cash, credit card, investment and loan accounts, each with an opening balance | P0 |
| A2 | Record income and expenses with date, account, category, merchant and note | P0 |
| A3 | Transfer between accounts as one entry, with an optional fee | P0 |
| A4 | Credit cards with what is owed and, optionally, a limit, a cut-off day and a last day to pay. The card shows what is available and what the last statement still asks for, and Home reminds by when. Its payment is recorded in two taps | P0 |
| A5 | An ATM withdrawal is spending in "Cash spending", so small cash payments need no record. Someone who tracks their cash adds a cash account and records a transfer instead | P0 |
| A6 | Correct a balance by typing what the bank says, or what an investment is worth. Either a record is left, which can be deleted, or only the starting balance changes. It is never income or spending | P0 |
| A7 | Split one transaction across several categories | P1 |
| A8 | Split an expense while recording it or later: choose who owes a part, in equal parts or typed amounts. Home says who owes and how much. Their payment is confirmed in one tap, or with another amount, date or account, and lowers that spending. Somebody who won't pay can be let go | P1 |
| A9 | Installment purchases (*diferidos*), one or several together, with or without interest: the card owes everything now, and each month counts its part as spending | P1 |
| A10 | Attach receipts | P2 |
| A11 | Quick entry: amount, category, save, with defaults for the rest | P0 |
| A12 | Repeat a recent or favorite entry with one tap | P0 |
| A13 | Undo after deleting, and a trash to restore items | P0 |
| A26 | Tapping a record opens it to change its amount, note, date, account, category or fee, with Undo. Its kind (expense, income, transfer) is fixed, and a correction of a balance is deleted and made again | P0 |
| A14 | Categories with one level of subcategories. Choosing a subcategory is optional | P0 |
| A15 | Add a category or subcategory from the entry screen: type its name and it is already chosen | P0 |
| A16 | Rename, move or hide a category. Its records keep it, and totals of the parent include its subcategories | P0 |
| A17 | Start with ready categories, sorted by what the money was for, or with the imported ones. No setup wizard | P0 |
| A18 | Add an account with its name, type and current balance on one screen | P0 |
| A19 | Accounts are shown in sections (everyday, savings, credit cards, investments, loans), each with its total | P0 |
| A25 | An investment shows what is invested and what it gained or lost. Taking money out lowers the balance, not the gain. Correcting its balance to the real value updates it | P1 |
| A20 | Long lists stay behind a tap: Home shows what is left of the budgets, a card for each of the six categories with the most spending (or income), the next three payments and the latest four records. Settings opens one topic at a time | P0 |
| A21 | Opening an account shows its balance and records, one month at a time or all of them by month and day. Editing it is one tap away | P0 |
| A27 | What others pay for an expense is recorded from that expense, or as income "Paid by others" choosing what it is for: one expense, or a category when it covers several. It lowers the spending there. Without either it is income, and can be linked later. It asks who paid | P0 |
| A28 | People who pay their part every month are in a list: who, how much and for which category. Home says who has not paid. The user confirms each payment, in one tap or changing its amount, date, account or month. There is no due date, and nothing records itself | P0 |
| A29 | Without a connection, the app opens with what it last showed, and new records are kept on the device and sent later. Home shows which ones are waiting | P0 |
| A22 | An account has an icon and colour from a set, or a picture the user adds, shown wherever the account appears. No bank logos ship with the app, because they are trademarks | P1 |
| A23 | One account can be marked to be used first when adding a record. Without it, the last one used is chosen | P0 |
| A24 | Each account says whether it counts in the total. Investments start out of it, and what is not counted is shown apart | P0 |
| A30 | Delete an account: it leaves every list and total, and its records stay with its name, so past spending does not change. Undo, or restore it from the trash. One that a recurring payment or a person who pays every month uses can't be deleted | P0 |

### Recurring payments

| ID | Requirement | Priority |
|---|---|---|
| R1 | Recurring income, expenses and transfers: every week, 2 weeks, month, 3 months, 6 months or year | P0 |
| R2 | Choose per payment: "Record it for me" (the default) or "Ask me first" | P0 |
| R3 | Edit amount, date, account or category for: only this one, this and future ones, or all including past ones | P0 |
| R6 | Past records keep their name, category and link when a rule is stopped or changed | P0 |
| R7 | A deleted or skipped month stays visible and can be restored | P0 |
| R8 | Skip a month or change only that month, with a reason such as "covered by credit" | P0 |
| R9 | See each rule's full timeline: past, skipped and upcoming | P0 |
| R11 | Set up a recurring payment while adding a record, by changing "Once", or in two taps from a saved record. No separate form | P0 |
| R14 | The list of recurring payments opens from Settings, and from "Coming up" on Home. Each one opens to its payments and its changes | P0 |
| R10 | Records that come from a recurring payment carry an icon, and tapping one opens that payment | P0 |
| R13 | Delete a recurring payment for good. Its records stay as ordinary ones, with their name, category and service tile | P0 |
| R12 | Common services are offered by name, with their initial on their colour. No logos, because they are trademarks | P1 |
| R4 | Add a tax or fee to an expense: 15% VAT on digital services, worked out by the app, and a typed cost. It stays with the record, and a recurring payment remembers it. An income can have a fee that the bank takes before it arrives, and a transfer a fee on top, also when they repeat. The category of the cost can be changed, for example to an insurance | P0 |
| R5 | Home says how much is left to spend until the next salary, in all and per day: everyday accounts, less what the cards owe and the recurring payments that come first. Tapping it shows each part. Without a recurring salary it looks 31 days ahead. What people have not paid yet is shown apart, because it has no date | P1 |

### Budgets and reports

| ID | Requirement | Priority |
|---|---|---|
| B1 | Monthly budget per main category, set on one form. A change starts this month, and past months keep theirs | P0 |
| B9 | Plan how much to set aside each month in savings, investments or loans, on the form of the budgets. Home says what is still to be moved, and two taps move it. The month shows its income, less budgets and what is set aside, and at the end what was really saved and where it is | P0 |
| B6 | Carry over what was left of a budget to the next month | P2 |
| B7 | See spending by category, by month and against the budget, and open a category to its subcategories and records | P0 |
| B8 | See what each category costs in a normal month of a year, from its full months, and fill the budgets from it with a tap | P0 |
| B2 | Monthly income, spending, savings rate and net worth | P0 |
| B3 | One search box for every date: each word can be part of a name, a category, an account, an amount, a month or a year. Shows how many match and their totals. It opens from the top of Home | P0 |
| B4 | Savings goals: what for, how much and, optionally, by when. The balance of a savings or investment account fills its goals in order, so nothing else is recorded. With a date, it says what to save each month | P1 |
| B5 | Download everything as one Excel file that people can read and that can be loaded into another database without losing anything | P0 |

### Import

| ID | Requirement | Priority |
|---|---|---|
| I1 | Import the Budget app's XLSX export; running it twice creates no duplicates | P0 |
| I2 | Review screen or report before anything is saved | P0 |
| I3 | Import bank and card statements (CSV or PDF) | P1 |
| I4 | Create draft transactions from forwarded bank notification emails | P2 |

### AI

| ID | Requirement | Priority |
|---|---|---|
| AI1 | Monthly review: what changed, why, and unusual charges | P1 |
| AI2 | Savings plan: ranked cuts with estimated monthly savings and the transactions behind each | P1 |
| AI3 | Ask questions in plain language, such as "how much did I spend on delivery since June?" | P1 |
| AI4 | Enter a transaction as text or voice, in Spanish or English | P1 |
| AI5 | Suggest a category when no rule matches | P1 |
| AI6 | Propose a budget from past spending and a savings target | P1 |

Every AI feature is optional and can be turned off. The rest of the app works without it.

### Help

| ID | Requirement | Priority |
|---|---|---|
| H1 | A guide in Settings answers the questions people ask, in a few lines each, with a button to the screen. It works without a connection | P0 |
| H2 | The question most asked about a screen is at the bottom of that screen, and opens its answer there | P0 |
| H3 | Every feature that is not obvious adds its answer in the same change. Button names come from the app's own texts, so they are always right | P0 |

### Languages

| ID | Requirement | Priority |
|---|---|---|
| L1 | Everything in English and Spanish, including errors, emails and AI answers | P0 |
| L2 | Follow the phone's language, with a choice in Settings that applies at once | P0 |
| L3 | Starter categories follow the language. Names the user wrote are never translated | P0 |
| L4 | Dates follow the language. Currency and number format belong to the workspace, so changing language never changes how an amount reads | P0 |
| L5 | A missing translation fails the checks, so a half-translated screen can't be released | P0 |

## Out of scope for now

- Moving money or making payments
- Investment advice, or picking securities
- Tax filing and electronic invoicing
- Business accounting
- Direct bank connections (see open question 3)

## Success measures

- Median time to record a common expense is under 5 seconds.
- The owner uses only this app for 30 consecutive days.
- Every imported account balance matches the old app to the cent.
- At least 95% of months reconcile without an unexplained adjustment.
- At least one AI-proposed cut per quarter is accepted and shows up in later spending.

## Before selling it

Validate demand first (interviews or a waiting list). Then: billing, onboarding, account deletion, privacy policy, support, monitoring, and a legal review of Ecuador's data protection law (LOPDP), including international transfers to hosting and AI providers.

## Open questions

1. Confirmed: recurring payments are the owner's top pain, along with the problems above. Within P1, what should come first?
2. Is the first SaaS audience Ecuador, all Latin America, or global?
3. Are there usable bank data connections in Ecuador? An initial search found no open-banking regulation or provider. This was not exhaustive.
4. Are shared household accounts needed in the first commercial version?
5. Trademark and Google Play check for the name Mullu, before selling.
