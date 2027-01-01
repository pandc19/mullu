import type { ReactNode } from 'react';
import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import type { StyleProp, TextInputProps, TextProps, TextStyle, ViewStyle } from 'react-native';
import {
  Modal,
  Pressable,
  Text as RNText,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import Svg, { Path } from 'react-native-svg';
import { useBook } from '../lib/book';
import { useText } from '../lib/text';
import { brand, fonts, useColors, WIDTH } from './theme';

type Look = 'body' | 'bold' | 'quiet' | 'small' | 'title' | 'heading' | 'number' | 'action';

export function Text({ look = 'body', style, ...rest }: TextProps & { look?: Look }) {
  const c = useColors();
  const looks: Record<Look, TextStyle> = {
    body: { fontFamily: fonts.regular, fontSize: 16, color: c.text },
    bold: { fontFamily: fonts.bold, fontSize: 16, color: c.text },
    quiet: { fontFamily: fonts.medium, fontSize: 14, color: c.quiet },
    small: { fontFamily: fonts.regular, fontSize: 14, color: c.quiet },
    title: { fontFamily: fonts.number, fontSize: 32, color: c.text },
    heading: { fontFamily: fonts.number, fontSize: 22, color: c.text },
    number: { fontFamily: fonts.number, fontSize: 19, color: c.text },
    action: { fontFamily: fonts.bold, fontSize: 16, color: c.action },
  };
  const heading = look === 'title' || look === 'heading' ? ({ role: 'heading' } as const) : {};
  return <RNText {...heading} {...rest} style={[looks[look], style]} />;
}

interface PressProps {
  label?: string | undefined;
  children: ReactNode;
  onPress: () => void;
  disabled?: boolean | undefined;
  style?: StyleProp<ViewStyle>;
}

export function Button({
  kind = 'main',
  label,
  children,
  onPress,
  disabled,
  style,
}: PressProps & { kind?: 'main' | 'second' | 'plain' }) {
  const c = useColors();
  const main = kind === 'main';
  const color = main ? (disabled ? c.quiet : c.onAction) : kind === 'plain' ? c.action : c.text;
  return (
    <Pressable
      role="button"
      aria-label={label}
      disabled={disabled}
      onPress={onPress}
      style={({ pressed }) => [
        kind === 'plain' ? s.plain : s.button,
        { backgroundColor: kind === 'plain' ? undefined : main && !disabled ? c.action : c.fill },
        pressed && s.pressed,
        kind === 'second' && disabled && { opacity: 0.4 },
        style,
      ]}
    >
      <Text look="bold" style={{ color, fontSize: main ? 17 : 16 }}>
        {children}
      </Text>
    </Pressable>
  );
}

/** One choice among several. */
export function Chip({
  on,
  many,
  label,
  start,
  children,
  onPress,
}: PressProps & {
  on: boolean;
  start?: ReactNode;
  /** Several can be chosen at once. */
  many?: boolean;
}) {
  const c = useColors();
  return (
    <Pressable
      role={many ? 'checkbox' : 'radio'}
      aria-checked={on}
      aria-label={label}
      onPress={onPress}
      style={({ pressed }) => [
        s.chip,
        { backgroundColor: on ? c.action : c.fill },
        start !== undefined && s.withStart,
        pressed && s.pressed,
      ]}
    >
      {start}
      <Text look="bold" style={{ color: on ? c.onAction : c.text }}>
        {children}
      </Text>
    </Pressable>
  );
}

/** A yes or no that is saved with the rest of the form. */
export function Check({ on, children, onPress }: PressProps & { on: boolean }) {
  const c = useColors();
  return (
    <Pressable
      role="checkbox"
      aria-checked={on}
      onPress={onPress}
      style={({ pressed }) => [
        { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 44 },
        pressed && s.pressed,
      ]}
    >
      <View
        style={{
          width: 24,
          height: 24,
          borderRadius: 7,
          borderWidth: 2,
          alignItems: 'center',
          justifyContent: 'center',
          borderColor: on ? c.action : c.quiet,
          backgroundColor: on ? c.action : 'transparent',
        }}
      >
        {on && <Text style={{ color: c.onAction, fontSize: 15, lineHeight: 18 }}>✓</Text>}
      </View>
      <Text style={{ flex: 1 }}>{children}</Text>
    </Pressable>
  );
}

/** Adds something to the list it closes. */
export function NewChip({ label, children, onPress }: PressProps) {
  const c = useColors();
  return (
    <Pressable
      role="button"
      aria-label={label}
      onPress={onPress}
      style={({ pressed }) => [
        s.chip,
        { borderWidth: 1.5, borderColor: c.line },
        pressed && s.pressed,
      ]}
    >
      <Text look="action">+ {children}</Text>
    </Pressable>
  );
}

export const Wrap = ({
  children,
  label,
  many,
}: {
  children: ReactNode;
  label?: string;
  /** Its chips are `many` too. */
  many?: boolean;
}) => (
  <View role={many ? 'group' : 'radiogroup'} aria-label={label} style={s.wrap}>
    {children}
  </View>
);

/** A row of choices that scrolls sideways, up to the edges of the screen. */
export const Scroller = ({ children, label }: { children: ReactNode; label?: string }) => (
  <ScrollView
    horizontal
    role="radiogroup"
    aria-label={label}
    keyboardShouldPersistTaps="handled"
    showsHorizontalScrollIndicator={false}
    style={s.scroller}
    contentContainerStyle={s.scrollerContent}
  >
    {children}
  </ScrollView>
);

export function Field({
  label,
  style,
  containerStyle,
  ...rest
}: TextInputProps & { label: string; containerStyle?: StyleProp<ViewStyle> }) {
  const c = useColors();
  return (
    <View style={[{ gap: 4 }, containerStyle]}>
      <Text look="small">{label}</Text>
      <TextInput
        aria-label={label}
        maxLength={80}
        placeholderTextColor={c.quiet}
        {...rest}
        style={[s.input, { backgroundColor: c.fill, color: c.text }, style]}
      />
    </View>
  );
}

/** A name and its amount on one line, for a list of them. */
export function AmountRow({
  label,
  wrong,
  hint,
  ...rest
}: TextInputProps & { label: string; wrong?: boolean; hint?: ReactNode }) {
  const c = useColors();
  const { book } = useBook();
  return (
    <View style={[s.inline, { paddingVertical: 3 }]}>
      <View style={{ flex: 1 }}>
        <Text look="bold">{label}</Text>
        {hint}
      </View>
      <Text look="quiet">{book.workspace.currency === 'USD' ? '$' : book.workspace.currency}</Text>
      <TextInput
        aria-label={label}
        aria-invalid={wrong ?? false}
        inputMode="decimal"
        selectTextOnFocus
        maxLength={12}
        {...rest}
        style={[
          s.input,
          { width: 110, minHeight: 44, textAlign: 'right' },
          { backgroundColor: c.fill, color: c.text },
          wrong && { borderWidth: 2, borderColor: c.action },
        ]}
      />
    </View>
  );
}

/** The one small form used wherever a name is added. */
export function AddName({
  label,
  value,
  onChange,
  onAdd,
  onCancel,
}: {
  label: string;
  value: string;
  onChange: (text: string) => void;
  onAdd: () => void;
  onCancel: () => void;
}) {
  const c = useColors();
  const { t } = useText();
  return (
    <View style={s.inline}>
      <TextInput
        autoFocus
        aria-label={label}
        placeholder={t('name')}
        placeholderTextColor={c.quiet}
        maxLength={80}
        value={value}
        onChangeText={onChange}
        onSubmitEditing={onAdd}
        style={[s.input, { flex: 1, minHeight: 44, backgroundColor: c.fill, color: c.text }]}
      />
      <Button
        onPress={onAdd}
        disabled={!value.trim()}
        style={{ minHeight: 44, paddingHorizontal: 14 }}
      >
        {t('add')}
      </Button>
      <Button kind="plain" onPress={onCancel}>
        {t('cancel')}
      </Button>
    </View>
  );
}

export function Row({
  start,
  title,
  detail,
  end,
  onPress,
  inset,
  recurring,
  wrap,
}: {
  title: string;
  /** A long title takes the lines it needs. */
  wrap?: boolean;
  detail?: string | undefined;
  end?: ReactNode;
  onPress?: (() => void) | undefined;
  inset?: boolean;
  start?: ReactNode;
  recurring?: boolean;
}) {
  const c = useColors();
  const content = (
    <>
      {start}
      <View style={{ flex: 1, minWidth: 0 }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 7 }}>
          <Text look="bold" numberOfLines={wrap ? undefined : 1} style={{ flexShrink: 1 }}>
            {title}
          </Text>
          {recurring && <RecurringIcon />}
        </View>
        {detail ? <Text look="small">{detail}</Text> : null}
      </View>
      {end}
    </>
  );
  const style = [
    s.row,
    { borderColor: c.line },
    inset && { paddingLeft: 20, minHeight: 48 },
  ] as const;
  if (!onPress) return <View style={style}>{content}</View>;
  return (
    <Pressable
      role="button"
      onPress={onPress}
      style={({ pressed }) => [style, pressed && s.pressed]}
    >
      {content}
    </Pressable>
  );
}

