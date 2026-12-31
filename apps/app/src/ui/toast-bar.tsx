import { Pressable, View } from 'react-native';
import { useBook } from '../lib/book';
import { useText } from '../lib/text';
import { Text } from './kit';
import { brand } from './theme';

export function ToastBar() {
  const { toast } = useBook();
  const { t } = useText();
  // The empty region stays on the page, so screen readers announce what appears in it.
  // Messages cover the bottom, where Save is only until an amount is typed. A failure goes to the
  // top instead, because Save is what the user needs next.
  return (
    <View
      role="status"
      aria-live="polite"
      pointerEvents="box-none"
      style={{
        position: 'absolute',
        left: 12,
        right: 12,
        ...(toast?.error ? { top: 10 } : { bottom: 10 }),
      }}
    >
      {toast && (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: 12,
            minHeight: 52,
            paddingLeft: 16,
            paddingRight: 8,
            borderRadius: 14,
            borderWidth: 1,
            borderColor: '#7A5578',
            backgroundColor: brand.plum,
          }}
        >
          <Text style={{ color: brand.white, flex: 1 }}>{toast.message}</Text>
          {toast.undo && (
            <Pressable
              role="button"
              onPress={toast.undo}
              style={{ minHeight: 44, paddingHorizontal: 12, justifyContent: 'center' }}
            >
              <Text look="bold" style={{ color: brand.rose }}>
                {t('undo')}
              </Text>
            </Pressable>
          )}
        </View>
      )}
    </View>
  );
}
