import type { AccountKind } from '@mullu/schemas';
import { useBook } from '../lib/book';
import { mainCategories } from '../lib/entry';
import { useText } from '../lib/text';
import { View } from 'react-native';
import { Badge, lookOf } from './badge';
import { Button, Chip, Sheet, Text, Wrap } from './kit';

/** Another account for a saved record or payment. Its own stays listed even when hidden. */
export function AccountSheet({
  value,
  not,
  kinds,
  onPick,
  onClose,
}: {
  value: string | null;
  /** The other side of a transfer. */
  not: string | null;
  /** Only accounts of these kinds. */
  kinds?: readonly AccountKind[];
  onPick: (id: string) => void;
  onClose: () => void;
}) {
  const { t } = useText();
  const { book } = useBook();
  return (
    <Sheet title={t('payment.account')} onClose={onClose}>
      <View role="radiogroup" style={{ gap: 8 }}>
        {book.accounts
          .filter((a) => (!a.hidden || a.id === value) && a.id !== not)
          .filter((a) => !kinds || kinds.includes(a.kind) || a.id === value)
          .map((a) => (
            <Chip
              key={a.id}
              start={<Badge look={lookOf(a)} size={28} />}
              on={a.id === value}
              onPress={() => onPick(a.id)}
            >
              {a.name}
            </Chip>
          ))}
      </View>
    </Sheet>
  );
}

interface CategoryProps {
  type: 'expense' | 'income';
  value: string | null;
  onPick: (id: string) => void;
}

/** Main categories and, once one is chosen, its subcategories. */
export function CategoryChips({ type, value, onPick }: CategoryProps) {
  const { t, category: nameOf } = useText();
  const { book } = useBook();
  const chosen = book.categories.find((c) => c.id === value);
  const mainId = chosen?.parentId ?? chosen?.id;
  const subs = book.categories.filter((c) => mainId && c.parentId === mainId && !c.hidden);
  return (
    <>
      <Wrap label={t('payment.category')}>
        {mainCategories(book.categories, type).map((c) => (
          <Chip key={c.id} on={c.id === mainId} onPress={() => onPick(c.id)}>
            {nameOf(c)}
          </Chip>
        ))}
      </Wrap>
      {subs.length > 0 && (
        <>
          <Text look="small">{t('category.sub')}</Text>
          <Wrap label={t('category.sub')}>
            {subs.map((c) => (
              <Chip key={c.id} on={c.id === value} onPress={() => onPick(c.id)}>
                {nameOf(c)}
              </Chip>
            ))}
          </Wrap>
        </>
      )}
    </>
  );
}

/** Another category or subcategory. It stays open, because a subcategory is a second tap. */
export function CategorySheet({ onClose, ...chips }: CategoryProps & { onClose: () => void }) {
  const { t } = useText();
  return (
    <Sheet title={t('payment.category')} onClose={onClose}>
      <CategoryChips {...chips} />
      <Button onPress={onClose}>{t('done')}</Button>
    </Sheet>
  );
}
