import type { Payer } from '@mullu/schemas';
import { useState } from 'react';
import { View } from 'react-native';
import { useBook } from '../lib/book';
import { money, useText } from '../lib/text';
import { Ask } from '../ui/guide';
import { Button, Heading, Page, Row, Text } from '../ui/kit';
import { PaidSheet, PayerSheet, usePaid } from '../ui/payers';
import { Empty } from '../ui/records';

/** People who pay their part every month: who has not paid, and everyone. */
export default function Payers() {
  const { t, day, monthName, category } = useText();
  const { book, saving } = useBook();
  const paid = usePaid();
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState<Payer | null>(null);
  const [paying, setPaying] = useState<{ payer: Payer; month: string } | null>(null);
  const waiting = book.payers
    .flatMap((payer) => payer.waiting.map((month) => ({ payer, month })))
    .sort((a, b) => a.month.localeCompare(b.month));
  const amount = (p: Payer) => (
    <Text look="number">{money(p.amount, book.workspace.currency)}</Text>
  );
  // An account that is hidden now has to be replaced first.
  const isReady = (p: Payer) => book.accounts.some((a) => a.id === p.accountId && !a.hidden);

  return (
    <Page>
      <Heading title={t('payers.title')} back="/settings">
        <Button kind="plain" label={t('payers.new')} onPress={() => setAdding(true)}>
          + {t('add')}
        </Button>
      </Heading>
      {!book.payers.length && <Empty>{t('payers.none')}</Empty>}
      {waiting.length > 0 && (
        <View role="region" aria-label={t('payers.waiting')}>
          <Text look="heading">{t('payers.waiting')}</Text>
          {waiting.map(({ payer, month }) => (
            <View
              key={`${payer.id} ${month}`}
              style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}
            >
              <View style={{ flex: 1 }}>
                <Row
                  title={payer.name}
                  detail={monthName(month)}
                  end={amount(payer)}
                  onPress={() => setPaying({ payer, month })}
                />
              </View>
              <Button
                kind="plain"
                label={t('payers.paidFor', payer.name, monthName(month))}
                disabled={saving}
                onPress={() =>
                  isReady(payer) ? void paid(payer, month, {}) : setPaying({ payer, month })
                }
              >
                {t('payers.paid')}
              </Button>
            </View>
          ))}
          <Text look="small" style={{ marginTop: 10 }}>
            {t('payers.hint')}
          </Text>
        </View>
      )}
      {book.payers.length > 0 && (
        <View role="region" aria-label={t('payers.everyone')} style={{ marginTop: 20 }}>
          <Text look="heading">{t('payers.everyone')}</Text>
          {book.payers.map((p) => (
            <Row
              key={p.id}
              title={p.name}
              detail={[
                category(book.categories.find((c) => c.id === p.categoryId)),
                p.lastPaid ? t('payers.last', day(p.lastPaid, book.today)) : t('payers.never'),
              ].join('. ')}
              end={amount(p)}
              onPress={() => setEditing(p)}
            />
          ))}
        </View>
      )}
      <Ask topic="monthly" />
      {adding && <PayerSheet onClose={() => setAdding(false)} />}
      {editing && (
        <PayerSheet
          payer={editing}
          onPaid={(month) => {
            setPaying({ payer: editing, month });
            setEditing(null);
          }}
          onClose={() => setEditing(null)}
        />
      )}
      {paying && <PaidSheet {...paying} onClose={() => setPaying(null)} />}
    </Page>
  );
}
