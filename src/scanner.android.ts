import { requireNativeModule } from 'expo';

type ScanResult =
  | { status: 'cancel'; scannedImages?: never }
  | { status: 'success'; scannedImages: string[] };

const scanner = requireNativeModule<{ scanDocument(): Promise<ScanResult> }>(
  'CameraDocumentScanner',
);

export function scanDocument() {
  return scanner.scanDocument();
}
