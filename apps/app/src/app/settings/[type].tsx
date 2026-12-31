import { Redirect, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useBook } from '../../lib/book';
import { useText } from '../../lib/text';
import { CategoryAdder, CategorySheet } from '../../ui/categories';
import { Heading, Page, Tile, Tiles } from '../../ui/kit';

/** Main categories only. Opening one shows its subcategories. */
export default function Categories() {
  const { type } = useLocalSearchParams<{ type: string }>();
  const { t, category: nameOf } = useText();
  const { book } = useBook();
  const [openId, setOpenId] = useState<string | null>(null);
  if (type !== 'expense' && type !== 'income') return <Redirect href="/settings" />;

  const open = book.categories.find((c) => c.id === openId);
  const main = book.categories
    .filter((c) => c.type === type && !c.parentId)
    .sort((a, b) => Number(a.hidden) - Number(b.hidden));
  const detail = (id: string, hidden: boolean) => {
    if (hidden) return t('hidden');
    const subs = book.categories.filter((c) => c.parentId === id).length;
    return subs === 0 ? undefined : subs === 1 ? t('category.subsOne') : t('category.subs', subs);
  };

  return (
    <Page>
      <Heading
        title={t(type === 'expense' ? 'settings.spending' : 'settings.income')}
        back="/settings"
      />
      <View style={{ marginBottom: 14, alignItems: 'flex-start' }}>
        <CategoryAdder type={type} parentId={null} label={t('add.newCategory')} />
      </View>
      <Tiles>
        {main.map((c) => (
          <Tile
            key={c.id}
            title={nameOf(c)}
            detail={detail(c.id, c.hidden)}
            onPress={() => setOpenId(c.id)}
          />
        ))}
      </Tiles>
      {open && (
        <CategorySheet
          key={open.id}
          category={open}
          onOpen={setOpenId}
          onClose={() => setOpenId(null)}
        />
      )}
    </Page>
  );
}
