import { newId, parseMinor } from '@mullu/core';
import type { Account, AccountGroup, AccountKind } from '@mullu/schemas';
import { accountGroups, accountKinds, groupOf, isDebt } from '@mullu/schemas';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useBook } from '../lib/book';
import { money, useText } from '../lib/text';
import { Button, Chip, Field, Page, Sheet, Text, Tile, Tiles, Wrap } from '../ui/kit';

export default function Accounts() {
  const { t } = useText();
  const { book } = useBook();
  const router = useRouter();
  const params = useLocalSearchParams<{ new?: string }>();
  const [open, setOpen] = useState<Account | null>(null);
  const creating = params.new === '1';
  const [showHidden, setShowHidden] = useState(false);
  const hidden = book.accounts.filter((a) => a.hidden);
  const currency = book.workspace.currency;

  const tile = (a: Account) => {
    const owes = isDebt(a.kind) && BigInt(a.balance) < 0n;
    return (
      <Tile
        key={a.id}
        title={a.name}
        detail={
          isDebt(a.kind)
            ? owes
              ? t('accounts.oweLabel')
              : ' '
            : // Other sections already say what the account is.
              groupOf(a.kind) === 'everyday'
              ? t(`kind.${a.kind}`)
              : undefined
        }
        end={money(owes ? -BigInt(a.balance) : a.balance, a.currency)}
        dark={a.kind === 'card'}
        onPress={() => setOpen(a)}
      />
    );
  };

  return (
    <Page>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 12 }}>
        <View style={{ flex: 1 }}>
          <Text look="quiet">{t('accounts.total')}</Text>
          <Text look="title" role="none" style={{ fontSize: 40 }}>
            {money(book.total, currency)}
          </Text>
        </View>
        <Button
          kind="second"
          label={t('accounts.new')}
          style={{ minHeight: 44, borderRadius: 12 }}
          onPress={() => router.setParams({ new: '1' })}
        >
          {`+ ${t('new')}`}
        </Button>
      </View>
      {(Object.keys(accountGroups) as AccountGroup[]).map((group) => {
        const list = book.accounts.filter((a) => !a.hidden && groupOf(a.kind) === group);
        const total = BigInt(book.groups[group]);
        if (!list.length) return null;
        return (
          <View key={group} role="group" aria-label={t(`group.${group}`)} style={{ marginTop: 20 }}>
            <View
              style={{ flexDirection: 'row', alignItems: 'baseline', marginBottom: 8, gap: 12 }}
            >
              <Text look="heading" style={{ flex: 1, fontSize: 19 }}>
                {t(`group.${group}`)}
              </Text>
              {list.length > 1 && (
                <Text look="quiet">
                  {isDebt(list[0]!.kind) && total < 0n
                    ? t('accounts.owe', money(-total, currency))
                    : money(total, currency)}
                </Text>
              )}
            </View>
            <Tiles>{list.map(tile)}</Tiles>
          </View>
        );
      })}
      {hidden.length > 0 && (
        <View style={{ marginTop: 20, gap: 8, alignItems: 'flex-start' }}>
          <Button kind="plain" onPress={() => setShowHidden(!showHidden)}>
            {t('accounts.showHidden', hidden.length)}
          </Button>
          {showHidden && (
            <View style={{ width: '100%' }}>
              <Tiles>{hidden.map(tile)}</Tiles>
            </View>
          )}
        </View>
      )}
      {creating && (
        <NewAccountSheet
          onClose={(added) => {
            router.setParams({ new: undefined });
            if (added && !book.accounts.length) router.navigate('/');
          }}
        />
      )}
      {open && <EditAccountSheet account={open} onClose={() => setOpen(null)} />}
    </Page>
  );
}

function NewAccountSheet({ onClose }: { onClose: (added: boolean) => void }) {
  const { t } = useText();
  const { change, saving } = useBook();
  const [id] = useState(newId);
  const [name, setName] = useState('');
  const [kind, setKind] = useState<AccountKind>('bank');
  const [balance, setBalance] = useState('');
  const debt = isDebt(kind);
  // An overdrawn account can be negative. What is owed is always typed as a plain amount.
  const negative = !debt && balance.trim().startsWith('-');
  const typed = parseMinor(balance.trim().replace(/^-/, debt ? '-' : '') || '0');
  const cents = typed === undefined ? undefined : negative ? -typed : typed;

  const save = async () => {
    if (cents === undefined || !name.trim()) return;
    const body = { id, name: name.trim(), kind, balance: String(cents) };
    const done = { message: t('accounts.added', body.name) };
    if (await change('POST', '/accounts', body, done)) onClose(true);
  };
  return (
    <Sheet title={t('accounts.new')} onClose={() => onClose(false)}>
      <Field label={t('accounts.name')} autoFocus value={name} onChangeText={setName} />
      <KindPicker kinds={accountKinds} value={kind} onPick={setKind} />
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

function EditAccountSheet({ account, onClose }: { account: Account; onClose: () => void }) {
  const { t } = useText();
  const { change, saving } = useBook();
  const [name, setName] = useState(account.name);
  const [kind, setKind] = useState(account.kind);
  const send = async (body: object) => {
    const done = { message: t('category.saved') };
    if (await change('PATCH', `/accounts/${account.id}`, body, done)) onClose();
  };
  return (
    <Sheet title={t('accounts.edit')} detail={t('accounts.hideHint')} onClose={onClose}>
      <Field label={t('accounts.name')} value={name} onChangeText={setName} />
      <KindPicker
        kinds={accountKinds.filter((k) => isDebt(k) === isDebt(account.kind))}
        value={kind}
        onPick={setKind}
      />
      <Button
        onPress={() => void send({ name: name.trim(), kind })}
        disabled={saving || !name.trim()}
      >
        {t('save')}
      </Button>
      <Button kind="second" onPress={() => void send({ hidden: !account.hidden })}>
        {t(account.hidden ? 'showAgain' : 'hide')}
      </Button>
      <Button kind="second" onPress={onClose}>
        {t('cancel')}
      </Button>
    </Sheet>
  );
}
