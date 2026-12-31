import { newId, parseMinor } from '@mullu/core';
import type { Account, AccountKind } from '@mullu/schemas';
import { accountKinds, isDebt } from '@mullu/schemas';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useBook } from '../lib/book';
import { money, useText } from '../lib/text';
import { Button, Chip, Field, Page, Row, Sheet, Text, Wrap } from '../ui/kit';

export default function Accounts() {
  const { t } = useText();
  const { book } = useBook();
  const router = useRouter();
  const params = useLocalSearchParams<{ new?: string }>();
  const [open, setOpen] = useState<Account | null>(null);
  const creating = params.new === '1';
  const shown = [...book.accounts].sort((a, b) => Number(a.hidden) - Number(b.hidden));

  return (
    <Page>
      <Text look="quiet">{t('accounts.total')}</Text>
      <Text look="title" role="none" style={{ fontSize: 44, marginBottom: 12 }}>
        {money(book.total, book.workspace.currency)}
      </Text>
      {shown.map((a) => {
        const owes = isDebt(a.kind) && BigInt(a.balance) < 0n;
        return (
          <Row
            key={a.id}
            title={a.name}
            detail={a.hidden ? `${t(`kind.${a.kind}`)}, ${t('hidden')}` : t(`kind.${a.kind}`)}
            end={
              <Text look="number">
                {owes
                  ? t('accounts.owe', money(-BigInt(a.balance), a.currency))
                  : money(a.balance, a.currency)}
              </Text>
            }
            onPress={() => setOpen(a)}
          />
        );
      })}
      <Button style={{ marginTop: 20 }} onPress={() => router.setParams({ new: '1' })}>
        {t('accounts.new')}
      </Button>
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
      <View style={{ gap: 6 }}>
        <Text look="small">{t('accounts.kind')}</Text>
        <Wrap label={t('accounts.kind')}>
          {accountKinds.map((k) => (
            <Chip key={k} on={k === kind} onPress={() => setKind(k)}>
              {t(`kind.${k}`)}
            </Chip>
          ))}
        </Wrap>
      </View>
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

function EditAccountSheet({ account, onClose }: { account: Account; onClose: () => void }) {
  const { t } = useText();
  const { change, saving } = useBook();
  const [name, setName] = useState(account.name);
  const send = async (body: object) => {
    const done = { message: t('category.saved') };
    if (await change('PATCH', `/accounts/${account.id}`, body, done)) onClose();
  };
  return (
    <Sheet title={t('accounts.edit')} detail={t('accounts.hideHint')} onClose={onClose}>
      <Field label={t('accounts.name')} value={name} onChangeText={setName} />
      <Button onPress={() => void send({ name: name.trim() })} disabled={saving || !name.trim()}>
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
