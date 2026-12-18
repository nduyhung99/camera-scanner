import { createContext, useCallback, useContext, useRef, useState, type ComponentRef, type ReactNode } from 'react';
import type { LayoutChangeEvent, NativeScrollEvent, NativeSyntheticEvent, ScrollView } from 'react-native';

export type ScrollViewRef = ComponentRef<typeof ScrollView>;

type ScrollRequest = { x?: number; y?: number; animated: boolean };
type ScrollViewTarget = { scrollTo(request: ScrollRequest): void };
type ScrollTarget = ScrollViewTarget | { scrollToOffset(request: { offset: number; animated: boolean }): void }
  | { getScrollResponder(): ScrollViewTarget | null | undefined };

const ScrollMemory = createContext<Map<string, number> | undefined>(undefined);

export function ScrollMemoryProvider({ children }: { children: ReactNode }) {
  const [positions] = useState(() => new Map<string, number>());
  return <ScrollMemory.Provider value={positions}>{children}</ScrollMemory.Provider>;
}

export function useScrollMemory<T extends ScrollTarget>(key: string, horizontal = false) {
  const positions = useContext(ScrollMemory);
  const ref = useRef<T>(null);
  const metrics = useRef({ target: 0, viewport: 0, content: 0 });
  const frame = useRef<number | undefined>(undefined);
  const attach = useCallback((node: T | null) => {
    ref.current = node;
    if (frame.current !== undefined) {
      cancelAnimationFrame(frame.current);
      frame.current = undefined;
    }
    if (node) {
      metrics.current = { target: positions?.get(key) ?? 0, viewport: 0, content: 0 };
    }
  }, [key, positions]);

  function restore() {
    const current = metrics.current;
    if (!current.target || !current.viewport || !current.content || frame.current !== undefined) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = undefined;
      const node = ref.current;
      if (!node || !current.target) return;
      const offset = Math.min(current.target, Math.max(0, current.content - current.viewport));
      current.target = 0;
      positions?.set(key, offset);
      if (!offset) return;
      if ('scrollToOffset' in node) node.scrollToOffset({ offset, animated: false });
      else {
        const request = horizontal ? { x: offset, animated: false } : { y: offset, animated: false };
        if ('scrollTo' in node && typeof node.scrollTo === 'function') node.scrollTo(request);
        else if ('getScrollResponder' in node) node.getScrollResponder()?.scrollTo(request);
      }
    });
  }

  return {
    ref: attach,
    scrollEventThrottle: 16,
    onLayout({ nativeEvent }: LayoutChangeEvent) {
      metrics.current.viewport = horizontal ? nativeEvent.layout.width : nativeEvent.layout.height;
      restore();
    },
    onContentSizeChange(width: number, height: number) {
      metrics.current.content = horizontal ? width : height;
      restore();
    },
    onScroll({ nativeEvent }: NativeSyntheticEvent<NativeScrollEvent>) {
      if (!ref.current || metrics.current.target) return;
      positions?.set(key, Math.max(0, horizontal ? nativeEvent.contentOffset.x : nativeEvent.contentOffset.y));
    },
  };
}
