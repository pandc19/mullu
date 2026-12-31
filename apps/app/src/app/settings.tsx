import { newId } from '@mullu/core';
import type { Language } from '@mullu/i18n';
import { languageNames } from '@mullu/i18n';
import type { Category } from '@mullu/schemas';
import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { View } from 'react-native';
import { signOut } from '../lib/api';
import { useBook } from '../lib/book';
import { useText } from '../lib/text';
import { AddName, Button, Chip, Field, NewChip, Page, Row, Sheet, Text, Wrap } from '../ui/kit';

export default function Settings() {
  const { t, choice, choose, category: nameOf } = useText();
  const { book } = useBook();
  const client = useQueryClient();
  const [openId, setOpenId] = useState<string | null>(null);
  const open = book.categories.find((c) => c.id === openId);

  const list = (type: Category['type']) => {
    const row = (c: Category) => (
      <Row
        key={c.id}
        title={nameOf(c)}
        inset={c.parentId !== null}
        end={c.hidden ? <Text look="quiet">{t('hidden')}</Text> : null}
        onPress={() => setOpenId(c.id)}
      />
    );
    return book.categories
      .filter((c) => c.type === type && !c.parentId)
      .flatMap((main) => [
        row(main),
        ...book.categories.filter((c) => c.parentId === main.id).map(row),
      ]);
  };

  return (
    <Page>
      <Text look="title">{t('nav.settings')}</Text>
      <Text look="heading" style={{ marginTop: 24, marginBottom: 10 }}>
        {t('settings.language')}
      </Text>
      <Wrap label={t('settings.language')}>
        <Chip on={choice === null} onPress={() => choose(null)}>
          {t('settings.phoneLanguage')}
        </Chip>
        {(Object.keys(languageNames) as Language[]).map((language) => (
          <Chip key={language} on={choice === language} onPress={() => choose(language)}>
            {languageNames[language]}
          </Chip>
        ))}
      </Wrap>

      {(['expense', 'income'] as const).map((type) => (
        <View key={type}>
          <Text look="heading" style={{ marginTop: 28 }}>
            {t(type === 'expense' ? 'settings.spending' : 'settings.income')}
          </Text>
          {list(type)}
          <View style={{ marginTop: 12, alignItems: 'flex-start' }}>
            <CategoryAdder type={type} parentId={null} label={t('add.newCategory')} />
          </View>
        </View>
      ))}

      <Text look="small" style={{ marginTop: 36, marginBottom: 10 }}>
        {t('settings.signedInAs', book.user.email)}
      </Text>
      <Button
        kind="second"
        onPress={() => {
          void signOut()
            .then(() => client.resetQueries({ queryKey: ['book'] }))
            .catch(() => client.invalidateQueries({ queryKey: ['book'] }));
        }}
      >
        {t('signOut')}
      </Button>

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

function CategoryAdder({
  type,
  parentId,
  label,
}: {
  type: Category['type'];
  parentId: string | null;
  label: string;
}) {
  const { t } = useText();
  const { change } = useBook();
  const [name, setName] = useState<string | null>(null);
  if (name === null) return <NewChip onPress={() => setName('')}>{label}</NewChip>;
  const add = async () => {
    if (!name.trim()) return;
    const body = { id: newId(), type, name: name.trim(), parentId };
    if (await change('POST', '/categories', body, { message: t('category.added', body.name) })) {
      setName(null);
    }
  };
  return (
    <AddName
      label={t('category.name')}
      value={name}
      onChange={setName}
      onAdd={() => void add()}
      onCancel={() => setName(null)}
    />
  );
}

function CategorySheet({
  category,
  onOpen,
  onClose,
}: {
  category: Category;
  onOpen: (id: string) => void;
  onClose: () => void;
}) {
  const { t, category: nameOf } = useText();
  const { book, change, saving } = useBook();
  const [name, setName] = useState(nameOf(category));
  const [parentId, setParentId] = useState(category.parentId);
  const subs = book.categories.filter((c) => c.parentId === category.id);
  const records = [category, ...subs].reduce((sum, c) => sum + c.records, 0);
  const send = async (body: object, message: string) => {
    if (await change('PATCH', `/categories/${category.id}`, body, { message })) onClose();
  };
  const save = () => {
    const renamed = name.trim() !== nameOf(category);
    const body = {
      ...(renamed ? { name: name.trim() } : {}),
      ...(parentId === category.parentId ? {} : { parentId }),
    };
    if (Object.keys(body).length) void send(body, t('category.saved'));
    else onClose();
  };

  return (
    <Sheet
      title={nameOf(category)}
      detail={
        records === 0
          ? t('category.unused')
          : records === 1
            ? t('category.usedOne')
            : t('category.used', records)
      }
      onClose={onClose}
    >
      <Field label={t('category.name')} value={name} onChangeText={setName} />
      {subs.length === 0 && (
        <View style={{ gap: 6 }}>
          <Text look="small">{t('category.partOf')}</Text>
          <Wrap label={t('category.partOf')}>
            <Chip on={parentId === null} onPress={() => setParentId(null)}>
              {t('category.alone')}
            </Chip>
            {book.categories
              .filter(
                (c) =>
                  c.type === category.type &&
                  !c.parentId &&
                  c.id !== category.id &&
                  (!c.hidden || c.id === parentId),
              )
              .map((c) => (
                <Chip key={c.id} on={parentId === c.id} onPress={() => setParentId(c.id)}>
                  {nameOf(c)}
                </Chip>
              ))}
          </Wrap>
        </View>
      )}
      {category.parentId === null && (
        <View style={{ gap: 6 }}>
          <Text look="small">{t('category.sub')}</Text>
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8 }}>
            {subs.map((c) => (
              <Button
                key={c.id}
                kind="second"
                style={{ minHeight: 44, borderRadius: 12 }}
                onPress={() => onOpen(c.id)}
              >
                {nameOf(c)}
              </Button>
            ))}
            <CategoryAdder
              type={category.type}
              parentId={category.id}
              label={t('category.addSub')}
            />
          </View>
        </View>
      )}
      <Button onPress={save} disabled={saving || !name.trim()}>
        {t('save')}
      </Button>
      <Button
        kind="second"
        onPress={() =>
          void send(
            { hidden: !category.hidden },
            t(category.hidden ? 'home.restored' : 'category.hidden'),
          )
        }
      >
        {t(category.hidden ? 'showAgain' : 'hide')}
      </Button>
      <Button kind="second" onPress={onClose}>
        {t('cancel')}
      </Button>
    </Sheet>
  );
}
