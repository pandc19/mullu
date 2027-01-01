import type { Debtor } from '@mullu/schemas';
import { useState } from 'react';
import { View } from 'react-native';
import { useBook } from '../lib/book';
import { usePayOwed } from '../lib/owed';
import { money, useText } from '../lib/text';
import { Ask } from '../ui/guide';
import { Button, Heading, Page, Row, Text } from '../ui/kit';
import { OwedSheet } from '../ui/owed';
import { useReceiving } from '../ui/paid-back';
import { Empty } from '../ui/records';

/** People who owe the user their part of an expense. */
export default function Owed() {
  const { t, category } = useText();
  const { book, saving } = useBook();
  const pay = usePayOwed();
  const [accountId] = useReceiving(null);
  const [open, setOpen] = useState<Debtor | null>(null);
  const what = (p: Debtor) =>
    [
      ...new Set(
        p.shares.map(
          ({ expense }) =>
            expense.name || category(book.categories.find((c) => c.id === expense.categoryId)),
        ),
      ),
    ].join(', ');
  return (
    <Page>
      <Heading title={t('owed.title')} back="/home" />
      {!book.owed.length && <Empty>{t('owed.none')}</Empty>}
      {book.owed.map((p) => {
        const amount = money(p.total, book.workspace.currency);
        return (
          <View key={p.name} style={{ flexDirection: 'row', alignItems: 'center', gap: 16 }}>
            <View style={{ flex: 1 }}>
              <Row
                title={p.name}
                detail={what(p)}
                end={<Text look="number">{amount}</Text>}
                onPress={() => setOpen(p)}
              />
            </View>
            <Button
              kind="plain"
              label={t('owed.recorded', p.name, amount)}
              disabled={saving}
              onPress={() =>
                accountId ? void pay(p.name, p.shares, BigInt(p.total), { accountId }) : setOpen(p)
              }
            >
              {t('payers.paid')}
            </Button>
          </View>
        );
      })}
      <Ask topic="split" />
      {open && <OwedSheet debtor={open} onClose={() => setOpen(null)} />}
    </Page>
  );
}
