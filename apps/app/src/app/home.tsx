import type { LedgerRecord } from '@mullu/schemas';
import { useState } from 'react';
import { useColorScheme, View } from 'react-native';
import { useBook } from '../lib/book';
import { money, useText } from '../lib/text';
import { Button, Page, Row, Sheet, Text } from '../ui/kit';
import { Bead } from '../ui/marks';
import { brand, useColors } from '../ui/theme';

/** How am I doing this month? */
export default function Home() {
  const c = useColors();
  const dark = useColorScheme() === 'dark';
  const { t, category, day, recordName } = useText();
  const { book, change } = useBook();
  const [open, setOpen] = useState<LedgerRecord | null>(null);
  const currency = book.workspace.currency;
  const account = (id: string | null) => book.accounts.find((a) => a.id === id)?.name;

  const detail = (r: LedgerRecord) =>
    [
      r.name && r.type !== 'transfer'
        ? category(book.categories.find((x) => x.id === r.categoryId))
        : '',
      r.toAccountId ? `${account(r.accountId)} → ${account(r.toAccountId)}` : account(r.accountId),
      day(r.date, book.today),
    ]
      .filter(Boolean)
      .join(', ');
  const amount = (r: LedgerRecord) => (
    <Text look="number" style={r.type === 'income' ? { color: c.income } : undefined}>
      {r.type === 'income' ? '+' : ''}
      {money(r.amount, currency)}
    </Text>
  );
  const restore = (id: string) =>
    void change('POST', `/records/${id}/restore`, undefined, { message: t('home.restored') });
  const remove = async (id: string) => {
    setOpen(null);
    await change('POST', `/records/${id}/delete`, undefined, {
      message: t('home.deleted'),
      undo: () => restore(id),
    });
  };

  return (
    <Page>
      <Text look="quiet">{t('home.spent')}</Text>
      <Text look="title" role="none" style={{ fontSize: 52 }}>
        {money(book.month.spending, currency)}
      </Text>
      <Text look="quiet">{t('home.income', money(book.month.income, currency))}</Text>

      <Text look="heading" style={{ marginTop: 28 }}>
        {t('home.recent')}
      </Text>
      {book.recent.map((r) => (
        <Row
          key={r.id}
          title={recordName(r, book)}
          detail={detail(r)}
          recurring={r.recurring}
          end={amount(r)}
          onPress={r.type === 'adjustment' ? undefined : () => setOpen(r)}
        />
      ))}
      {!book.recent.length && (
        <View style={{ alignItems: 'center', gap: 12, paddingVertical: 32 }}>
          <Bead size={72} top={brand.coral} bottom={dark ? brand.rose : brand.plum} />
          <Text look="small" style={{ textAlign: 'center' }}>
            {t('home.empty')}
          </Text>
        </View>
      )}

      {book.trash.length > 0 && (
        <>
          <Text look="heading" style={{ marginTop: 28 }}>
            {t('home.trash')}
          </Text>
          {book.trash.map((r) => (
            <Row
              key={r.id}
              title={recordName(r, book)}
              detail={`${money(r.amount, currency)}, ${detail(r)}`}
              recurring={r.recurring}
              end={
                r.recurring ? null : (
                  <Button kind="plain" onPress={() => restore(r.id)}>
                    {t('restore')}
                  </Button>
                )
              }
            />
          ))}
        </>
      )}

      {open && (
        <Sheet
          title={`${recordName(open, book)}, ${money(open.amount, currency)}`}
          detail={detail(open)}
          onClose={() => setOpen(null)}
        >
          {open.recurring ? (
            <Text>{t('home.recurringSoon')}</Text>
          ) : (
            <Button kind="second" onPress={() => void remove(open.id)}>
              {t('delete')}
            </Button>
          )}
          <Button kind="second" onPress={() => setOpen(null)}>
            {t('close')}
          </Button>
        </Sheet>
      )}
    </Page>
  );
}
