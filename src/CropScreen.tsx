import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  BackHandler,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';

import { cropDocumentPhoto, detectedCorners, initialCorners, moveCorner, type DocumentPhoto, type Point } from './documentCrop';
import { colors } from './theme';

const handleRadius = 22;

const cornerLabels = ['Trên trái', 'Trên phải', 'Dưới phải', 'Dưới trái'];
const directions = {
  left: { x: -0.02, y: 0 },
  right: { x: 0.02, y: 0 },
  up: { x: 0, y: -0.02 },
  down: { x: 0, y: 0.02 },
};
const cornerActions = [
  { name: 'left', label: 'Dịch sang trái' },
  { name: 'right', label: 'Dịch sang phải' },
  { name: 'up', label: 'Dịch lên' },
  { name: 'down', label: 'Dịch xuống' },
];

export default function CropScreen({
  photo,
  onCancel,
  onConfirm,
}: {
  photo: DocumentPhoto;
  onCancel: () => void;
  onConfirm: (uri: string) => void;
}) {
  const [area, setArea] = useState({ width: 0, height: 0 });
  const [suggestion] = useState(() => detectedCorners(photo.suggestedCorners));
  const [inner] = useState(() => detectedCorners(photo.innerCorners));
  const [manualFrame] = useState(() => detectedCorners(photo.manualCorners));
  const [defaultCorners] = useState(() => manualFrame ?? inner ?? suggestion ?? initialCorners());
  const [corners, setCorners] = useState(defaultCorners);
  const [processing, setProcessing] = useState(false);
  const [imageReady, setImageReady] = useState(false);
  const [error, setError] = useState<string>();
  const processingRef = useRef(false);

  const scale = Math.max(0, Math.min(
    (area.width - handleRadius * 2) / photo.width,
    (area.height - handleRadius * 2) / photo.height,
  ));
  const width = photo.width * scale;
  const height = photo.height * scale;
  const left = (area.width - width) / 2;
  const top = (area.height - height) / 2;

  useEffect(() => {
    const back = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!processingRef.current) onCancel();
      return true;
    });
    return () => back.remove();
  }, [onCancel]);

  function layout(event: LayoutChangeEvent) {
    const { width, height } = event.nativeEvent.layout;
    setArea({ width, height });
  }

  async function confirm() {
    if (!imageReady || processingRef.current) return;
    processingRef.current = true;
    setProcessing(true);
    setError(undefined);
    try {
      onConfirm(await cropDocumentPhoto(photo, corners));
    } catch {
      setError('Không thể cắt ảnh. Hãy chỉnh lại bốn góc và thử lại.');
    } finally {
      processingRef.current = false;
      setProcessing(false);
    }
  }

  return (
    <View style={styles.screen}>
      <View style={styles.header}>
        <Text accessibilityRole="header" style={styles.title}>Cắt tài liệu</Text>
        <Text style={styles.instructions}>
          {manualFrame
            ? 'Đang dùng khung bạn chỉnh lúc chụp. Bạn có thể chỉnh lại trước khi lưu.'
            : inner
              ? 'Đã đề xuất mép thẻ bên trong. Bạn có thể chọn giữ cả khung ngoài.'
              : suggestion
                ? 'Đã đề xuất viền tài liệu. Kiểm tra và chỉnh bốn góc nếu cần.'
                : 'Kéo bốn góc sát vùng tài liệu bạn muốn giữ.'}
        </Text>
      </View>

      <View style={styles.preview}>
        <View style={styles.stage} onLayout={layout}>
          {width > 0 && height > 0 && (
            <View style={StyleSheet.absoluteFill}>
              <Image
                source={{ uri: photo.uri }}
                accessibilityLabel="Ảnh tài liệu đang chỉnh"
                resizeMode="stretch"
                onLoad={() => setImageReady(true)}
                onError={() => {
                  setImageReady(false);
                  setError('Không thể mở ảnh. Hãy hủy và chụp lại.');
                }}
                style={{ position: 'absolute', left, top, width, height }}
              />
              {imageReady && corners.map((point, index) => {
                const next = corners[(index + 1) % corners.length]!;
                const x = left + point.x * width;
                const y = top + point.y * height;
                const dx = (next.x - point.x) * width;
                const dy = (next.y - point.y) * height;
                const length = Math.hypot(dx, dy);
                return (
                  <View
                    key={index}
                    pointerEvents="none"
                    style={[
                      styles.edge,
                      {
                        width: length,
                        left: x + (dx - length) / 2,
                        top: y + dy / 2 - 2,
                        transform: [{ rotate: `${Math.atan2(dy, dx)}rad` }],
                      },
                    ]}
                  />
                );
              })}
              {imageReady && corners.map((point, index) => (
                <CornerHandle
                  key={index}
                  label={cornerLabels[index]!}
                  point={point}
                  width={width}
                  height={height}
                  left={left}
                  top={top}
                  disabled={processing}
                  onMove={(next) => setCorners((current) => moveCorner(current, index, next))}
                />
              ))}
            </View>
          )}
        </View>
      </View>

      <View style={styles.footer}>
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        {inner && suggestion ? (
          <View style={styles.secondaryActions}>
            {[{ label: 'Thẻ bên trong', frame: inner }, { label: 'Khung ngoài', frame: suggestion }].map(({ label, frame }) => (
              <Pressable
                key={label}
                accessibilityRole="button"
                accessibilityState={{ selected: corners === frame }}
                disabled={processing || !imageReady}
                onPress={() => setCorners(frame)}
                style={[styles.secondaryButton, corners === frame && styles.selectedFrame]}
              >
                <Text style={styles.secondaryLabel}>{label}</Text>
              </Pressable>
            ))}
          </View>
        ) : null}
        <View style={styles.secondaryActions}>
          <Pressable accessibilityRole="button" disabled={processing} onPress={onCancel} style={styles.secondaryButton}>
            <Text style={styles.secondaryLabel}>Hủy</Text>
          </Pressable>
          <Pressable
            accessibilityRole="button"
            disabled={processing || !imageReady}
            onPress={() => setCorners(defaultCorners)}
            style={styles.secondaryButton}
          >
            <Text style={styles.secondaryLabel}>Đặt lại góc</Text>
          </Pressable>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityState={{ disabled: processing || !imageReady, busy: processing }}
          disabled={processing || !imageReady}
          onPress={() => void confirm()}
          style={({ pressed }) => [styles.confirm, (pressed || processing || !imageReady) && styles.dimmed]}
        >
          {processing ? <ActivityIndicator color={colors.onAccent} /> : null}
          <Text style={styles.confirmLabel}>{processing ? 'Đang cắt ảnh…' : 'Dùng trang này'}</Text>
        </Pressable>
      </View>
    </View>
  );
}

