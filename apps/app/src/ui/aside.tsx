import { formatMinor } from '@mullu/core';
import type { Aside, MonthPlan, Saved } from '@mullu/schemas';
import { useRouter } from 'expo-router';
import { View } from 'react-native';
import { useBook } from '../lib/book';
import { part } from '../lib/chart';
import { money, useText } from '../lib/text';
import { BarRow } from './charts';
import { Row, Text } from './kit';
import { useColors } from './theme';

const useAccountName = () => {
  const { book } = useBook();
  return (id: string) => book.accounts.find((a) => a.id === id)?.name ?? '—';
};

/** On Home, while there is money to move this month. */
export function AsideRow() {
  const { t } = useText();
  const { book } = useBook();
  const router = useRouter();
  const nameOf = useAccountName();
  const { aside } = book;
  if (!aside || aside.missing === '0') return null;
  return (
    <Row
      title={t('aside.missing')}
      detail={aside.accounts
        .filter((a) => a.missing !== '0')
        .map((a) => nameOf(a.id))
        .join(', ')}
      end={<Text look="number">{money(aside.missing, book.workspace.currency)}</Text>}
      onPress={() => router.navigate('/spending?view=budgets')}
    />
  );
}

/** What was moved to each account, against the plan. Tapping one opens the transfer, filled in. */
export function AsideList({ aside, now }: { aside: Aside; now: boolean }) {
  const { t } = useText();
  const { book } = useBook();
  const router = useRouter();
  const nameOf = useAccountName();
  const currency = book.workspace.currency;
  return (
    <View role="region" aria-label={t('aside.title')}>
      <Text look="heading">{t('aside.title')}</Text>
      {aside.accounts.map((a) => (
        <BarRow
          key={a.id}
          income
          title={nameOf(a.id)}
          end={a.missing === '0' ? t('aside.done') : t('goals.missing', money(a.missing, currency))}
          detail={t('budget.of', money(a.moved, currency), money(a.planned, currency))}
          size={part(a.moved, a.planned)}
          onPress={() =>
            now && a.missing !== '0'
              ? router.navigate({
                  pathname: '/',
                  params: {
                    to: a.id,
                    amount: formatMinor(BigInt(a.missing)).replaceAll(',', ''),
                  },
                })
              : router.navigate(`/accounts/${a.id}`)
          }
        />
      ))}
    </View>
  );
}

function Line({
  label,
  detail,
  amount,
  total,
}: {
  label: string;
  detail?: string | undefined;
  amount: string;
  total?: boolean;
}) {
  const { book } = useBook();
  const c = useColors();
  return (
    <View
      style={[
        { flexDirection: 'row', alignItems: 'baseline', gap: 12 },
        total && { borderTopWidth: 1, borderColor: c.line, paddingTop: 8 },
      ]}
    >
      <View style={{ flex: 1 }}>
        <Text look={total ? 'bold' : undefined}>{label}</Text>
        {detail && <Text look="small">{detail}</Text>}
      </View>
      <Text
        look={total ? 'number' : 'bold'}
        style={total && amount.startsWith('-') ? { color: c.action } : undefined}
      >
        {money(amount, book.workspace.currency)}
      </Text>
    </View>
  );
}

/** What this month's income is for, down to what nothing was decided about. */
export function PlanLines({ plan }: { plan: MonthPlan }) {
  const { t } = useText();
  const { book } = useBook();
  const less = (amount: string) => String(-BigInt(amount));
  return (
    <View role="region" aria-label={t('plan.title')} style={{ gap: 8 }}>
      <Text look="heading">{t('plan.title')}</Text>
      <Line
        label={t('plan.income')}
        amount={plan.income}
        detail={
          plan.pending === '0'
            ? undefined
            : t('plan.pending', money(plan.pending, book.workspace.currency))
        }
      />
      {plan.budgets !== '0' && <Line label={t('spending.budgets')} amount={less(plan.budgets)} />}
      {plan.outside !== '0' && <Line label={t('plan.outside')} amount={less(plan.outside)} />}
      {plan.aside !== '0' && <Line label={t('aside.title')} amount={less(plan.aside)} />}
      <Line total label={t('plan.free')} amount={plan.free} />
      {plan.income === '0' && <Text look="small">{t('plan.noIncome')}</Text>}
    </View>
  );
}

/** What was really saved in a month, and where that money is. */
export function SavedLines({ saved }: { saved: Saved }) {
  const { t } = useText();
  return (
    <View role="region" aria-label={t('saved.title')} style={{ gap: 8 }}>
      <Text look="heading">{t('saved.title')}</Text>
      <Line label={t('saved.moved')} amount={saved.moved} />
      <Line label={t('saved.rest')} amount={saved.rest} />
      <Line total label={t('saved.total')} amount={saved.total} />
    </View>
  );
}
