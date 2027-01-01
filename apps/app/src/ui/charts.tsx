import type { MonthTotal } from '@mullu/schemas';
import type { ReactNode } from 'react';
import { Pressable, View } from 'react-native';
import { useBook } from '../lib/book';
import { part, roundTop } from '../lib/chart';
import { money, useText } from '../lib/text';
import { Text } from './kit';
import { useColors } from './theme';

/** How much of something was used. The words beside it say the same. */
export function Bar({
  size,
  full,
  income,
  onFill,
}: {
  size: number;
  full?: boolean;
  /** Money that came in. */
  income?: boolean;
  /** On a card, whose colour is that of an empty bar. */
  onFill?: boolean;
}) {
  const c = useColors();
  return (
    <View
      aria-hidden
      style={{ height: 10, borderRadius: 4, backgroundColor: onFill ? c.line : c.fill }}
    >
      <View
        style={{
          width: `${size * 100}%`,
          minWidth: size > 0 ? 4 : 0,
          height: 10,
          borderTopRightRadius: 4,
          borderBottomRightRadius: 4,
          // Over the limit it turns plum: a fact, not an alarm.
          backgroundColor: full ? c.text : income ? c.incomeBar : c.spentBar,
        }}
      />
    </View>
  );
}

/** A name, one amount and a bar. */
export function BarRow({
  title,
  end,
  detail,
  size,
  full,
  income,
  onPress,
}: {
  title: string;
  end: string;
  detail?: string;
  size: number;
  full?: boolean;
  income?: boolean;
  onPress?: () => void;
}) {
  const inside: ReactNode = (
    <>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 12 }}>
        <Text look="bold" style={{ flex: 1 }}>
          {title}
        </Text>
        <Text look="number">{end}</Text>
      </View>
      <Bar size={size} full={full ?? false} income={income ?? false} />
      {detail && <Text look="small">{detail}</Text>}
    </>
  );
  const style = { gap: 6, paddingVertical: 9 };
  return onPress ? (
    <Pressable role="button" onPress={onPress} style={style}>
      {inside}
    </Pressable>
  ) : (
    <View style={style}>{inside}</View>
  );
}

/** Room for the scale, beside the bars and never behind them. */
const GUTTER = 52;

/**
 * The twelve months of a year. Each one can be tapped and says its amounts to a screen reader, so
 * nothing depends on reading the height of a bar.
 */
export function MonthsChart({
  months,
  selected,
  first,
  income,
  onlyIncome,
  height = 150,
  onPick,
}: {
  months: MonthTotal[];
  selected: string;
  first: string;
  /** Also shows what came in. */
  income?: boolean;
  /** Shows what came in, and no spending. */
  onlyIncome?: boolean;
  height?: number;
  onPick: (month: string) => void;
}) {
  const c = useColors();
  const { t, monthName } = useText();
  const { book } = useBook();
  const currency = book.workspace.currency;
  const amounts = months.flatMap((m) => [
    BigInt(onlyIncome ? m.income : m.spending),
    ...(income ? [BigInt(m.income)] : []),
  ]);
  const top = roundTop(amounts.reduce((max, n) => (n > max ? n : max), 0n));
  const column = (amount: string, color: string) => (
    <View
      style={{
        flex: 1,
        maxWidth: income ? 10 : 18,
        height: part(amount, top) * height,
        minHeight: BigInt(amount) > 0n ? 2 : 0,
        backgroundColor: color,
        borderTopLeftRadius: 4,
        borderTopRightRadius: 4,
      }}
    />
  );
  const line = (at: number, label?: bigint) => (
    <View
      aria-hidden
      style={{
        position: 'absolute',
        left: 0,
        right: 0,
        top: at,
        height: 1,
        backgroundColor: c.line,
      }}
    >
      {label !== undefined && (
        <Text
          look="small"
          style={{ position: 'absolute', left: '100%', top: -9, paddingLeft: 6, fontSize: 12 }}
        >
          {money(label, currency).replace(/\.00$/, '')}
        </Text>
      )}
    </View>
  );
  return (
    <View style={{ gap: 8 }}>
      {income && (
        <View style={{ flexDirection: 'row', gap: 16 }}>
          {(
            [
              [c.spentBar, 'spending.spent'],
              [c.incomeBar, 'spending.in'],
            ] as const
          ).map(([color, key]) => (
            <View key={key} style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: color }} />
              <Text look="small">{t(key)}</Text>
            </View>
          ))}
        </View>
      )}
      <View style={{ paddingTop: 10, marginRight: GUTTER }}>
        <View style={{ position: 'absolute', left: 0, right: 0, top: 10, height }}>
          {line(0, top)}
          {line(height / 2, top / 2n)}
          {line(height)}
        </View>
        <View role="radiogroup" aria-label={t('spending.chart')} style={{ flexDirection: 'row' }}>
          {months.map((m) => {
            const on = m.month === selected;
            const amount = onlyIncome
              ? `${t('spending.received')} ${money(m.income, currency)}`
              : `${t('spending.spent')} ${money(m.spending, currency)}`;
            return (
              <Pressable
                key={m.month}
                role="radio"
                aria-checked={on}
                aria-label={`${monthName(m.month)}: ${amount}${
                  income ? `, ${t('spending.in')} ${money(m.income, currency)}` : ''
                }`}
                disabled={m.month < first || m.month > book.today.slice(0, 7)}
                onPress={() => onPick(m.month)}
                style={{ flex: 1, alignItems: 'center' }}
              >
                <View
                  style={{
                    height,
                    width: '100%',
                    flexDirection: 'row',
                    alignItems: 'flex-end',
                    justifyContent: 'center',
                    gap: 2,
                    paddingHorizontal: 3,
                  }}
                >
                  {onlyIncome ? column(m.income, c.incomeBar) : column(m.spending, c.spentBar)}
                  {income && column(m.income, c.incomeBar)}
                </View>
                <View
                  style={{
                    marginTop: 4,
                    minWidth: 26,
                    minHeight: 26,
                    borderRadius: 8,
                    alignItems: 'center',
                    justifyContent: 'center',
                    backgroundColor: on ? c.text : undefined,
                  }}
                >
                  <Text look="bold" style={{ fontSize: 13, color: on ? c.background : c.quiet }}>
                    {monthName(m.month, 'narrow')}
                  </Text>
                </View>
              </Pressable>
            );
          })}
        </View>
      </View>
    </View>
  );
}