export function RecurringIcon() {
  const c = useColors();
  const { t } = useText();
  return (
    <View role="img" aria-label={t('recurring')}>
      <Svg width={15} height={15} viewBox="0 0 16 16" fill="none">
        <Path
          d="M2 7a4 4 0 0 1 4-4h7M10.5.8 13 3l-2.500 2.200M14 9a4 4 0 0 1-4 4H3M5.500 10.800 3 13l2.500 2.200"
          stroke={c.action}
          strokeWidth={2}
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </Svg>
    </View>
  );
}

/** Opens the search of every record. */
export function SearchButton({ onPress }: { onPress: () => void }) {
  const c = useColors();
  const { t } = useText();
  return (
    <Pressable
      role="button"
      aria-label={t('search.label')}
      onPress={onPress}
      style={{
        width: 44,
        height: 44,
        borderRadius: 12,
        alignItems: 'center',
        justifyContent: 'center',
        backgroundColor: c.fill,
      }}
    >
      <Svg width={20} height={20} viewBox="0 0 20 20" fill="none">
        <Path
          d="M14 8.500a5.500 5.500 0 1 1-11 0 5.500 5.500 0 0 1 11 0ZM12.700 12.700 17 17"
          stroke={c.action}
          strokeWidth={2.2}
          strokeLinecap="round"
        />
      </Svg>
    </Pressable>
  );
}

