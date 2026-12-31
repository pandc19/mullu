import { useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { useColorScheme, View } from 'react-native';
import { ApiError, signIn } from '../lib/api';
import { useText } from '../lib/text';
import { Button, Field, Page, Text } from './kit';
import { Mark } from './marks';
import { brand, useColors } from './theme';

export function SignIn() {
  const c = useColors();
  const dark = useColorScheme() === 'dark';
  const { t } = useText();
  const client = useQueryClient();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [problem, setProblem] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    if (busy) return;
    setBusy(true);
    setProblem('');
    try {
      const result = await signIn(email.trim(), password);
      if (result === 'ok') await client.resetQueries({ queryKey: ['book'] });
      else setProblem(t(`signIn.${result}`));
    } catch (error) {
      setProblem(t(error instanceof ApiError ? `error.${error.code}` : 'error.unexpected'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page>
      <View style={{ gap: 16, paddingTop: 40 }}>
        <Mark
          size={88}
          arch={dark ? brand.rose : brand.coral}
          ribs={dark ? brand.coral : brand.plum}
        />
        <Text look="title">{t('signIn.title')}</Text>
        <Field
          label={t('signIn.email')}
          value={email}
          onChangeText={setEmail}
          autoComplete="username"
          autoCapitalize="none"
          inputMode="email"
        />
        <Field
          label={t('signIn.password')}
          value={password}
          onChangeText={setPassword}
          onSubmitEditing={() => void submit()}
          autoComplete="current-password"
          secureTextEntry
          maxLength={128}
        />
        {problem ? (
          <Text role="alert" look="bold" style={{ color: c.action }}>
            {problem}
          </Text>
        ) : null}
        <Button onPress={() => void submit()} disabled={busy || !email.trim() || !password}>
          {t('signIn.submit')}
        </Button>
      </View>
    </Page>
  );
}
