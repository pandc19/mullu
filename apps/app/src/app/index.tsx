import { newId, parseMinor } from '@mullu/core';
import type { Account, LedgerRecord, NewRecord } from '@mullu/schemas';
import { useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useBook } from '../lib/book';
import { mainCategories, press, usual } from '../lib/entry';
import { money, useText } from '../lib/text';
import { Badge, lookOf } from '../ui/badge';
import { DateSheet } from '../ui/date-sheet';
import { AddName, Button, Chip, Field, NewChip, Scroller, Sheet, Text } from '../ui/kit';
import { brand, fonts, useColors, useCompact } from '../ui/theme';

type Type = NewRecord['type'];
const types: Type[] = ['expense', 'income', 'transfer'];
const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'del'];

/** The app opens here, ready to type. Only the amount and the category are required. */
export default function Add() {
  const c = useColors();
  const compact = useCompact();
  const router = useRouter();
  const { t, category: nameOf, day } = useText();
  const { book, change, saving, dismiss } = useBook();

  const accounts = book.accounts.filter((a) => !a.hidden);
  const lastUsed = book.recent.find((r) => accounts.some((a) => a.id === r.accountId))?.accountId;

  const [type, setType] = useState<Type>('expense');
  const [amount, setAmount] = useState('');
  const [categoryId, setCategoryId] = useState<string | null>(null);
  const [pickedAccount, setAccount] = useState<string | null>(null);
  const [pickedTo, setTo] = useState<string | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [fee, setFee] = useState<string | null>(null);
  const [showKeys, setShowKeys] = useState(true);
  const [sheet, setSheet] = useState<'account' | 'to' | 'date' | null>(null);
  const [adding, setAdding] = useState<{ parentId: string | null; name: string } | null>(null);
  const started = useRef<number | null>(null);
  // Kept until the record is saved, so trying again after a lost answer can't save it twice.
  const id = useRef(newId());

  const accountId = pickedAccount ?? lastUsed ?? accounts[0]?.id;
  const toId = pickedTo ?? accounts.find((a) => a.id !== accountId)?.id;
  const nameOfAccount = (which: string | undefined) =>
    book.accounts.find((a) => a.id === which)?.name ?? '—';
  const transfer = type === 'transfer';
  const cents = parseMinor(amount) ?? 0n;
  const feeCents = fee ? parseMinor(fee) : 0n;
  const selected = book.categories.find((x) => x.id === categoryId);
  const mainId = selected?.parentId ?? selected?.id ?? null;
  const subs = book.categories.filter((x) => mainId && x.parentId === mainId && !x.hidden);
  const feeCategory =
    book.categories.find((x) => x.starterKey === 'fees') ??
    mainCategories(book.categories, 'expense')[0];
  const ready =
    cents > 0n &&
    accountId !== undefined &&
    (transfer
      ? toId !== undefined && toId !== accountId && feeCents !== undefined
      : selected !== undefined);
  const keypad = showKeys || cents === 0n;

  const type_ = (key: string) => {
    started.current ??= performance.now();
    setShowKeys(true);
    dismiss(); // The last message must not cover Save.
    setAmount((before) => press(before, key));
  };
  const onKey = useRef(type_);
  onKey.current = type_;
  useEffect(() => {
    if (Platform.OS !== 'web') return;
    const listen = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (target.closest('input, textarea, [role=dialog]')) return;
      const key = event.key === ',' ? '.' : event.key === 'Backspace' ? 'del' : event.key;
      if (keys.includes(key)) onKey.current(key);
    };
    document.addEventListener('keydown', listen);
    return () => document.removeEventListener('keydown', listen);
  }, []);

  const undo = (record: string) => () =>
    void change('POST', `/records/${record}/delete`, undefined, { message: t('home.deleted') });

  const save = async () => {
    if (!ready || accountId === undefined) return;
    const record = id.current;
    const base = {
      id: record,
      amount: String(cents),
      date: date ?? book.today,
      name: note?.trim() ?? '',
      accountId,
    };
    const body: NewRecord = transfer
      ? {
          ...base,
          type: 'transfer',
          toAccountId: toId!,
          ...(feeCents && feeCategory
            ? { fee: { amount: String(feeCents), categoryId: feeCategory.id } }
            : {}),
        }
      : { ...base, type, categoryId: categoryId! };
    const seconds = started.current
      ? ((performance.now() - started.current) / 1000).toFixed(1)
      : null;
    const message = seconds
      ? t('add.savedIn', money(cents, book.workspace.currency), seconds)
      : t('add.saved', money(cents, book.workspace.currency));
    if (await change('POST', '/records', body, { message, undo: undo(record) })) {
      id.current = newId();
      started.current = null;
      setAmount('');
      setCategoryId(null);
      setDate(null);
      setNote(null);
      setFee(null);
      setShowKeys(true);
      setType('expense');
    }
  };

  const again = (r: LedgerRecord) => {
    const record = newId();
    const body: NewRecord = {
      id: record,
      type: 'expense',
      amount: r.amount,
      date: book.today,
      name: r.name,
      accountId: accounts.some((a) => a.id === r.accountId) ? r.accountId : accountId!,
      categoryId: r.categoryId!,
    };
    void change('POST', '/records', body, {
      message: t('add.saved', money(r.amount, book.workspace.currency)),
      undo: undo(record),
    });
  };

  const addCategory = async () => {
    if (!adding || transfer || !adding.name.trim()) return;
    const body = { id: newId(), type, name: adding.name.trim(), parentId: adding.parentId };
    // No message: the category appears chosen.
    if (await change('POST', '/categories', body)) {
      setCategoryId(body.id);
      setAdding(null);
    }
  };

  if (!accounts.length) {
    return (
      <View style={{ flex: 1, justifyContent: 'center', padding: 24, gap: 16 }}>
        <Text look="title">{t('add.firstAccount')}</Text>
        <Button onPress={() => router.navigate('/accounts?new=1')}>{t('accounts.new')}</Button>
      </View>
    );
  }

  const choices = (parentId: string | null) =>
    adding && adding.parentId === parentId ? (
      <AddName
        label={t('category.name')}
        value={adding.name}
        onChange={(name) => setAdding({ parentId, name })}
        onAdd={() => void addCategory()}
        onCancel={() => setAdding(null)}
      />
    ) : (
      <Scroller
        // A new record starts from the first category again.
        key={`${id.current} ${parentId}`}
        label={t(parentId ? 'category.sub' : 'add.chooseCategory')}
      >
        {(parentId ? subs : mainCategories(book.categories, type as 'expense' | 'income')).map(
          (x) => (
            <Chip
              key={x.id}
              on={parentId ? x.id === categoryId : x.id === mainId}
              onPress={() => setCategoryId(x.id === categoryId ? x.parentId : x.id)}
            >
              {nameOf(x)}
            </Chip>
          ),
        )}
        <NewChip
          label={
            parentId
              ? t('add.newIn', nameOf(book.categories.find((x) => x.id === parentId)))
              : t('add.newCategory')
          }
          onPress={() => setAdding({ parentId, name: '' })}
        >
          {t('new')}
        </NewChip>
      </Scroller>
    );

  const box = (
    label: string,
    value: string,
    open: 'account' | 'to' | 'date',
    accountOf?: Account,
  ) => (
    <Pressable
      role="button"
      aria-label={`${label}: ${value}`}
      onPress={() => setSheet(open)}
      style={{
        flex: 1,
        flexDirection: 'row',
        alignItems: 'center',
        gap: 8,
        backgroundColor: brand.plum,
        borderRadius: 12,
        paddingHorizontal: 12,
        paddingVertical: compact === 2 ? 4 : 8,
        minHeight: 48,
      }}
    >
      {accountOf && <Badge look={lookOf(accountOf)} size={28} />}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text look="small" style={{ color: brand.white, fontSize: 13 }}>
          {label}
        </Text>
        <Text look="bold" numberOfLines={1} style={{ color: brand.white }}>
          {value}
        </Text>
      </View>
    </Pressable>
  );
  const chosenDate = date ?? book.today;
  const repeated = usual(book.recent);
  const size = (amount.length > 6 ? 50 : 72) - compact * 13;

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ flexGrow: 1, paddingBottom: 4 }}
      >
        <View
          style={{
            backgroundColor: brand.coral,
            paddingHorizontal: 20,
            paddingTop: compact ? 4 : 14,
            paddingBottom: compact ? 10 : 18,
          }}
        >
          <View
            role="radiogroup"
            style={{ flexDirection: 'row', justifyContent: 'center', gap: 4 }}
          >
            {types.map((x) => (
              <Pressable
                key={x}
                role="radio"
                aria-checked={type === x}
                onPress={() => {
                  setType(x);
                  setCategoryId(null);
                  setAdding(null);
                }}
                style={{
                  minHeight: 44,
                  paddingHorizontal: 14,
                  borderRadius: 12,
                  justifyContent: 'center',
                  backgroundColor: type === x ? brand.plum : undefined,
                }}
              >
                <Text look="bold" style={{ color: type === x ? brand.white : brand.plum }}>
                  {t(x)}
                </Text>
              </Pressable>
            ))}
          </View>
          <Pressable
            role="button"
            aria-label={t('add.amount', `$${amount || '0'}`)}
            onPress={() => setShowKeys(true)}
            style={{
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'center',
              height: 92 - compact * 19,
            }}
          >
            <Text style={{ fontFamily: fonts.number, fontSize: size * 0.48, color: brand.white }}>
              ${' '}
            </Text>
            <Text style={{ fontFamily: fonts.number, fontSize: size, color: brand.white }}>
              {amount || '0'}
            </Text>
          </Pressable>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            {box(
              t(transfer ? 'add.from' : type === 'income' ? 'add.into' : 'add.paidWith'),
              nameOfAccount(accountId),
              'account',
              accounts.find((a) => a.id === accountId),
            )}
            {transfer
              ? box(
                  t('add.to'),
                  nameOfAccount(toId),
                  'to',
                  accounts.find((a) => a.id === toId),
                )
              : box(
                  t('add.date'),
                  chosenDate === book.today ? t('add.today') : day(chosenDate, book.today),
                  'date',
                )}
          </View>
        </View>

        <View
          style={{
            paddingHorizontal: 20,
            paddingVertical: compact ? 8 : 16,
            gap: compact ? 6 : 12,
          }}
        >
          {transfer ? (
            <Text look="small">{t('add.transferHint')}</Text>
          ) : (
            <>
              {choices(null)}
              {mainId && choices(mainId)}
            </>
          )}
          {!keypad && note !== null && (
            <Field
              label={t('add.note')}
              autoFocus
              value={note}
              onChangeText={setNote}
              placeholder={t('add.notePlaceholder')}
              onSubmitEditing={() => void save()}
            />
          )}
          {!keypad && transfer && fee !== null && (
            <Field
              label={t('add.feeAmount')}
              autoFocus={note === null}
              value={fee}
              onChangeText={setFee}
              inputMode="decimal"
              placeholder="0.40"
            />
          )}
          {amount || categoryId || transfer ? (
            <View style={{ flexDirection: 'row', gap: 20 }}>
              {(keypad || note === null) && (
                <Button
                  kind="plain"
                  onPress={() => {
                    setNote(note ?? '');
                    setShowKeys(false);
                  }}
                >
                  {note || t('add.note')}
                </Button>
              )}
              {transfer && (keypad || fee === null) && (
                <Button
                  kind="plain"
                  onPress={() => {
                    setFee(fee ?? '');
                    setShowKeys(false);
                  }}
                >
                  {fee ? `${t('add.feeAmount')}: $${fee}` : t('add.fee')}
                </Button>
              )}
              {transfer && (
                <Button kind="plain" onPress={() => setSheet('date')}>
                  {chosenDate === book.today ? t('add.today') : day(chosenDate, book.today)}
                </Button>
              )}
            </View>
          ) : (
            repeated.length > 0 && (
              <View style={{ gap: 6 }}>
                {compact < 2 && <Text look="quiet">{t('add.again')}</Text>}
                <Scroller label={t('add.again')}>
                  {repeated.map((r) => (
                    <Button
                      key={r.id}
                      kind="second"
                      style={{ minHeight: 44, borderRadius: 12 }}
                      onPress={() => again(r)}
                    >
                      {`${r.name || nameOf(book.categories.find((x) => x.id === r.categoryId))} ${money(r.amount, book.workspace.currency)}`}
                    </Button>
                  ))}
                </Scroller>
              </View>
            )
          )}
        </View>

        {keypad && (
          <View
            style={{
              flexDirection: 'row',
              flexWrap: 'wrap',
              marginTop: 'auto',
              paddingHorizontal: 12,
            }}
          >
            {keys.map((key) => (
              <Pressable
                key={key}
                role="button"
                aria-label={key === 'del' ? t('add.deleteDigit') : key}
                onPress={() => type_(key)}
                style={({ pressed }) => ({
                  width: `${100 / 3}%`,
                  height: [52, 46, 38][compact],
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: 12,
                  backgroundColor: pressed ? c.fill : undefined,
                })}
              >
                {key === 'del' ? (
                  <Svg width={26} height={20} viewBox="0 0 26 20" fill="none">
                    <Path
                      d="M8 2h16v16H8L1 10ZM13 7l6 6M19 7l-6 6"
                      stroke={c.text}
                      strokeWidth={2}
                      strokeLinecap="round"
                      strokeLinejoin="round"
                    />
                  </Svg>
                ) : (
                  <Text style={{ fontFamily: fonts.number, fontSize: compact === 2 ? 23 : 26 }}>
                    {key}
                  </Text>
                )}
              </Pressable>
            ))}
          </View>
        )}
      </ScrollView>

      <View style={{ paddingHorizontal: 20, paddingVertical: compact === 2 ? 4 : 10 }}>
        <Button onPress={() => void save()} disabled={!ready || saving}>
          {ready
            ? t('add.save', money(cents, book.workspace.currency))
            : cents === 0n
              ? t('add.typeAmount')
              : t(transfer ? 'add.chooseAccounts' : 'add.chooseCategory')}
        </Button>
      </View>

      {sheet === 'date' && (
        <DateSheet
          value={chosenDate}
          today={book.today}
          onPick={(picked) => {
            setDate(picked);
            setSheet(null);
          }}
          onClose={() => setSheet(null)}
        />
      )}
      {(sheet === 'account' || sheet === 'to') && (
        <Sheet
          title={t(
            sheet === 'to'
              ? 'add.to'
              : transfer
                ? 'add.from'
                : type === 'income'
                  ? 'add.into'
                  : 'add.paidWith',
          )}
          onClose={() => setSheet(null)}
        >
          <View role="radiogroup" style={{ gap: 8 }}>
            {accounts.map((a) => (
              <Chip
                key={a.id}
                start={<Badge look={lookOf(a)} size={28} />}
                on={a.id === (sheet === 'to' ? toId : accountId)}
                onPress={() => {
                  (sheet === 'to' ? setTo : setAccount)(a.id);
                  setSheet(null);
                }}
              >
                {a.name}
              </Chip>
            ))}
          </View>
          <Button kind="second" onPress={() => router.navigate('/accounts?new=1')}>
            {t('accounts.new')}
          </Button>
        </Sheet>
      )}
    </View>
  );
}
