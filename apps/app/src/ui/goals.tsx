import { formatMinor, newId, parseMinor } from '@mullu/core';
import type { Goal, GoalChange, NewGoal } from '@mullu/schemas';
import { goalKinds, holdsGoals } from '@mullu/schemas';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useBook } from '../lib/book';
import { part } from '../lib/chart';
import { money, useText } from '../lib/text';
import { NewAccountSheet } from './accounts';
import { Bar } from './charts';
import { Button, Chip, Field, Row, Sheet, Text, Wrap } from './kit';
import { AccountSheet } from './pickers';
import { useColors } from './theme';

/** Goals with how far each one is. Tapping one changes it. */
export function Goals({ goals }: { goals: Goal[] }) {
  const { t, monthName } = useText();
  const c = useColors();
  const { book } = useBook();
  const [open, setOpen] = useState<Goal | null>(null);
  const show = (cents: string) => money(cents, book.workspace.currency);
  const next = (g: Goal) => {
    if (g.missing === '0') return t('goals.reached');
    if (!g.by) return t('goals.missing', show(g.missing));
    return g.monthly
      ? t('goals.monthly', show(g.monthly), monthName(g.by))
      : t('goals.late', show(g.missing), monthName(g.by));
  };
  return (
    <>
      {goals.map((g) => (
        <Pressable
          key={g.id}
          role="button"
          onPress={() => setOpen(g)}
          style={{ paddingVertical: 12, gap: 6, borderBottomWidth: 1, borderColor: c.line }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 12 }}>
            <Text look="bold" style={{ flex: 1 }}>
              {g.name}
            </Text>
            <Text look="quiet">{t('goals.of', show(g.saved), show(g.target))}</Text>
          </View>
          <Bar size={part(g.saved, g.target)} income />
          <Text look="small">{next(g)}</Text>
        </Pressable>
      ))}
      {open && <GoalSheet goal={open} onClose={() => setOpen(null)} />}
    </>
  );
}

/** A month from now on, for something that can be years away. */
function MonthSheet({
  value,
  onPick,
  onClose,
}: {
  value: string | null;
  onPick: (month: string | null) => void;
  onClose: () => void;
}) {
  const { t, language } = useText();
  const { book } = useBook();
  const now = book.today.slice(0, 7);
  const thisYear = Number(now.slice(0, 4));
  const [year, setYear] = useState(Number((value ?? now).slice(0, 4)));
  const years = Array.from({ length: 10 }, (_, i) => thisYear + i);
  const months = Array.from(
    { length: 12 },
    (_, i) => `${year}-${String(i + 1).padStart(2, '0')}`,
  ).filter((m) => m >= now);
  return (
    <Sheet title={t('goals.by')} onClose={onClose}>
      <Wrap label={t('goals.year')}>
        {years.map((y) => (
          <Chip key={y} on={y === year} onPress={() => setYear(y)}>
            {String(y)}
          </Chip>
        ))}
      </Wrap>
      <Wrap label={t('goals.month')}>
        {months.map((m) => (
          <Chip key={m} on={m === value} onPress={() => onPick(m)}>
            {new Date(`${m}-01T12:00:00`).toLocaleDateString(language, { month: 'long' })}
          </Chip>
        ))}
      </Wrap>
      <Button kind="second" onPress={() => onPick(null)}>
        {t('goals.noMonth')}
      </Button>
    </Sheet>
  );
}

/** What it is for, how much and, if there is one, by when. */
export function GoalSheet({
  goal,
  onClose,
}: {
  /** None: a new one. */
  goal?: Goal;
  onClose: () => void;
}) {
  const { t, monthName } = useText();
  const { book, change, saving } = useBook();
  const [id] = useState(newId);
  const usable = book.accounts.filter((a) => !a.hidden && holdsGoals(a.kind));
  const [name, setName] = useState(goal?.name ?? '');
  const [text, setText] = useState(
    goal ? formatMinor(BigInt(goal.target)).replaceAll(',', '') : '',
  );
  const [by, setBy] = useState(goal?.by ?? null);
  const [picked, setAccount] = useState(goal?.accountId ?? null);
  const [step, setStep] = useState<'main' | 'month' | 'account'>('main');
  const back = () => setStep('main');
  const account =
    book.accounts.find((a) => a.id === picked) ??
    usable.find((a) => a.kind === 'savings') ??
    usable[0];
  const cents = parseMinor(text);
  const ready = name.trim() && cents && cents > 0n && account;
  const path = `/goals/${goal?.id}`;
  const isFirst = book.goals.find((g) => g.accountId === goal?.accountId)?.id === goal?.id;

  // Somewhere to keep the money comes first, without leaving this screen.
  if (!account) {
    return (
      <NewAccountSheet
        kinds={goalKinds}
        detail={t('goals.needsAccount')}
        onClose={(added) => !added && onClose()}
      />
    );
  }

  const save = async () => {
    if (!ready) return;
    const body = { name: name.trim(), target: String(cents), accountId: account.id, by };
    const saved = goal
      ? await change('PATCH', path, body satisfies GoalChange, { message: t('category.saved') })
      : await change('POST', '/goals', { ...body, id } satisfies NewGoal, {
          message: t('goals.added', body.name),
        });
    if (saved) onClose();
  };
  const fillFirst = async () => {
    const body: GoalChange = { first: true };
    if (await change('PATCH', path, body, { message: t('goals.isFirst', goal!.name) })) onClose();
  };
  const remove = async () => {
    const done = {
      message: t('goals.removed', goal!.name),
      undo: () => void change('PATCH', path, { removed: false } satisfies GoalChange),
    };
    if (await change('PATCH', path, { removed: true } satisfies GoalChange, done)) onClose();
  };

  if (step === 'month')
    return (
      <MonthSheet
        value={by}
        onPick={(month) => {
          setBy(month);
          back();
        }}
        onClose={back}
      />
    );
  if (step === 'account')
    return (
      <AccountSheet
        value={account.id}
        not={null}
        kinds={goalKinds}
        onPick={(next) => {
          setAccount(next);
          back();
        }}
        onClose={back}
      />
    );
  return (
    <Sheet title={goal?.name ?? t('goals.new')} onClose={onClose}>
      <Field
        label={t('goals.what')}
        autoFocus={!goal}
        value={name}
        onChangeText={setName}
        placeholder={t('goals.example')}
      />
      <Field
        label={t('goals.target')}
        value={text}
        onChangeText={setText}
        inputMode="decimal"
        placeholder="0.00"
        selectTextOnFocus
        onSubmitEditing={() => void save()}
      />
      <View>
        <Row
          title={t('goals.by')}
          end={<Text look="quiet">{by ? monthName(by) : t('goals.noMonth')}</Text>}
          onPress={() => setStep('month')}
        />
        <Row
          title={t('goals.where')}
          end={<Text look="quiet">{account.name}</Text>}
          onPress={() => setStep('account')}
        />
      </View>
      <Button disabled={saving || !ready} onPress={() => void save()}>
        {t('save')}
      </Button>
      {goal && !isFirst && (
        <Button kind="second" disabled={saving} onPress={() => void fillFirst()}>
          {t('goals.first')}
        </Button>
      )}
      {goal && (
        <View style={{ gap: 6 }}>
          <Button kind="second" disabled={saving} onPress={() => void remove()}>
            {t('goals.remove')}
          </Button>
          <Text look="small">{t('goals.removeHint')}</Text>
        </View>
      )}
      <Button kind="second" onPress={onClose}>
        {t('cancel')}
      </Button>
    </Sheet>
  );
}
