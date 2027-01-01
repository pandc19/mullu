import { withCharges } from '@mullu/core';
import type { NewRecord } from '@mullu/schemas';
import { useState } from 'react';
import { View } from 'react-native';
import { useBook } from '../lib/book';
import { money, useText } from '../lib/text';
import { Button, Row, Sheet, Text } from './kit';

/** Records that wait for a connection. Nothing when there are none. */
export function UnsentRecords() {
  const { t, day, category } = useText();
  const { book, unsent, discard, sendAgain } = useBook();
  const [openId, setOpen] = useState<string | null>(null);
  const shown = unsent.filter((u) => !u.deleted);
  const open = shown.find((u) => u.record.id === openId);
  if (!shown.length) return null;

  const title = (r: NewRecord) => {
    if (r.name) return r.name;
    return r.type === 'transfer'
      ? t('transfer')
      : category(book.categories.find((c) => c.id === r.categoryId));
  };
  const total = (r: NewRecord) =>
    money(
      r.type === 'transfer'
        ? r.amount
        : withCharges(BigInt(r.amount), r.type === 'expense' ? (r.charges ?? []) : []),
      book.workspace.currency,
    );
  return (
    <View role="region" aria-label={t('unsent.title')} style={{ marginBottom: 16 }}>
      <Text look="heading">{t('unsent.title')}</Text>
      {shown.map(({ record: r, problem }) => (
        <Row
          key={r.id}
          title={title(r)}
          detail={problem ? t('unsent.refused') : day(r.date, book.today)}
          end={<Text look="number">{total(r)}</Text>}
          onPress={() => setOpen(r.id)}
        />
      ))}
      <Text look="small" style={{ marginTop: 8 }}>
        {t('unsent.hint')}
      </Text>
      {open && (
        <Sheet
          title={`${title(open.record)}, ${total(open.record)}`}
          detail={day(open.record.date, book.today)}
          onClose={() => setOpen(null)}
        >
          <Text>{open.problem ? t(`error.${open.problem}`) : t('unsent.waiting')}</Text>
          {open.problem && (
            <Button
              onPress={() => {
                sendAgain(open.record.id);
                setOpen(null);
              }}
            >
              {t('unsent.again')}
            </Button>
          )}
          <Button
            kind="second"
            onPress={() => {
              discard(open.record.id);
              setOpen(null);
            }}
          >
            {t('delete')}
          </Button>
          <Button kind="second" onPress={() => setOpen(null)}>
            {t('close')}
          </Button>
        </Sheet>
      )}
    </View>
  );
}
