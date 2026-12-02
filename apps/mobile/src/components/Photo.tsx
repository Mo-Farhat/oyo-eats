import { useState } from 'react';
import { Image, StyleSheet, View, type ViewStyle } from 'react-native';
import { colors } from '@/theme/tokens';
import { Icon } from './Icon';

/** Photo slot: the picture when there is one (RES-08), else the placeholder. */
export function Photo({
  size,
  style,
  uri,
}: {
  size?: number;
  style?: ViewStyle;
  uri?: string | null;
}) {
  const [failed, setFailed] = useState(false);
  const box = [styles.photo, size ? { width: size, height: size } : null, style];
  if (uri && !failed)
    return (
      <View style={box} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
        <Image
          source={{ uri }}
          style={StyleSheet.absoluteFill}
          resizeMode="cover"
          onError={() => setFailed(true)}
        />
      </View>
    );
  return (
    <View style={box} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      <Icon name="image" color="#6b7483" />
    </View>
  );
}

const styles = StyleSheet.create({
  photo: {
    backgroundColor: colors.photo,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
});
