import { formatMinor } from '@mullu/core';
import { useState } from 'react';
import { View } from 'react-native';
import { useBook } from '../lib/book';
import type { Split } from '../lib/split';
import { isIn, partsOf, toggle } from '../lib/split';
import { money, useText } from '../lib/text';
import { AddName, AmountRow, Button, Check, Chip, NewChip, Sheet, Text, Wrap } from './kit';

/** Who owes a part of an expense. Equal parts, until an amount is typed. */
export function SplitSheet({
  total,
  value,
  onDone,
  onClose,
}: {
  total: bigint;
  value: Split;
  onDone: (split: Split) => void;
  onClose: () => void;
}) {
  const { t } = useText();
  const { book, saving } = useBook();
  const [split, setSplit] = useState(value);
  const names = [
    ...book.people,
    ...split.people.map((p) => p.name).filter((n) => !isIn(known(book.people), n)),
  ];
  const [adding, setAdding] = useState<string | null>(names.length ? null : '');
  const parts = partsOf(split, total);
  const currency = book.workspace.currency;
  const add = () => {
    const name = adding?.trim();
    if (name && !isIn(split, name)) setSplit(toggle(split, name));
    setAdding(null);
  };
  return (
    <Sheet title={t('split.title')} detail={money(total, currency)} onClose={onClose}>
      {names.length > 0 && (
        <Wrap label={t('split.title')} many>
          {names.map((name) => (
            <Chip
              key={name}
              many
              on={isIn(split, name)}
              onPress={() => setSplit(toggle(split, name))}
            >
              {name}
            </Chip>
          ))}
          {adding === null && (
            <NewChip label={t('payers.new')} onPress={() => setAdding('')}>
              {t('new')}
            </NewChip>
          )}
        </Wrap>
      )}
      {adding !== null && (
        <AddName
          label={t('split.name')}
          value={adding}
          onChange={setAdding}
          onAdd={add}
          onCancel={() => (names.length ? setAdding(null) : onClose())}
        />
      )}
      {split.people.length > 0 && (
        <>
          <View>
            {split.people.map((p, i) => (
              <AmountRow
                key={p.id}
                label={p.name}
                value={
                  p.typed ??
                  (parts ? formatMinor(BigInt(parts.shares[i]!.amount)).replaceAll(',', '') : '')
                }
                wrong={!parts && p.typed !== null}
                onChangeText={(text) =>
                  setSplit({
                    ...split,
                    // Emptied, it is an equal part again.
                    people: split.people.map((x) =>
                      x.id === p.id ? { ...x, typed: text.trim() ? text : null } : x,
                    ),
                  })
                }
              />
            ))}
          </View>
          <Check on={split.mine} onPress={() => setSplit({ ...split, mine: !split.mine })}>
            {t('split.mine')}
          </Check>
          <Text look="bold">
            {parts
              ? t('split.yours', money(parts.mine, currency))
              : t('split.wrong', money(total, currency))}
          </Text>
          <Text look="small">{t('split.hint')}</Text>
        </>
      )}
      <Button
        disabled={saving || (split.people.length > 0 && !parts) || !!adding?.trim()}
        onPress={() => onDone(split)}
      >
        {t('done')}
      </Button>
      <Button kind="second" onPress={onClose}>
        {t('back')}
      </Button>
    </Sheet>
  );
}

const known = (names: string[]): Split => ({
  people: names.map((name) => ({ id: name, name, typed: null })),
  mine: true,
});
