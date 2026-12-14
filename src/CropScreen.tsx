import { useEffect, useRef, useState } from 'react';
import {
  BackHandler,
  Image,
  Pressable,
  StyleSheet,
  Text,
  View,
  type LayoutChangeEvent,
} from 'react-native';

import { cropDocumentPhoto, detectedCorners, initialCorners, moveCorner, type Corners, type DocumentPhoto, type Point } from './documentCrop';
import { useAppearance, useStyles } from './AppearanceProvider';
import { radius, space, type, type Colors } from './theme';
import { ActionButton, ScreenHeader, useUiStyles } from './ui';

const handleRadius = 22;
const fullFrame: Corners = [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 1 }, { x: 0, y: 1 }];

const cornerLabels = ['Trên trái', 'Trên phải', 'Dưới phải', 'Dưới trái'] as const;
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
] as const;

export default function CropScreen({
  photo,
  startAtEdges = false,
  onCancel,
  onConfirm,
}: {
  photo: DocumentPhoto;
  startAtEdges?: boolean;
  onCancel: () => void;
  onConfirm: (uri: string) => void;
}) {
  const { t } = useAppearance();
  const styles = useStyles(createStyles);
  const ui = useUiStyles();
  const [area, setArea] = useState({ width: 0, height: 0 });
  const [suggestion] = useState(() => detectedCorners(photo.suggestedCorners));
  const [inner] = useState(() => detectedCorners(photo.innerCorners));
  const [manualFrame] = useState(() => detectedCorners(photo.manualCorners));
  const [defaultCorners] = useState(() => startAtEdges ? fullFrame : manualFrame ?? inner ?? suggestion ?? initialCorners());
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
      setError(t('Không thể cắt ảnh. Hãy chỉnh lại bốn góc và thử lại.'));
    } finally {
      processingRef.current = false;
      setProcessing(false);
    }
  }

  return (
    <View style={styles.screen}>
      <ScreenHeader title={t('Cắt tài liệu')} icon="crop-outline" subtitle={
        !startAtEdges && manualFrame
          ? t('Đang dùng khung bạn chỉnh lúc chụp. Bạn có thể chỉnh lại trước khi lưu.')
          : !startAtEdges && inner
            ? t('Đã đề xuất mép thẻ bên trong. Bạn có thể chọn giữ cả khung ngoài.')
            : !startAtEdges && suggestion
              ? t('Đã đề xuất viền tài liệu. Kiểm tra và chỉnh bốn góc nếu cần.')
              : t('Kéo bốn góc sát vùng tài liệu bạn muốn giữ.')
      } />

      <View style={styles.preview}>
        <View style={styles.stage} onLayout={layout}>
          {width > 0 && height > 0 && (
            <View style={StyleSheet.absoluteFill}>
              <Image
                source={{ uri: photo.uri }}
                accessibilityLabel={t('Ảnh tài liệu đang chỉnh')}
                resizeMode="stretch"
                onLoad={() => setImageReady(true)}
                onError={() => {
                  setImageReady(false);
                  setError(t('Không thể mở ảnh. Hãy hủy và chụp lại.'));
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
                  label={t(cornerLabels[index]!)}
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

      <View style={ui.footer}>
        {error ? <Text accessibilityRole="alert" style={styles.error}>{error}</Text> : null}
        {inner && suggestion ? (
          <View style={styles.secondaryActions}>
            {[{ label: t('Thẻ bên trong'), frame: inner }, { label: t('Khung ngoài'), frame: suggestion }].map(({ label, frame }) => (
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
          <ActionButton label={t('Hủy')} disabled={processing} style={styles.actionCell} onPress={onCancel} />
          <ActionButton label={t('Đặt lại góc')} icon="refresh-outline" disabled={processing || !imageReady}
            style={styles.actionCell} onPress={() => setCorners(defaultCorners)} />
        </View>
        <ActionButton primary icon="checkmark" label={processing ? t('Đang cắt ảnh…') : t('Dùng trang này')}
          disabled={!imageReady} busy={processing} onPress={() => void confirm()} />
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
  const { t } = useAppearance();
  const styles = useStyles(createStyles);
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
      accessibilityLabel={t('Góc {0}', label.toLowerCase())}
      accessibilityState={{ disabled }}
      accessibilityActions={cornerActions.map(({ name, label }) => ({ name, label: t(label) }))}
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

const createStyles = (colors: Colors) => StyleSheet.create({
  screen: { flex: 1, backgroundColor: colors.background },
  preview: { flex: 1, backgroundColor: colors.cameraBackground },
  stage: { flex: 1 },
  edge: { position: 'absolute', height: 4, backgroundColor: colors.cameraOutline, borderWidth: 1, borderColor: colors.cameraBackground },
  handle: { position: 'absolute', width: handleRadius * 2, height: handleRadius * 2, alignItems: 'center', justifyContent: 'center' },
  handleDot: { width: 18, height: 18, borderRadius: 9, borderColor: colors.onAccent, borderWidth: 2, backgroundColor: colors.accent },
  secondaryActions: { flexDirection: 'row', gap: space.sm },
  actionCell: { flex: 1 },
  secondaryButton: { flex: 1, alignItems: 'center', justifyContent: 'center', minHeight: 44, borderRadius: radius.md, backgroundColor: colors.accentSoft },
  secondaryLabel: { color: colors.accent, fontSize: type.body, fontWeight: '700', padding: space.sm, textAlign: 'center' },
  selectedFrame: { borderWidth: 1, borderColor: colors.accent },
  error: { color: colors.error, fontSize: 14, lineHeight: 20 },
});
