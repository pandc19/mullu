import type { Repeat } from '@mullu/schemas';
import { repeats } from '@mullu/schemas';
import { View } from 'react-native';
import { useText } from '../lib/text';
import { Button, Chip, Sheet, Text, Wrap } from './kit';

/** How often. With `once`, it may also not repeat. */
export function RepeatChips({
  value,
  once,
  onPick,
}: {
  value: Repeat | null;
  once?: boolean;
  onPick: (repeat: Repeat | null) => void;
}) {
  const { t } = useText();
  return (
    <Wrap label={t('repeat.ask')}>
      {once && (
        <Chip on={value === null} onPress={() => onPick(null)}>
          {t('repeat.once')}
        </Chip>
      )}
      {repeats.map((repeat) => (
        <Chip key={repeat} on={value === repeat} onPress={() => onPick(repeat)}>
          {t(`repeat.${repeat}`)}
        </Chip>
      ))}
    </Wrap>
  );
}

export function AutoChips({ auto, onPick }: { auto: boolean; onPick: (auto: boolean) => void }) {
  const { t } = useText();
  return (
    <View style={{ gap: 6 }}>
      <Text look="small">{t('repeat.when')}</Text>
      <Wrap label={t('repeat.when')}>
        <Chip on={auto} onPress={() => onPick(true)}>
          {t('repeat.auto')}
        </Chip>
        <Chip on={!auto} onPress={() => onPick(false)}>
          {t('repeat.askMe')}
        </Chip>
      </Wrap>
      <Text look="small">{t(auto ? 'repeat.autoHint' : 'repeat.askHint')}</Text>
    </View>
  );
}

/** While adding a record: one tap makes it repeat. */
export function RepeatSheet({
  repeat,
  auto,
  onRepeat,
  onAuto,
  onClose,
}: {
  repeat: Repeat | null;
  auto: boolean;
  onRepeat: (repeat: Repeat | null) => void;
  onAuto: (auto: boolean) => void;
  onClose: () => void;
}) {
  const { t } = useText();
  return (
    <Sheet title={t('repeat.ask')} onClose={onClose}>
      <RepeatChips once value={repeat} onPick={onRepeat} />
      {repeat && <AutoChips auto={auto} onPick={onAuto} />}
      <Button onPress={onClose}>{t('done')}</Button>
    </Sheet>
  );
}
