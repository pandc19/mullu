import type { Language } from '@mullu/i18n';
import { languageNames } from '@mullu/i18n';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { Platform } from 'react-native';
import { signOut } from '../../lib/api';
import { useBook } from '../../lib/book';
import { keepBook } from '../../lib/offline';
import { useText } from '../../lib/text';
import { Button, Chip, Heading, Page, Row, Sheet, Text, Wrap } from '../../ui/kit';

/** A short menu. Each line opens one thing. */
export default function Settings() {
  const { t, language, choice, choose } = useText();
  const { book } = useBook();
  const router = useRouter();
  const client = useQueryClient();
  const [languages, setLanguages] = useState(false);
  const pick = (language: Language | null) => {
    choose(language);
    setLanguages(false);
  };
  const count = (type: 'expense' | 'income') =>
    book.categories.filter((c) => c.type === type && !c.parentId && !c.hidden).length;

  return (
    <Page>
      <Heading title={t('nav.settings')} />
      <Row
        title={t('rules.title')}
        end={<Text look="quiet">{book.rules.filter((r) => !r.stopped).length}</Text>}
        onPress={() => router.navigate('/recurring')}
      />
      <Row
        title={t('payers.title')}
        end={<Text look="quiet">{book.payers.length}</Text>}
        onPress={() => router.navigate('/payers')}
      />
      <Row title={t('guide.title')} onPress={() => router.navigate('/guide')} />
      <Row
        title={t('settings.language')}
        end={
          <Text look="quiet">{choice ? languageNames[choice] : t('settings.phoneLanguage')}</Text>
        }
        onPress={() => setLanguages(true)}
      />
      <Row
        title={t('settings.spending')}
        end={<Text look="quiet">{count('expense')}</Text>}
        onPress={() => router.navigate('/settings/expense')}
      />
      <Row
        title={t('settings.income')}
        end={<Text look="quiet">{count('income')}</Text>}
        onPress={() => router.navigate('/settings/income')}
      />
      {Platform.OS === 'web' && (
        <Row
          title={t('settings.export')}
          onPress={() => window.location.assign(`/api/export?language=${language}`)}
        />
      )}
      <Text look="small" style={{ marginTop: 32, marginBottom: 10 }}>
        {t('settings.signedInAs', book.user.email)}
      </Text>
      <Button
        kind="second"
        onPress={() => {
          void signOut()
            .then(() => {
              keepBook(null);
              return client.resetQueries();
            })
            .catch(() => client.invalidateQueries({ queryKey: ['book'] }));
        }}
      >
        {t('signOut')}
      </Button>

      {languages && (
        <Sheet title={t('settings.language')} onClose={() => setLanguages(false)}>
          <Wrap label={t('settings.language')}>
            <Chip on={choice === null} onPress={() => pick(null)}>
              {t('settings.phoneLanguage')}
            </Chip>
            {(Object.keys(languageNames) as Language[]).map((language) => (
              <Chip key={language} on={choice === language} onPress={() => pick(language)}>
                {languageNames[language]}
              </Chip>
            ))}
          </Wrap>
          <Button kind="second" onPress={() => setLanguages(false)}>
            {t('close')}
          </Button>
        </Sheet>
      )}
    </Page>
  );
}
