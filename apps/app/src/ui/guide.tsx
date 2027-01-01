import { isTextKey } from '@mullu/i18n';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import type { Topic } from '../lib/guide';
import { placeOf } from '../lib/guide';
import { useText } from '../lib/text';
import { Button, Sheet, Text } from './kit';

/** One answer of the guide. It opens over the screen, so nothing typed there is lost. */
export function AnswerSheet({
  topic,
  link,
  onClose,
}: {
  topic: Topic;
  /** Offers to go to the screen it is about. */
  link?: boolean;
  onClose: () => void;
}) {
  const { t } = useText();
  const router = useRouter();
  const place = link ? placeOf(topic) : null;
  // The words of the app, as they are on screen now.
  const lines = t(`guide.${topic}.a`)
    .replace(/<([^<>]+)>/g, (_, key: string) => `“${isTextKey(key) ? t(key) : key}”`)
    .split('\n');
  return (
    <Sheet title={t(`guide.${topic}.q`)} onClose={onClose}>
      <View style={{ gap: 10 }}>
        {lines.map((line) => {
          const [, step, rest] = /^(\d\.) (.*)$/.exec(line) ?? [];
          return step ? (
            <View key={line} style={{ flexDirection: 'row', gap: 8 }}>
              <Text look="bold">{step}</Text>
              <Text style={{ flex: 1 }}>{rest}</Text>
            </View>
          ) : (
            <Text key={line}>{line}</Text>
          );
        })}
      </View>
      {place && (
        <Button
          onPress={() => {
            onClose();
            router.navigate(place[0]);
          }}
        >
          {t('guide.goTo', t(place[1]))}
        </Button>
      )}
      <Button kind="second" onPress={onClose}>
        {t('close')}
      </Button>
    </Sheet>
  );
}

/** A question of the guide, on the screen where a person would ask it. */
export function Ask({ topic }: { topic: Topic }) {
  const { t } = useText();
  const [open, setOpen] = useState(false);
  return (
    <View style={{ alignItems: 'flex-start', marginTop: 16 }}>
      <Button kind="plain" onPress={() => setOpen(true)}>
        {t(`guide.${topic}.q`)}
      </Button>
      {open && <AnswerSheet topic={topic} onClose={() => setOpen(false)} />}
    </View>
  );
}