/** A panel from the bottom of the screen, for one decision. */
export function Sheet({
  title,
  detail,
  onClose,
  children,
}: {
  title: string;
  detail?: string | undefined;
  onClose: () => void;
  children: ReactNode;
}) {
  const c = useColors();
  const { toast, dismiss } = useBook();
  useEffect(dismiss, [dismiss]);
  return (
    <Modal transparent visible onRequestClose={onClose} animationType="none" aria-label={title}>
      <View style={s.veil}>
        <Pressable aria-hidden tabIndex={-1} style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={[s.sheet, { backgroundColor: c.background }]}>
          <ScrollView
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ padding: 20, gap: 12 }}
          >
            <View style={{ gap: 2 }}>
              <Text look="heading">{title}</Text>
              {detail ? <Text look="small">{detail}</Text> : null}
            </View>
            {toast?.error && <Text role="alert">{toast.message}</Text>}
            {children}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

/** Name, back button and one action, at the top of a screen. */
export function Heading({
  title,
  back,
  children,
}: {
  title: string;
  /** Where Back goes when the screen was opened directly. */
  back?: string;
  children?: ReactNode;
}) {
  const router = useRouter();
  const { t } = useText();
  return (
    <View style={[s.inline, { marginBottom: 16 }]}>
      {back && (
        <Button
          kind="second"
          label={t('back')}
          style={{ minHeight: 44, width: 44, paddingHorizontal: 0, borderRadius: 12 }}
          onPress={() => (router.canGoBack() ? router.back() : router.replace(back))}
        >
          ‹
        </Button>
      )}
      <Text look="title" style={{ flex: 1, fontSize: 28 }}>
        {title}
      </Text>
      {children}
    </View>
  );
}

