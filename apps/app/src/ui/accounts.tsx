import { formatMinor, newId, parseMinor } from '@mullu/core';
import type { Account, AccountChange, AccountKind, BalanceChange } from '@mullu/schemas';
import { accountColors, accountIcons, accountKinds, countsByKind, isDebt } from '@mullu/schemas';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useBook } from '../lib/book';
import { canPickPicture, pickPicture } from '../lib/picture';
import { money, useText } from '../lib/text';
import type { Look } from './badge';
import { Badge, badgeColors, drawnLook, lookOf } from './badge';
import { Button, Check, Chip, Field, Sheet, Text, Wrap } from './kit';
import { useColors } from './theme';

/** An overdrawn account can be negative. What is owed is always typed as a plain amount. */
function readBalance(text: string, debt: boolean): bigint | undefined {
  const negative = !debt && text.trim().startsWith('-');
  const typed = parseMinor(negative ? text.trim().slice(1) : text);
  return negative && typed !== undefined ? -typed : typed;
}

export function NewAccountSheet({
  kinds = accountKinds,
  detail,
  onClose,
}: {
  /** The first one is chosen. */
  kinds?: readonly [AccountKind, ...AccountKind[]];
  detail?: string;
  onClose: (added: boolean) => void;
}) {
  const { t } = useText();
  const { change, saving } = useBook();
  const [id] = useState(newId);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<AccountKind>(kinds[0]);
  const [balance, setBalance] = useState('');
  const debt = isDebt(kind);
  const cents = readBalance(balance || '0', debt);

  const save = async () => {
    if (cents === undefined || !name.trim()) return;
    const body = { id, name: name.trim(), kind, balance: String(cents) };
    const done = { message: t('accounts.added', body.name) };
    if (await change('POST', '/accounts', body, done)) onClose(true);
  };
  return (
    <Sheet title={t('accounts.new')} detail={detail} onClose={() => onClose(false)}>
      <Field label={t('accounts.name')} autoFocus value={name} onChangeText={setName} />
      <KindPicker kinds={kinds} value={kind} onPick={setKind} />
      <Field
        label={t(debt ? 'accounts.owed' : 'accounts.balance')}
        value={balance}
        onChangeText={setBalance}
        inputMode="decimal"
        placeholder="0.00"
        onSubmitEditing={() => void save()}
      />
      <Button onPress={() => void save()} disabled={saving || !name.trim() || cents === undefined}>
        {t('save')}
      </Button>
      <Button kind="second" onPress={() => onClose(false)}>
        {t('cancel')}
      </Button>
    </Sheet>
  );
}

/** The user types what the bank says, and never has to work out the difference. */
export function CorrectBalanceSheet({
  account,
  onClose,
}: {
  account: Account;
  onClose: () => void;
}) {
  const { t } = useText();
  const { change, saving } = useBook();
  const [id] = useState(newId);
  const [text, setText] = useState('');
  const [record, setRecord] = useState(true);
  const debt = isDebt(account.kind);
  const cents = readBalance(text, debt);
  const now = debt ? -BigInt(account.balance) : BigInt(account.balance);
  const same = cents === undefined || cents === now;

  const send = (body: BalanceChange, undo?: () => void) =>
    change('POST', `/accounts/${account.id}/balance`, body, {
      message: t('accounts.corrected'),
      undo,
    });
  const save = async () => {
    if (same || saving) return;
    const undo = () =>
      void (record
        ? change('POST', `/records/${id}/delete`)
        : send({ id: newId(), balance: String(now), record: false }));
    if (await send({ id, balance: String(cents), record }, undo)) onClose();
  };
  return (
    <Sheet title={t('accounts.correct')} detail={account.name} onClose={onClose}>
      <Field
        label={t(debt ? 'accounts.realOwed' : 'accounts.realBalance')}
        autoFocus
        value={text}
        onChangeText={setText}
        inputMode="decimal"
        placeholder={formatMinor(now)}
        onSubmitEditing={() => void save()}
      />
      {!same && (
        <Text look="quiet">
          {t(
            'accounts.difference',
            `${cents > now ? '+' : ''}${money(cents - now, account.currency)}`,
          )}
        </Text>
      )}
      <View style={{ gap: 6 }}>
        <Text look="small">{t('accounts.how')}</Text>
        <Wrap label={t('accounts.how')}>
          <Chip on={record} onPress={() => setRecord(true)}>
            {t('accounts.withRecord')}
          </Chip>
          <Chip on={!record} onPress={() => setRecord(false)}>
            {t('accounts.noRecord')}
          </Chip>
        </Wrap>
        <Text look="small">
          {t(
            !record
              ? 'accounts.noRecordHint'
              : account.kind === 'investment'
                ? 'accounts.gainHint'
                : 'accounts.withRecordHint',
          )}
        </Text>
      </View>
      <Button onPress={() => void save()} disabled={saving || same}>
        {t('save')}
      </Button>
      <Button kind="second" onPress={onClose}>
        {t('cancel')}
      </Button>
    </Sheet>
  );
}

