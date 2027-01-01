import { Figtree_400Regular } from '@expo-google-fonts/figtree/400Regular';
import { Figtree_500Medium } from '@expo-google-fonts/figtree/500Medium';
import { Figtree_600SemiBold } from '@expo-google-fonts/figtree/600SemiBold';
import { Gabarito_600SemiBold } from '@expo-google-fonts/gabarito/600SemiBold';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { useFonts } from 'expo-font';
import { Slot } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useColorScheme, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { ApiError } from '../lib/api';
import { BookProvider, useBookQuery } from '../lib/book';
import { isOffline, keepApp, keptBook } from '../lib/offline';
import { TextProvider, useText } from '../lib/text';
import { Button, Text } from '../ui/kit';
import { Bead } from '../ui/marks';
import { NavBar } from '../ui/nav-bar';
import { SignIn } from '../ui/sign-in';
import { brand, useColors, WIDTH } from '../ui/theme';
import { ToastBar } from '../ui/toast-bar';

const client = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      // Without a connection it says so at once, instead of waiting for one.
      networkMode: 'always',
      refetchOnReconnect: true,
      retry: (count) => !isOffline() && count < 3,
    },
  },
});
// What was last seen appears at once. It counts as old, so the server is always asked too.
const kept = keptBook();
if (kept) client.setQueryData(['book'], kept, { updatedAt: 0 });
keepApp();

export default function Layout() {
  const [ready, failed] = useFonts({
    Figtree_400Regular,
    Figtree_500Medium,
    Figtree_600SemiBold,
    Gabarito_600SemiBold,
  });
  if (!ready && !failed) return null;
  return (
    <SafeAreaProvider>
      <QueryClientProvider client={client}>
        <TextProvider>
          <Frame />
        </TextProvider>
      </QueryClientProvider>
    </SafeAreaProvider>
  );
}

function Frame() {
  const c = useColors();
  return (
    <View style={{ flex: 1, backgroundColor: brand.plum, alignItems: 'center' }}>
      <StatusBar style="auto" />
      <SafeAreaView
        style={{ flex: 1, width: '100%', maxWidth: WIDTH, backgroundColor: c.background }}
      >
        <Content />
      </SafeAreaView>
    </View>
  );
}

function Content() {
  const { data, error, refetch } = useBookQuery();
  const { t } = useText();
  const dark = useColorScheme() === 'dark';
  const code = error instanceof ApiError ? error.code : error ? 'unexpected' : undefined;

  if (code === 'signed-out') return <SignIn />;
  if (!data) {
    return (
      <View
        aria-label={code ? undefined : t('loading')}
        style={{ flex: 1, alignItems: 'center', justifyContent: 'center', gap: 16, padding: 24 }}
      >
        <Bead size={88} top={brand.coral} bottom={dark ? brand.rose : brand.plum} />
        {code && (
          <>
            <Text role="alert" style={{ textAlign: 'center' }}>
              {t(code === 'offline' ? 'error.offlineRead' : `error.${code}`)}
            </Text>
            <Button onPress={() => void refetch()}>{t('retry')}</Button>
          </>
        )}
      </View>
    );
  }
  return (
    <BookProvider book={data}>
      <View style={{ flex: 1 }}>
        <Slot />
        <ToastBar />
      </View>
      <NavBar />
    </BookProvider>
  );
}
