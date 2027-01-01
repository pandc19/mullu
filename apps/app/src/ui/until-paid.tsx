import type { UntilPaid } from '@mullu/schemas';
import { useState } from 'react';
import { View } from 'react-native';
import { useBook } from '../lib/book';
import { money, useText } from '../lib/text';
import { Button, Row, Sheet, Text } from './kit';
import { useColors } from './theme';

/** What can still be spent before the next income. Tapping it shows where the number comes from. */
export function UntilPaidRow({ until, waiting }: { until: UntilPaid; waiting: bigint }) {
  const { t, day } = useText();
  const c = useColors();
  const { book } = useBook();
  const [open, setOpen] = useState(false);
  const show = (cents: string | bigint) => money(cents, book.workspace.currency);
  const { payday } = until;
  const title = t(payday ? 'until.title' : 'until.noPayday');
  const short = until.left.startsWith('-');
  const left = (
    <Text look="number" style={short ? { color: c.action } : undefined}>
      {show(until.left)}
    </Text>
  );
  const each = until.perDay ? t('until.perDay', show(until.perDay)) : t('until.short');
  const line = (name: string, cents: string, detail?: string) => (
    <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 12 }}>
      <View style={{ flex: 1 }}>
        <Text>{name}</Text>
        {detail && <Text look="small">{detail}</Text>}
      </View>
      <Text look="bold">{show(cents)}</Text>
    </View>
  );
  return (
    <>
      <Row title={title} detail={each} end={left} onPress={() => setOpen(true)} />
      {open && (
        <Sheet
          title={title}
          detail={payday ? `${payday.name}, ${day(payday.date, book.today)}` : undefined}
          onClose={() => setOpen(false)}
        >
          {line(t('until.everyday'), until.everyday)}
          {until.cards !== null && line(t('group.cards'), until.cards)}
          {until.payments.map((p) => (
            <View key={`${p.ruleId} ${p.seq}`}>
              {line(p.name, p.change, day(p.date, book.today))}
            </View>
          ))}
          <View
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              borderTopWidth: 1,
              borderColor: c.line,
              paddingTop: 12,
            }}
          >
            <Text look="bold" style={{ flex: 1 }}>
              {each}
            </Text>
            {left}
          </View>
          {waiting > 0n && <Text look="small">{t('until.waiting', show(waiting))}</Text>}
          {until.later && <Text look="small">{t('until.later', show(until.later))}</Text>}
          {!payday && <Text look="small">{t('until.addSalary')}</Text>}
          <Button kind="second" onPress={() => setOpen(false)}>
            {t('close')}
          </Button>
        </Sheet>
      )}
    </>
  );
}
