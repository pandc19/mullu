import { addDays, addMonths } from '@mullu/core';
import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { useText } from '../lib/text';
import { Button, Chip, Sheet, Text, Wrap } from './kit';
import { useColors } from './theme';

/** Today and yesterday are one tap away. Other days are in the calendar. */
export function DateSheet({
  value,
  today,
  anyDay,
  onPick,
  onClose,
}: {
  value: string;
  today: string;
  /** Payments to come can be on a later day. A record can't. */
  anyDay?: boolean;
  onPick: (date: string) => void;
  onClose: () => void;
}) {
  const c = useColors();
  const { t, language } = useText();
  const [first, setFirst] = useState(`${value.slice(0, 7)}-01`);
  const at = (date: string) => new Date(`${date}T12:00:00`);
  // Weeks start on Monday. 2024-01-01 was one.
  const blanks = (at(first).getDay() + 6) % 7;
  const next = addMonths(first, 1);
  const days: string[] = [];
  for (let day = first; day < next; day = addDays(day, 1)) days.push(day);
  const month = at(first).toLocaleDateString(language, { month: 'long', year: 'numeric' });
  const cell = {
    width: `${100 / 7}%`,
    minHeight: 44,
    alignItems: 'center',
    justifyContent: 'center',
  } as const;

  return (
    <Sheet title={t('add.date')} onClose={onClose}>
      <Wrap>
        <Chip on={value === today} onPress={() => onPick(today)}>
          {t('add.today')}
        </Chip>
        <Chip on={value === addDays(today, -1)} onPress={() => onPick(addDays(today, -1))}>
          {t('add.yesterday')}
        </Chip>
      </Wrap>
      <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' }}>
        <Button
          kind="second"
          label={t('add.previousMonth')}
          onPress={() => setFirst(addMonths(first, -1))}
        >
          ‹
        </Button>
        <Text look="bold">{month}</Text>
        <Button
          kind="second"
          label={t('add.nextMonth')}
          disabled={!anyDay && next > today}
          onPress={() => setFirst(next)}
        >
          ›
        </Button>
      </View>
      <View style={{ flexDirection: 'row', flexWrap: 'wrap' }}>
        {Array.from({ length: 7 }, (_, i) => (
          <View key={i} aria-hidden style={[cell, { minHeight: 28 }]}>
            <Text look="small">
              {at(addDays('2024-01-01', i)).toLocaleDateString(language, { weekday: 'narrow' })}
            </Text>
          </View>
        ))}
        {Array.from({ length: blanks }, (_, i) => (
          <View key={`blank${i}`} style={cell} />
        ))}
        {days.map((day) => (
          <Pressable
            key={day}
            role="button"
            aria-label={at(day).toLocaleDateString(language, { day: 'numeric', month: 'long' })}
            disabled={!anyDay && day > today}
            onPress={() => onPick(day)}
            style={[cell, { borderRadius: 12, opacity: !anyDay && day > today ? 0.35 : 1 }]}
          >
            <View
              style={{
                width: 40,
                height: 40,
                borderRadius: 12,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: day === value ? c.action : undefined,
              }}
            >
              <Text look="bold" style={{ color: day === value ? c.onAction : c.text }}>
                {Number(day.slice(8))}
              </Text>
            </View>
          </Pressable>
        ))}
      </View>
      <Button kind="second" onPress={onClose}>
        {t('cancel')}
      </Button>
    </Sheet>
  );
}
