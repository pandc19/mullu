import type { Charge } from '@mullu/core';
import { chargeOf, DIGITAL_TAX, formatMinor, parseMinor, withCharges } from '@mullu/core';
import { useState } from 'react';
import { View } from 'react-native';
import { useBook } from '../lib/book';
import { chargeCategories } from '../lib/entry';
import { money, useText } from '../lib/text';
import { Button, Check, Field, Row, Sheet, Text } from './kit';

/** What comes with an expense: the tax worked out by the app, and the cost the bank decides. */
export function ChargesSheet({
  amount,
  value,
  onDone,
  onClose,
}: {
  amount: bigint;
  value: Charge[];
  onDone: (charges: Charge[]) => void;
  onClose: () => void;
}) {
  const { t, category: nameOf } = useText();
  const { book } = useBook();
  const { currency } = book.workspace;
  const usual = chargeCategories(book.categories);
  const savedTax = value.find((c) => 'rate' in c);
  const savedCost = value.find((c) => 'cents' in c);
  const tax = savedTax ?? (usual.tax && { categoryId: usual.tax, rate: DIGITAL_TAX });
  const costCategory = savedCost?.categoryId ?? usual.cost;
  const [taxed, setTaxed] = useState(savedTax !== undefined);
  const [text, setText] = useState(
    savedCost ? formatMinor(BigInt(savedCost.cents)).replaceAll(',', '') : '',
  );
  const cost = text.trim() ? parseMinor(text) : 0n;
  const charges: Charge[] = [
    ...(taxed && tax ? [tax] : []),
    ...(cost && costCategory ? [{ categoryId: costCategory, cents: String(cost) }] : []),
  ];
  const into = (id: string | undefined) =>
    t('charge.into', nameOf(book.categories.find((c) => c.id === id)));
  return (
    <Sheet
      title={t('charge.title')}
      detail={t('charge.onTop', money(amount, currency))}
      onClose={onClose}
    >
      {tax && (
        <View>
          <Check on={taxed} onPress={() => setTaxed(!taxed)}>
            {t('charge.tax', String(tax.rate / 100), money(chargeOf(amount, tax), currency))}
          </Check>
          <Text look="small">{into(tax.categoryId)}</Text>
        </View>
      )}
      <View style={{ gap: 4 }}>
        <Field
          label={t('charge.cost')}
          value={text}
          onChangeText={setText}
          inputMode="decimal"
          placeholder="0.00"
          selectTextOnFocus
        />
        <Text look="small">{into(costCategory)}</Text>
      </View>
      <Text look="bold">{t('charge.total', money(withCharges(amount, charges), currency))}</Text>
      <Button disabled={cost === undefined} onPress={() => onDone(charges)}>
        {t('done')}
      </Button>
    </Sheet>
  );
}

/** The line that opens them in a sheet. */
export function ChargesRow({
  amount,
  charges,
  onPress,
}: {
  amount: bigint;
  charges: Charge[];
  onPress: () => void;
}) {
  const { t } = useText();
  const { book } = useBook();
  const extra = withCharges(amount, charges) - amount;
  return (
    <Row
      title={t('charge.title')}
      end={
        <Text look="quiet">
          {charges.length ? `+ ${money(extra, book.workspace.currency)}` : t('charge.none')}
        </Text>
      }
      onPress={onPress}
    />
  );
}