export const Tiles = ({ children }: { children: ReactNode }) => (
  <View style={s.tiles}>{children}</View>
);

/** One of a few things side by side, so a long list fits on the screen. */
export function Tile({
  badge,
  title,
  detail,
  end,
  dark,
  income,
  children,
  onPress,
}: {
  badge?: ReactNode;
  title: string;
  detail?: string | undefined;
  end?: string;
  /** Credit cards look like one. */
  dark?: boolean;
  /** Money that came in. */
  income?: boolean;
  /** Below everything else. */
  children?: ReactNode;
  onPress: () => void;
}) {
  const c = useColors();
  const color = dark ? { color: brand.white } : undefined;
  return (
    <Pressable
      role="button"
      onPress={onPress}
      style={({ pressed }) => [
        s.tile,
        { backgroundColor: dark ? brand.plum : c.fill, borderColor: dark ? c.line : c.fill },
        pressed && s.pressed,
      ]}
    >
      <Text look="bold" numberOfLines={end === undefined ? 2 : 1} style={color}>
        {title}
      </Text>
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 'auto' }}>
        {badge}
        <View style={{ flex: 1, minWidth: 0 }}>
          {detail ? (
            <Text look="small" style={dark && { color: brand.rose }}>
              {detail}
            </Text>
          ) : null}
          {end !== undefined && (
            // Smaller when long: an amount must never be cut off.
            <Text
              look="number"
              style={[
                { fontSize: end.length > 11 ? 13 : end.length > 9 ? 15 : 19 },
                color,
                income && { color: c.income },
              ]}
            >
              {end}
            </Text>
          )}
        </View>
      </View>
      {children}
    </Pressable>
  );
}

/** The usual frame of a screen that scrolls. */
export const Page = ({ children }: { children: ReactNode }) => (
  <ScrollView
    keyboardShouldPersistTaps="handled"
    style={{ flex: 1 }}
    contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 20, paddingBottom: 96 }}
  >
    {children}
  </ScrollView>
);

const s = StyleSheet.create({
  button: {
    minHeight: 52,
    borderRadius: 16,
    paddingHorizontal: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  plain: { minHeight: 44, paddingHorizontal: 4, justifyContent: 'center', borderRadius: 8 },
  pressed: { opacity: 0.7 },
  withStart: { flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-start', gap: 10 },
  chip: { minHeight: 44, paddingHorizontal: 14, borderRadius: 12, justifyContent: 'center' },
  wrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  scroller: { marginHorizontal: -20, flexGrow: 0 },
  scrollerContent: { paddingHorizontal: 20, gap: 8 },
  input: {
    minHeight: 48,
    borderRadius: 12,
    paddingHorizontal: 14,
    fontFamily: fonts.bold,
    fontSize: 16,
    minWidth: 0,
  },
  inline: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    minHeight: 60,
    paddingVertical: 8,
    borderBottomWidth: 1,
  },
  tiles: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between', rowGap: 10 },
  tile: { width: '48.5%', minHeight: 64, borderRadius: 16, borderWidth: 1, padding: 12, gap: 2 },
  veil: { flex: 1, backgroundColor: '#220A23AA', justifyContent: 'flex-end', alignItems: 'center' },
  sheet: {
    width: '100%',
    maxWidth: WIDTH,
    maxHeight: '92%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    overflow: 'hidden',
  },
});
