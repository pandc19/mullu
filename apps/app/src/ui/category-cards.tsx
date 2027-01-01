import type { CategorySpending } from '@mullu/schemas';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useBook } from '../lib/book';
import { part } from '../lib/chart';
import { money, useText } from '../lib/text';
import { useLeft } from './budgets';
import { Bar } from './charts';
import { Button, Chip, Text, Tile, Tiles, Wrap } from './kit';

/** Three rows: the rest of Home stays close. */
const FEW = 6;

/** This month as a card per category: what was spent, or what came in. */
export function CategoryCards() {
  const { t, category: nameOf } = useText();
  const { book } = useBook();
  const router = useRouter();
  const left = useLeft();
  const [type, setType] = useState<'expense' | 'income'>('expense');
  const [all, setAll] = useState(false);
  const { spentIn, receivedFrom } = book.month;
  const { currency } = book.workspace;
  // Nothing to say on the first day of a month without budgets.
  if (!spentIn.length && !receivedFrom.length) return null;

  const list = type === 'expense' ? spentIn : receivedFrom;
  const shown = all || list.length <= FEW ? list : list.slice(0, FEW);
  const card = (c: CategorySpending) => (
    <Tile
      key={c.id}
      title={nameOf(book.categories.find((x) => x.id === c.id))}
      end={`${type === 'income' ? '+' : ''}${money(c.spent, currency)}`}
      income={type === 'income'}
      onPress={() => router.navigate({ pathname: '/spending/[id]', params: { id: c.id } })}
    >
      {c.limit && c.left && (
        <View style={{ gap: 4, marginTop: 4 }}>
          <Bar size={part(c.spent, c.limit)} full={BigInt(c.left) < 0n} onFill />
          <Text look="small">{left(c.left)}</Text>
        </View>
      )}
    </Tile>
  );
  return (
    <View role="region" aria-label={t('spending.categories')} style={{ gap: 10, marginTop: 14 }}>
      <Wrap label={t('show')}>
        {(['expense', 'income'] as const).map((x) => (
          <Chip
            key={x}
            on={x === type}
            onPress={() => {
              setType(x);
              setAll(false);
            }}
          >
            {t(x)}
          </Chip>
        ))}
      </Wrap>
      {list.length ? (
        <Tiles>{shown.map(card)}</Tiles>
      ) : (
        <Text look="small">{t(type === 'expense' ? 'spending.none' : 'spending.noneIn')}</Text>
      )}
      {list.length > FEW && (
        <Button kind="plain" onPress={() => setAll(!all)}>
          {all ? t('home.less') : t('home.more', list.length - FEW)}
        </Button>
      )}
    </View>
  );
}
