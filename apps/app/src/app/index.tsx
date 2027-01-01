import type { Charge } from '@mullu/core';
import { chargesOn, newId, parseMinor, totalOf } from '@mullu/core';
import type { Account, LedgerRecord, NewPayer, NewRecord, Repeat } from '@mullu/schemas';
import { repeats } from '@mullu/schemas';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Platform, Pressable, ScrollView, View } from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useBook } from '../lib/book';
import { feeCategoryOf, mainCategories, noteText, press, usual } from '../lib/entry';
import { following, useRuleChange } from '../lib/rules';
import { money, useText } from '../lib/text';
import { Badge, lookOf } from '../ui/badge';
import { ChargesSheet } from '../ui/charges';
import { DateSheet } from '../ui/date-sheet';
import { Ask } from '../ui/guide';
import {
  AddName,
  Button,
  Check,
  Chip,
  Field,
  NewChip,
  Row,
  Scroller,
  Sheet,
  Text,
} from '../ui/kit';
import type { PaidFor } from '../ui/paid-back';
import { PaidForSheet } from '../ui/paid-back';
import { RepeatSheet } from '../ui/repeat';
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
  // Starting a recurring payment from the list of services fills in what is known.
  const given = useLocalSearchParams<{ repeat?: string; name?: string; category?: string }>();
  const [repeat, setRepeat] = useState<Repeat | null>(
    repeats.find((r) => r === given.repeat) ?? null,
  );
  const [auto, setAuto] = useState(true);
  const send = useRuleChange();
  const suggested = [given.category, given.category && 'subscriptions']
    .map((key) => book.categories.find((x) => key && x.starterKey === key && !x.hidden))
    .find(Boolean);
  const [categoryId, setCategoryId] = useState<string | null>(suggested?.id ?? null);
  const [pickedAccount, setAccount] = useState<string | null>(null);
  const [pickedTo, setTo] = useState<string | null>(null);
  const [date, setDate] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(given.name ?? null);
  const [fee, setFee] = useState<string | null>(null);
  const [charges, setCharges] = useState<Charge[]>([]);
  const [pickedExpense, setExpense] = useState<PaidFor | null>(null);
  const [monthly, setMonthly] = useState(false);
  const [showKeys, setShowKeys] = useState(true);
  const [sheet, setSheet] = useState<
    'account' | 'to' | 'date' | 'repeat' | 'charges' | 'expense' | null
  >(null);
  const [adding, setAdding] = useState<{ parentId: string | null; name: string } | null>(null);
  const started = useRef<number | null>(null);
  // Kept until the record is saved, so trying again after a lost answer can't save it twice.
  const id = useRef(newId());
  const ruleId = useRef(newId());

  const preferred = accounts.find((a) => a.isDefault)?.id;
  const accountId = pickedAccount ?? preferred ?? lastUsed ?? accounts[0]?.id;
  const toId = pickedTo ?? accounts.find((a) => a.id !== accountId)?.id;
  const nameOfAccount = (which: string | undefined) =>
    book.accounts.find((a) => a.id === which)?.name ?? '—';
  const transfer = type === 'transfer';
  const cents = parseMinor(amount) ?? 0n;
  const feeCents = fee ? parseMinor(fee) : 0n;
  const selected = book.categories.find((x) => x.id === categoryId);
  const mainId = selected?.parentId ?? selected?.id ?? null;
  const subs = book.categories.filter((x) => mainId && x.parentId === mainId && !x.hidden);
  const feeCategory = feeCategoryOf(book.categories);
  const ask = noteText(selected);
  const forOne = type === 'income' && selected?.starterKey === 'paidBack' && !repeat;
  const expense = forOne ? pickedExpense : null;
  // The tax is only for what is bought, and what others pay has no fee.
  const taxed = transfer || forOne ? [] : charges.filter((c) => type === 'expense' || 'cents' in c);
  const total = totalOf(type, cents, taxed);
  // Somebody's part of a whole category usually comes every month.
  const canBeMonthly = !!expense && !expense.id && !!note?.trim();
  const expenseText =
    expense && (expense.name || nameOf(book.categories.find((x) => x.id === expense.categoryId)));
  const ready =
    cents > 0n &&
    total > 0n &&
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

  const clear = () => {
    id.current = newId();
    ruleId.current = newId();
    started.current = null;
    setAmount('');
    setCategoryId(null);
    setDate(null);
    setNote(null);
    setFee(null);
    setCharges([]);
    setExpense(null);
    setMonthly(false);
    setRepeat(null);
    setAuto(true);
    setShowKeys(true);
    setType('expense');
  };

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
    const withFee = !repeat && feeCents && feeCategory;
    const body: NewRecord = transfer
      ? {
          ...base,
          type: 'transfer',
          toAccountId: toId!,
          ...(withFee ? { fee: { amount: String(feeCents), categoryId: feeCategory.id } } : {}),
        }
      : {
          ...base,
          type,
          categoryId: expense?.categoryId ?? categoryId!,
          ...(taxed.length ? { charges: taxed } : {}),
          ...(expense?.id ? { paysBack: expense.id } : {}),
        };
    if (repeat) {
      const name = base.name || (transfer ? t('transfer') : nameOf(selected));
      const rule = { id: ruleId.current, repeat, auto, record: { ...body, name } };
      const message = t('repeat.saved', name, t(`repeat.${repeat}`).toLowerCase());
      if (await send(rule.id, 'POST', '/rules', rule, message)) clear();
      return;
    }
    if (canBeMonthly && monthly && expense.categoryId) {
      const { date: day, id: paid, ...rest } = base;
      const body: NewPayer = {
        ...rest,
        id: ruleId.current,
        categoryId: expense.categoryId,
        since: day.slice(0, 7),
        paid: { record: paid, date: day },
      };
      if (await change('POST', '/payers', body, { message: t('payers.added', base.name) })) clear();
      return;
    }
    const seconds = started.current
      ? ((performance.now() - started.current) / 1000).toFixed(1)
      : null;
    const message = seconds
      ? t('add.savedIn', money(total, book.workspace.currency), seconds)
      : t('add.saved', money(total, book.workspace.currency));
    if (await change('POST', '/records', body, { message, undo: undo(record) })) clear();
  };

  const again = (r: LedgerRecord) => {
    const record = newId();
    const body: NewRecord = {
      id: record,
      type: 'expense',
      amount: r.amount,
      date: book.today,
      name: r.name,
      accountId: accounts.find((a) => a.id === r.accountId)?.id ?? accountId!,
      categoryId: r.categoryId!,
      charges: r.charges,
    };
    void change('POST', '/records', body, {
      message: t('add.saved', money(r.total, book.workspace.currency)),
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

  // The category that came with a service goes first, where it can be seen.
  const first = suggested?.parentId ?? suggested?.id;
  const mains = () =>
    mainCategories(book.categories, type as 'expense' | 'income').sort(
      (a, b) => Number(b.id === first) - Number(a.id === first),
    );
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
        {(parentId ? subs : mains()).map((x) => (
          <Chip
            key={x.id}
            on={parentId ? x.id === categoryId : x.id === mainId}
            onPress={() => {
              const picked = x.id === categoryId ? x.parentId : x.id;
              setCategoryId(picked);
              // Somebody's part of an expense says little without who paid it, so that is asked at once.
              if (picked && x.starterKey === 'paidBack' && cents > 0n && note === null) {
                setNote('');
                setShowKeys(false);
              }
            }}
          >
            {nameOf(x)}
          </Chip>
        ))}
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
  const dateText = chosenDate === book.today ? t('add.today') : day(chosenDate, book.today);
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
              : box(t(repeat ? 'repeat.firstPayment' : 'add.date'), dateText, 'date')}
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
            <View>
              <Text look="small">{t('add.transferHint')}</Text>
              {!compact && <Ask topic="card" />}
            </View>
          ) : (
            <>
              {choices(null)}
              {mainId && choices(mainId)}
            </>
          )}
          {!keypad && note !== null && (
            <Field
              label={t(repeat ? 'name' : ask.label)}
              autoFocus
              value={note}
              onChangeText={setNote}
              placeholder={t(repeat ? 'repeat.namePlaceholder' : ask.placeholder)}
              onSubmitEditing={() => void save()}
            />
          )}
          {!keypad && forOne && (
            <Row
              title={t('back.which')}
              end={<Text look="quiet">{expenseText ?? t('back.choose')}</Text>}
              onPress={() => setSheet('expense')}
            />
          )}
          {!keypad && canBeMonthly && (
            <Check on={monthly} onPress={() => setMonthly(!monthly)}>
              {t('payers.every')}
            </Check>
          )}
          {!keypad && transfer && !repeat && fee !== null && (
            <Field
              label={t('add.feeAmount')}
              autoFocus={note === null}
              value={fee}
              onChangeText={setFee}
              inputMode="decimal"
              placeholder="0.40"
            />
          )}
          {amount || categoryId || transfer || repeat ? (
            <ScrollView
              horizontal
              keyboardShouldPersistTaps="handled"
              showsHorizontalScrollIndicator={false}
              style={{ marginHorizontal: -20, flexGrow: 0 }}
              contentContainerStyle={{ paddingHorizontal: 20, gap: 20, alignItems: 'center' }}
            >
              {(keypad || note === null) && (
                <Button
                  kind="plain"
                  onPress={() => {
                    setNote(note ?? '');
                    setShowKeys(false);
                  }}
                >
                  {note || t(repeat ? 'name' : ask.label)}
                </Button>
              )}
              {transfer && !repeat && (keypad || fee === null) && (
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
                <Button
                  kind="plain"
                  label={`${t(repeat ? 'repeat.firstPayment' : 'add.date')}: ${dateText}`}
                  onPress={() => setSheet('date')}
                >
                  {dateText}
                </Button>
              )}
              {!expense && (
                <Button
                  kind="plain"
                  label={`${t('repeat.ask')} ${t(repeat ? `repeat.${repeat}` : 'repeat.once')}`}
                  onPress={() => setSheet('repeat')}
                >
                  {t(repeat ? `repeat.${repeat}` : 'repeat.ask')}
                </Button>
              )}
              {keypad && forOne && (
                <Button kind="plain" onPress={() => setSheet('expense')}>
                  {expenseText ? t('back.for', expenseText) : t('back.which')}
                </Button>
              )}
              {!transfer && !forOne && cents > 0n && (
                <Button kind="plain" onPress={() => setSheet('charges')}>
                  {taxed.length
                    ? `${t(type === 'income' ? 'add.feeAmount' : 'charge.title')}: ${money(chargesOn(cents, taxed), book.workspace.currency)}`
                    : t(type === 'income' ? 'add.fee' : 'charge.add')}
                </Button>
              )}
              {repeat && (
                <Text look="small">
                  {chosenDate > book.today
                    ? t('repeat.starts', day(chosenDate, book.today))
                    : t('repeat.next', day(following(chosenDate, repeat), book.today))}
                </Text>
              )}
            </ScrollView>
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
                      {`${r.name || nameOf(book.categories.find((x) => x.id === r.categoryId))} ${money(r.total, book.workspace.currency)}`}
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
            ? repeat
              ? t(
                  'repeat.save',
                  money(total, book.workspace.currency),
                  t(`repeat.${repeat}`).toLowerCase(),
                )
              : t('add.save', money(total, book.workspace.currency))
            : total <= 0n
              ? t('add.typeAmount')
              : t(transfer ? 'add.chooseAccounts' : 'add.chooseCategory')}
        </Button>
      </View>

      {sheet === 'date' && (
        <DateSheet
          value={chosenDate}
          today={book.today}
          anyDay={repeat !== null}
          onPick={(picked) => {
            setDate(picked);
            setSheet(null);
          }}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet === 'expense' && (
        <PaidForSheet
          value={pickedExpense}
          onPick={(picked) => {
            setExpense(picked);
            setSheet(null);
          }}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet === 'charges' && !transfer && (
        <ChargesSheet
          type={type}
          amount={cents}
          value={taxed}
          onDone={(picked) => {
            setCharges(picked);
            setSheet(null);
          }}
          onClose={() => setSheet(null)}
        />
      )}
      {sheet === 'repeat' && (
        <RepeatSheet
          repeat={repeat}
          auto={auto}
          onRepeat={(picked) => {
            setRepeat(picked);
            // Without a repeat, a record can't be dated in the future.
            if (!picked && chosenDate > book.today) setDate(null);
          }}
          onAuto={setAuto}
          onClose={() => {
            setSheet(null);
            // What repeats needs a name to be found by.
            if (repeat && note === null) {
              setNote('');
              setShowKeys(false);
            }
          }}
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