function CornerHandle({
  label, point, width, height, left, top, disabled, onMove,
}: {
  label: string;
  point: Point;
  width: number;
  height: number;
  left: number;
  top: number;
  disabled: boolean;
  onMove: (point: Point) => void;
}) {
  const drag = useRef<{ point: Point; pageX: number; pageY: number } | null>(null);

  return (
    <View
      onStartShouldSetResponder={() => !disabled}
      onResponderGrant={({ nativeEvent: { pageX, pageY } }) => {
        drag.current = { point, pageX, pageY };
      }}
      onResponderMove={({ nativeEvent: { pageX, pageY } }) => {
        const start = drag.current;
        if (!disabled && start) {
          onMove({
            x: start.point.x + (pageX - start.pageX) / width,
            y: start.point.y + (pageY - start.pageY) / height,
          });
        }
      }}
      onResponderRelease={() => { drag.current = null; }}
      onResponderTerminate={() => { drag.current = null; }}
      accessible
      accessibilityLabel={`Góc ${label.toLowerCase()}`}
      accessibilityState={{ disabled }}
      accessibilityActions={cornerActions}
      onAccessibilityAction={(event) => {
        const direction = directions[event.nativeEvent.actionName as keyof typeof directions];
        if (!disabled && direction) onMove({ x: point.x + direction.x, y: point.y + direction.y });
      }}
      style={[styles.handle, { left: left + point.x * width - handleRadius, top: top + point.y * height - handleRadius }]}
    >
      <View style={styles.handleDot} />
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  header: { paddingHorizontal: 24, paddingVertical: 18, gap: 5 },
  title: { fontSize: 27, fontWeight: '800', color: colors.text },
  instructions: { fontSize: 15, lineHeight: 21, color: colors.muted },
  preview: { flex: 1, backgroundColor: colors.cameraBackground },
  stage: { flex: 1 },
  edge: { position: 'absolute', height: 4, backgroundColor: colors.cameraOutline, borderWidth: 1, borderColor: colors.cameraBackground },
  handle: { position: 'absolute', width: handleRadius * 2, height: handleRadius * 2, alignItems: 'center', justifyContent: 'center' },
  handleDot: { width: 18, height: 18, borderRadius: 9, borderColor: colors.onAccent, borderWidth: 2, backgroundColor: colors.accent },
  footer: { padding: 18, gap: 10 },
  secondaryActions: { flexDirection: 'row', gap: 8 },
  secondaryButton: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 44, borderRadius: 10, backgroundColor: colors.accentSoft },
  secondaryLabel: { color: colors.accent, fontSize: 15, fontWeight: '700', padding: 8 },
  selectedFrame: { borderWidth: 1, borderColor: colors.accent },
  confirm: { minHeight: 50, alignItems: 'center', justifyContent: 'center', flexDirection: 'row', gap: 8, borderRadius: 12, backgroundColor: colors.accent },
  confirmLabel: { color: colors.onAccent, fontSize: 16, fontWeight: '700', padding: 8 },
  dimmed: { opacity: 0.65 },
  error: { color: colors.error, fontSize: 14, lineHeight: 20 },
});
