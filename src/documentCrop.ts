import { requireNativeModule } from 'expo';

export type Point = { x: number; y: number };
export type Corners = [Point, Point, Point, Point];
export type DocumentPhoto = {
  uri: string;
  width: number;
  height: number;
  suggestedCorners?: number[];
  innerCorners?: number[];
  manualCorners?: number[];
};

const minimumCrossProduct = 0.002;

export function initialCorners(): Corners {
  return [
    { x: 0.06, y: 0.06 },
    { x: 0.94, y: 0.06 },
    { x: 0.94, y: 0.94 },
    { x: 0.06, y: 0.94 },
  ];
}

export function moveCorner(corners: Corners, index: number, point: Point): Corners {
  if (!Number.isFinite(point.x) || !Number.isFinite(point.y)) return corners;
  const next: Corners = [...corners];
  next[index] = {
    x: Math.max(0, Math.min(1, point.x)),
    y: Math.max(0, Math.min(1, point.y)),
  };
  return isConvex(next) ? next : corners;
}

export function detectedCorners(values: number[] | undefined): Corners | undefined {
  if (values?.length !== 8 || !values.every((value) => Number.isFinite(value) && value >= 0 && value <= 1)) {
    return undefined;
  }
  const [ax, ay, bx, by, cx, cy, dx, dy] = values as [number, number, number, number, number, number, number, number];
  const corners: Corners = [{ x: ax, y: ay }, { x: bx, y: by }, { x: cx, y: cy }, { x: dx, y: dy }];
  return isConvex(corners) ? corners : undefined;
}

function isConvex([a, b, c, d]: Corners) {
  return cross(a, b, c) >= minimumCrossProduct && cross(b, c, d) >= minimumCrossProduct &&
    cross(c, d, a) >= minimumCrossProduct && cross(d, a, b) >= minimumCrossProduct;
}

function cross(a: Point, b: Point, c: Point) {
  return (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
}

type NativeDocumentCrop = {
  prepareDocumentPhoto(uri: string): Promise<DocumentPhoto>;
  normalizeDocumentPhoto(uri: string, degrees: number): Promise<string>;
  cropDocumentPhoto(uri: string, corners: number[]): Promise<string>;
};

export function normalizeDocumentPhoto(uri: string, degrees: -90 | 0 | 90 = 0) {
  return requireNativeModule<NativeDocumentCrop>('CameraDocumentScanner').normalizeDocumentPhoto(uri, degrees);
}

export function prepareDocumentPhoto(uri: string) {
  return requireNativeModule<NativeDocumentCrop>('CameraDocumentScanner').prepareDocumentPhoto(uri);
}

export function cropDocumentPhoto(photo: DocumentPhoto, corners: Corners) {
  return requireNativeModule<NativeDocumentCrop>('CameraDocumentScanner').cropDocumentPhoto(
    photo.uri,
    corners.flatMap(({ x, y }) => [x, y]),
  );
}
