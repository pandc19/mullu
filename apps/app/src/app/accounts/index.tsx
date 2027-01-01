import type { Account, AccountGroup } from '@mullu/schemas';
import { accountGroups, groupOf, isDebt } from '@mullu/schemas';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { useBook } from '../../lib/book';
import { money, useText } from '../../lib/text';
import { NewAccountSheet } from '../../ui/accounts';
import { Badge, lookOf } from '../../ui/badge';
import { Ask } from '../../ui/guide';
import { Button, Page, Row, Text, Tile, Tiles } from '../../ui/kit';

export default function Accounts() {
  const { t } = useText();
  const { book } = useBook();
  const router = useRouter();
  const params = useLocalSearchParams<{ new?: string }>();
  const creating = params.new === '1';
  const [showHidden, setShowHidden] = useState(false);
  const hidden = book.accounts.filter((a) => a.hidden && !a.deleted);
  const apart = book.accounts.filter((a) => !a.deleted && !a.inTotal && BigInt(a.balance) !== 0n);
  const apartIn = [...new Set(apart.map((a) => t(`group.${groupOf(a.kind)}`)))].join(', ');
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
        badge={<Badge look={lookOf(a)} size={30} />}
        onPress={() => router.navigate(`/accounts/${a.id}`)}
      />
    );
  };

  return (
    <Page>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 12, marginTop: 12 }}>
        <View style={{ flex: 1 }}>
          <Text look="quiet">{t('accounts.total')}</Text>
          <Text look="title" role="none" style={{ fontSize: 40 }}>
            {money(book.total, currency)}
          </Text>
          {book.notInTotal !== null && (
            <Text look="small">
              {t('accounts.notInTotal', apartIn, money(book.notInTotal, currency))}
            </Text>
          )}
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
      {book.accounts.length > 0 && (
        <View style={{ marginTop: 20 }}>
          <Row
            title={t('goals.title')}
            end={<Text look="quiet">{book.goals.length || t('add')}</Text>}
            onPress={() => router.navigate('/goals')}
          />
        </View>
      )}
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
      {book.accounts.length > 0 && <Ask topic="total" />}
      {creating && (
        <NewAccountSheet
          onClose={(added) => {
            router.setParams({ new: undefined });
            if (added && !book.accounts.length) router.navigate('/');
          }}
        />
      )}
    </Page>
  );
}
