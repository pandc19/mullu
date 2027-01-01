/*
 * The guide: a question a person would ask, and a short answer. Every new feature that is not
 * obvious adds its own here and in guide.es.ts, and a place in apps/app/src/lib/guide.ts.
 *
 * <key> is replaced by that text of the app in quotes, so the guide always uses the words on screen.
 */
export const guideEn = {
  'guide.title': 'How to use Mullu',
  'guide.goTo': 'Go to {0}',
  'guide.group.daily': 'Every day',
  'guide.group.accounts': 'Accounts',
  'guide.group.repeat': 'What repeats',
  'guide.group.others': 'Money from others',
  'guide.group.plan': 'Budgets and categories',

  'guide.add.q': 'How do I record an expense?',
  'guide.add.a': `1. Open <nav.add> and type the amount.
2. Tap a category. A subcategory is optional.
3. Tap <save>.
The account and today’s date are already chosen. Tap them to change them.`,
  'guide.change.q': 'How do I change or delete a record?',
  'guide.change.a': `Tap it on Home, or tap the magnifying glass there to find an older one by its name, category, account, amount or month.
Change what you need, or delete it. Deleted records go to the <home.trash>, in <records.title>, where you can restore them.`,
  'guide.card.q': 'How do I pay my credit card?',
  'guide.card.a': `Record each purchase on the day you buy, with the card as the account. That is when it counts as spending.
When you pay the card:
1. Open <nav.add> and choose <transfer>.
2. Choose your bank in <add.from> and the card in <add.to>.
A transfer is never spending, so nothing is counted twice. Loans work the same way.`,
  'guide.cash.q': 'Is taking out cash an expense?',
  'guide.cash.a': `The easy way: yes. Record it as an expense in the category <starter.cash>, and forget about the small things you buy with it.
If you want to follow every coin, create an account of type <kind.cash>. Then a withdrawal is a <transfer> to it, and each purchase is an expense paid from it.`,
  'guide.offline.q': 'What happens without a connection?',
  'guide.offline.a': `The app opens with what it last showed, and new records are kept on this device. Home lists them under <unsent.title>, and your totals include them once they are sent.
They are sent only while the app is open, so open it again when you have signal. Don’t remove the app while something is waiting.
Changing records and recurring payments needs a connection.`,
  'guide.data.q': 'How do I keep a copy of my data?',
  'guide.data.a': `In <nav.settings>, tap <settings.export>. You get a file with your records and accounts that you can open in Excel.`,

  'guide.balance.q': 'My balance doesn’t match the bank. What do I do?',
  'guide.balance.a': `First check if a record is missing or has another amount. If you can’t find it:
1. Open the account and tap <accounts.correct>.
2. Type what the bank says.
3. Choose <accounts.withRecord> to see the difference in your records, or <accounts.noRecord> if it comes from before you started.
A correction never counts as spending or income.`,
  'guide.total.q': 'Why is some money not in the total?',
  'guide.total.a': `Investments start out of the total, because you don’t spend from them. They are shown apart, under the total.
To change it, open the account, tap <edit> and mark or unmark <accounts.inTotal>.`,
  'guide.invest.q': 'How do I follow an investment?',
  'guide.invest.a': `When you put money in or take it out, record a <transfer>.
When its value changes, open the account, tap <accounts.correct> and type what it is worth now. Mullu shows how much you gained or lost.`,
  'guide.goals.q': 'How do savings goals work?',
  'guide.goals.a': `In <nav.accounts>, open <goals.title>. Say what you are saving for, how much you need and, if you want, by when.
You don’t record anything for a goal. Move money to your savings account with a <transfer>, and the goal fills by itself.
With several goals in one account, the first one fills, then the next. To change which goes first, open a goal and tap <goals.first>.
Once you use the money, record the expense and tap <goals.remove>.`,
  'guide.cardDates.q': 'How do I know how much to pay on my card, and when?',
  'guide.cardDates.a': `Open the card and tap <card.add>. Type its limit, its cut-off day and the last day to pay, as in your statement.
Home then shows what to pay and by when. It is what you owed on the cut-off day, less what you paid since. What you buy later is for the next statement.
To pay it, open the card and tap <card.record>.
If you bought something in installments, record it that way and only the months that came are asked for. See <guide.installments.q>`,
  'guide.installments.q': 'How do I record something I pay in installments?',
  'guide.installments.a': `1. Open <nav.add>, type the whole price, choose the card and the category.
2. Tap <installment.action> and choose the number of months. If the bank charges interest, type what it charges each month.
3. Check the first month and save. For a purchase you already recorded, open it and do the same.
Each month then counts only its part as spending, so one big purchase does not use up a budget. The interest goes to its own category. The card still shows all that you owe, and its limit goes down by the whole price.
If the bank puts several purchases together, open the card and tap <installment.groupAction>.
To see what is left, change it or undo it, open the card and tap the purchase. To change its price, take it out of installments first.`,
  'guide.hide.q': 'Should I hide or delete an account?',
  'guide.hide.a': `Open the account and tap <edit> to find both.
<hide> is for an account that you still have and don’t use. Its money still counts in your total.
<delete> is for one that you no longer have. Its money stops counting, and you can restore it from the <home.trash>.
Both keep its records, so your past spending does not change.`,

  'guide.recurring.q': 'How do I add a payment that repeats?',
  'guide.recurring.a': `While you record it in <nav.add>, tap <repeat.ask> and choose how often. For one you already recorded, open it and do the same.
Choose <repeat.auto> if the amount is always the same, or <repeat.askMe> if it changes, like electricity.
It also works for your salary and for transfers.`,
  'guide.oneMonth.q': 'How do I change or skip only one month?',
  'guide.oneMonth.a': `1. Open the recurring payment and tap the month.
2. Change the amount, the date or the account, and tap <payment.change>.
3. Choose <scope.one>. Use <scope.future> when the change is for good.
If you don’t pay that month, tap <payment.skip>. You can restore it later.`,
  'guide.untilPaid.q': 'How much can I spend until I’m paid?',
  'guide.untilPaid.a': `Home says it in <until.title>. Tap it to see where the number comes from.
It is the money in your everyday accounts, less what you owe on your cards and the recurring payments that come before your next salary. Savings, investments and loans are left out.
Add your salary and your bills as recurring payments for it to be right. Food and other things you buy are not taken off until you record them.`,
  'guide.tax.q': 'How do I add a tax or a fee?',
  'guide.tax.a': `After typing the amount of an expense, tap <charge.add>. Choose the tax, or type the cost.
It is added to what left your account, and counted in its own category, which you can change, for example to an insurance. A recurring payment remembers it.
An income or a transfer has <add.fee> instead.`,
  'guide.incomeFee.q': 'My bank takes a fee from my salary. How do I record it?',
  'guide.incomeFee.a': `1. Open <nav.add>, choose <income> and type the whole amount, before the fee.
2. Tap <add.fee> and type what the bank took.
Your account gets the rest, like in the bank. The whole amount counts as income, and the fee as spending in its own category. If it repeats, both are remembered.`,

  'guide.split.q': 'How do I split an expense with others?',
  'guide.split.a': `1. Open <nav.add>, type all that you paid and choose the category.
2. Tap <split.action> and choose who owes you a part. The parts are equal, and you can type other amounts.
3. Save it. For an expense you already recorded, open it and do the same.
Home shows who owes you in <owed.title>. Tap it, and when somebody pays, tap <payers.paid>. If they paid another amount, tap their name first.
The whole expense counts as your spending until they pay. Then it goes down, in the month when the money arrives. If they never pay, tap their name and then <owed.wont>.`,
  'guide.paidBack.q': 'Somebody paid me their part. How do I record it?',
  'guide.paidBack.a': `If it is for one expense, open that expense and tap <back.action>.
If it is for several things, such as subscriptions you share:
1. Open <nav.add>, choose <income> and then <starter.paidBack>.
2. In <back.which>, choose <back.category>.
It lowers what you spent, and is not counted as income.`,
  'guide.monthly.q': 'How do I know who hasn’t paid me this month?',
  'guide.monthly.a': `In <nav.settings>, open <payers.title> and add each person and how much they pay.
Home shows who hasn’t paid yet. When they do, tap <payers.paid>. To change the amount, the date or the month first, tap their name.
Nothing is recorded until you confirm it.`,

  'guide.budget.q': 'How do budgets work?',
  'guide.budget.a': `On Home, tap <spending.open>, then <spending.budgets>, and type how much you want to spend on each category every month. Leave empty what you don’t want to limit.
You set them once. A change starts this month, and past months keep what they had.
What is left does not pass to the next month.`,
  'guide.aside.q': 'How do I make sure that I save each month?',
  'guide.aside.a': `1. On Home, tap <spending.open>, then <spending.budgets>, then <budget.set> or <budget.edit>.
2. In <aside.title>, type how much to move each month to each savings or investment account, or to pay on a loan. If a goal has a date, one tap fills in what it needs.
Home says <aside.missing> until you move it. Tap it, then the account, and the transfer is filled in. To not forget, make it a transfer that repeats, for the day after your salary.
It is not spending, because the money is still yours. <plan.title> takes it off your income with your budgets, and shows what is left.
When the month ends, <saved.title> shows what you received and did not spend, and how much of it you moved.`,
  'guide.average.q': 'How much should I budget for each category?',
  'guide.average.a': `On Home, tap <spending.open>, then <spending.average>. You see what each category cost in a normal month of that year. The arrows change the year.
Only full months count, so the current month is left out. Every category is divided by all those months, also the ones without spending. So something you pay once a year shows how much to put aside each month.
To use the averages, tap <budget.set> or <budget.edit>. Each category shows its average, and one tap fills it in. You can change it before you save.`,
  'guide.categories.q': 'How do I change my categories?',
  'guide.categories.a': `In <nav.settings>, open <settings.spending> or <settings.income>. You can add, rename, move or hide them.
You can also create one while you record an expense: tap <new> at the end of the categories.
Hiding a category keeps its records.`,
};
