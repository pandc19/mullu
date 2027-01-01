import { useState } from 'react';
import { View } from 'react-native';
import type { Group, Topic } from '../lib/guide';
import { guide, topicsOf } from '../lib/guide';
import { useText } from '../lib/text';
import { AnswerSheet } from '../ui/guide';
import { Heading, Page, Row, Text } from '../ui/kit';

/** Questions people ask about the app. Each opens a short answer. */
export default function Guide() {
  const { t } = useText();
  const [open, setOpen] = useState<Topic | null>(null);
  return (
    <Page>
      <Heading title={t('guide.title')} back="/settings" />
      {(Object.keys(guide) as Group[]).map((group) => (
        <View key={group} style={{ marginBottom: 20 }}>
          <Text look="heading">{t(`guide.group.${group}`)}</Text>
          {topicsOf(group).map((topic) => (
            <Row key={topic} title={t(`guide.${topic}.q`)} wrap onPress={() => setOpen(topic)} />
          ))}
        </View>
      ))}
      {open && <AnswerSheet topic={open} link onClose={() => setOpen(null)} />}
    </Page>
  );
}
