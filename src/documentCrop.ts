import { requireNativeModule } from 'expo';

export type Point = { x: number; y: number };
export type Corners = [Point, Point, Point, Point];
export type DocumentPhoto = { uri: string; width: number; height: number };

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
  const [a, b, c, d] = next;
  if (cross(a, b, c) < minimumCrossProduct || cross(b, c, d) < minimumCrossProduct ||
    cross(c, d, a) < minimumCrossProduct || cross(d, a, b) < minimumCrossProduct) {
    return corners;
  }
  return next;
}

function cross(a: Point, b: Point, c: Point) {
  return (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
}

type NativeDocumentCrop = {
  prepareDocumentPhoto(uri: string): Promise<DocumentPhoto>;
  cropDocumentPhoto(uri: string, corners: number[]): Promise<string>;
};

export function prepareDocumentPhoto(uri: string) {
  return requireNativeModule<NativeDocumentCrop>('CameraDocumentScanner').prepareDocumentPhoto(uri);
}

export function cropDocumentPhoto(photo: DocumentPhoto, corners: Corners) {
  return requireNativeModule<NativeDocumentCrop>('CameraDocumentScanner').cropDocumentPhoto(
    photo.uri,
    corners.flatMap(({ x, y }) => [x, y]),
  );
}
