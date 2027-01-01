import { usePathname, useRouter } from 'expo-router';
import { Pressable, View } from 'react-native';
import { useText } from '../lib/text';
import { Text } from './kit';
import { useColors } from './theme';

const tabs = [
  ['/home', 'nav.home'],
  ['/', 'nav.add'],
  ['/accounts', 'nav.accounts'],
  ['/settings', 'nav.settings'],
] as const;

export function NavBar() {
  const c = useColors();
  const { t } = useText();
  const at = usePathname();
  // Screens opened from a tab keep it marked.
  const path =
    (['/settings', '/accounts'] as const).find((tab) => at.startsWith(tab)) ??
    (at.startsWith('/recurring') || at.startsWith('/payers') || at === '/guide'
      ? '/settings'
      : null) ??
    (at === '/goals' ? '/accounts' : null) ??
    (at === '/' ? '/' : '/home');
  const router = useRouter();
  return (
    <View
      role="navigation"
      style={{ flexDirection: 'row', borderTopWidth: 1, borderColor: c.line, paddingVertical: 2 }}
    >
      {tabs.map(([href, key]) => (
        <Pressable
          key={href}
          role="link"
          aria-current={path === href ? 'page' : undefined}
          onPress={() => router.navigate(href)}
          style={{
            // Wider for a longer word, so they fit on a small phone in any language.
            flexGrow: 1,
            paddingHorizontal: 4,
            minHeight: 48,
            alignItems: 'center',
            justifyContent: 'center',
          }}
        >
          <Text look="bold" style={{ fontSize: 14, color: path === href ? c.action : c.quiet }}>
            {t(key)}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
