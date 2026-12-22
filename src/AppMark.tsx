import { Image, StyleSheet, View } from 'react-native';

import { radius } from './theme';

const mark = require('../assets/launcher/scan-mark.png');

export default function AppMark({ color, ink, size }: { color: string; ink: string; size: number }) {
  return (
    <View accessible={false} style={[styles.frame, { width: size, height: size, backgroundColor: color }]}>
      <Image accessible={false} source={mark} style={[styles.image, { tintColor: ink }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  frame: { borderRadius: radius.xl, overflow: 'hidden' },
  image: { width: '100%', height: '100%' },
});