function KindPicker({
  kinds,
  value,
  onPick,
}: {
  kinds: readonly AccountKind[];
  value: AccountKind;
  onPick: (kind: AccountKind) => void;
}) {
  const { t } = useText();
  return (
    <View style={{ gap: 6 }}>
      <Text look="small">{t('accounts.kind')}</Text>
      <Wrap label={t('accounts.kind')}>
        {kinds.map((k) => (
          <Chip key={k} on={k === value} onPress={() => onPick(k)}>
            {t(`kind.${k}`)}
          </Chip>
        ))}
      </Wrap>
    </View>
  );
}

/** Icons and colours, or the user's own picture, such as the logo of the bank. */
function LookPicker({ look, onChange }: { look: Look; onChange: (look: Look) => void }) {
  const { t } = useText();
  const c = useColors();
  const [unreadable, setUnreadable] = useState(false);
  const drawn = drawnLook(look);
  const choose = async () => {
    setUnreadable(false);
    try {
      const picture = await pickPicture();
      if (picture) onChange({ ...look, picture });
    } catch {
      setUnreadable(true);
    }
  };
  const option = (on: boolean, label: string, content: ReactNode, pick: () => void) => (
    <Pressable
      key={label}
      role="radio"
      aria-checked={on}
      aria-label={label}
      onPress={pick}
      style={{
        width: `${100 / 8}%`,
        height: 48,
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      <View
        style={{
          padding: 3,
          borderWidth: 2,
          borderRadius: 14,
          borderColor: on ? c.text : 'transparent',
        }}
      >
        {content}
      </View>
    </Pressable>
  );
  const grid = { flexDirection: 'row', flexWrap: 'wrap' } as const;
  return (
    <>
      {canPickPicture && (
        <View style={{ gap: 6 }}>
          <Button kind="second" onPress={() => void choose()}>
            {t('look.import')}
          </Button>
          <Text look="small" role={unreadable ? 'alert' : undefined}>
            {t(unreadable ? 'look.unreadable' : 'look.hint')}
          </Text>
        </View>
      )}
      <View role="radiogroup" aria-label={t('look.icon')} style={grid}>
        {accountIcons.map((icon) =>
          option(
            !look.picture && icon === drawn.icon,
            t(`icon.${icon}`),
            <Badge look={{ ...look, ...drawn, icon, picture: null }} size={30} />,
            () => onChange({ ...look, ...drawn, icon, picture: null }),
          ),
        )}
      </View>
      <View role="radiogroup" aria-label={t('look.color')} style={grid}>
        {accountColors.map((color) =>
          option(
            !look.picture && color === drawn.color,
            t(`color.${color}`),
            <View
              style={{
                width: 28,
                height: 28,
                borderRadius: 14,
                backgroundColor: badgeColors[color],
              }}
            />,
            () => onChange({ ...look, ...drawn, color, picture: null }),
          ),
        )}
      </View>
    </>
  );
}

export function EditAccountSheet({ account, onClose }: { account: Account; onClose: () => void }) {
  const { t } = useText();
  const { change, saving } = useBook();
  const [name, setName] = useState(account.name);
  const [kind, setKind] = useState(account.kind);
  const [isDefault, setDefault] = useState(account.isDefault);
  const [inTotal, setInTotal] = useState(account.inTotal);
  const before = lookOf(account);
  const [look, setLook] = useState(before);
  const [choosing, setChoosing] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const send = async (body: AccountChange) => {
    const done = { message: t('category.saved') };
    if (await change('PATCH', `/accounts/${account.id}`, body, done)) onClose();
  };
  const save = () =>
    send({
      name: name.trim(),
      kind,
      ...(isDefault === account.isDefault ? {} : { isDefault }),
      ...(inTotal === account.inTotal ? {} : { inTotal }),
      ...(look.icon ? { icon: look.icon } : {}),
      ...(look.color ? { color: look.color } : {}),
      ...(look.picture === before.picture
        ? {}
        : { image: look.picture ? look.picture.split(',')[1]! : null }),
    });
  const remove = () => {
    const path = `/accounts/${account.id}`;
    // The screen of the account closes by itself once it is gone.
    void change('PATCH', path, { deleted: true } satisfies AccountChange, {
      message: t('accounts.deleted', account.name),
      undo: () =>
        void change('PATCH', path, { deleted: false } satisfies AccountChange, {
          message: t('home.restored'),
        }),
    });
  };
  if (deleting)
    return (
      <Sheet title={t('accounts.deleteAsk', account.name)} onClose={() => setDeleting(false)}>
        <Text>
          {[
            BigInt(account.balance) !== 0n &&
              account.inTotal &&
              t('accounts.deleteTotal', money(account.balance, account.currency)),
            t('accounts.deleteHint'),
          ]
            .filter(Boolean)
            .join(' ')}
        </Text>
        <Button disabled={saving} onPress={remove}>
          {t('accounts.delete')}
        </Button>
        <Button kind="second" onPress={() => setDeleting(false)}>
          {t('cancel')}
        </Button>
      </Sheet>
    );
  return (
    <Sheet title={t('accounts.edit')} onClose={onClose}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 12 }}>
        <Badge look={{ ...look, kind }} size={48} />
        <Field
          label={t('accounts.name')}
          value={name}
          onChangeText={setName}
          containerStyle={{ flex: 1 }}
        />
      </View>
      {choosing ? (
        <LookPicker look={{ ...look, kind }} onChange={setLook} />
      ) : (
        <>
          <Button kind="second" onPress={() => setChoosing(true)}>
            {t('look.change')}
          </Button>
          <KindPicker
            kinds={accountKinds.filter((k) => isDebt(k) === isDebt(account.kind))}
            value={kind}
            onPick={(next) => {
              setKind(next);
              if (countsByKind(next) !== countsByKind(kind)) setInTotal(countsByKind(next));
            }}
          />
          <View style={{ gap: 6 }}>
            <Check on={isDefault} onPress={() => setDefault(!isDefault)}>
              {t('accounts.useFirst')}
            </Check>
            <Check on={inTotal} onPress={() => setInTotal(!inTotal)}>
              {t('accounts.inTotal')}
            </Check>
          </View>
        </>
      )}
      <Button onPress={() => void save()} disabled={saving || !name.trim()}>
        {t('save')}
      </Button>
      {choosing ? (
        <Button kind="second" onPress={() => setChoosing(false)}>
          {t('back')}
        </Button>
      ) : (
        <>
          <View style={{ gap: 6 }}>
            <View style={{ flexDirection: 'row', gap: 8 }}>
              <Button
                kind="second"
                style={{ flex: 1 }}
                onPress={() => void send({ hidden: !account.hidden })}
              >
                {t(account.hidden ? 'showAgain' : 'hide')}
              </Button>
              <Button kind="second" style={{ flex: 1 }} onPress={() => setDeleting(true)}>
                {t('delete')}
              </Button>
            </View>
            <Text look="small">{t('accounts.hideHint')}</Text>
          </View>
          <Button kind="second" onPress={onClose}>
            {t('cancel')}
          </Button>
        </>
      )}
    </Sheet>
  );
}
