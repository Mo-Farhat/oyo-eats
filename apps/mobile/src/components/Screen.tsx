import { useState } from 'react';
import { StyleSheet, View, type ViewProps } from 'react-native';
import { KeyboardAwareScrollView, KeyboardStickyView } from 'react-native-keyboard-controller';
import { SafeAreaView, useSafeAreaInsets, type Edge } from 'react-native-safe-area-context';
import { colors } from '@/theme/tokens';

/**
 * A full screen on the page surface. `top` is the header row (back button etc.), `footer` sits
 * under the scrolling body (e.g. the bottom nav). The body scrolls so large text never clips, and
 * scrolls the focused field above the keyboard (Android draws edge to edge, so the window no
 * longer resizes for it).
 */
export function Screen({
  top,
  footer,
  children,
  background = colors.page,
  bodyStyle,
  inTabs,
}: {
  top?: React.ReactNode;
  footer?: React.ReactNode;
  children: React.ReactNode;
  background?: string;
  bodyStyle?: ViewProps['style'];
  /** Inside a tab navigator: the tab bar handles the bottom inset. */
  inTabs?: boolean;
}) {
  const edges: Edge[] = footer || inTabs ? ['top'] : ['top', 'bottom'];
  const insets = useSafeAreaInsets();
  // The footer (Send, Save…) rides up with the keyboard, so the field scrolls clear of it too.
  const [footerHeight, setFooterHeight] = useState(0);
  return (
    <SafeAreaView edges={edges} style={[styles.root, { backgroundColor: background }]}>
      {top ? <View style={styles.top}>{top}</View> : null}
      <KeyboardAwareScrollView
        style={styles.root}
        contentContainerStyle={[styles.body, !top && styles.noTop, bodyStyle]}
        keyboardShouldPersistTaps="handled"
        bottomOffset={KEYBOARD_GAP + (footer ? footerHeight : 0)}
      >
        {children}
      </KeyboardAwareScrollView>
      {footer ? (
        <KeyboardStickyView offset={{ opened: insets.bottom }}>
          <View onLayout={(e) => setFooterHeight(e.nativeEvent.layout.height)}>{footer}</View>
        </KeyboardStickyView>
      ) : null}
    </SafeAreaView>
  );
}

/** Space kept between the focused field and the top of the keyboard. */
const KEYBOARD_GAP = 32;

/** Pushes what follows to the bottom of a Screen body. */
export function Spacer() {
  return <View style={{ flex: 1 }} />;
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  top: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 20,
    paddingTop: 20,
    paddingBottom: 12,
  },
  body: { flexGrow: 1, paddingHorizontal: 20, paddingTop: 4, paddingBottom: 20, gap: 16 },
  noTop: { paddingTop: 24 },
});
