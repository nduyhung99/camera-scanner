import { requireNativeModule } from 'expo';
import * as ImagePicker from 'expo-image-picker';

import type { Language } from './locale';

export async function pickDocumentImages() {
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsMultipleSelection: true,
    quality: 1,
  });
  return result.canceled ? [] : result.assets.map(({ uri }) => uri);
}

type CaptureResult =
  | { status: 'permission-denied'; canAskAgain: boolean }
  | { status: 'cancel' }
  | { status: 'captured'; uri: string; manualCorners?: number[] };

type NativeLiveCamera = {
  captureLiveDocument(language: Language): Promise<Extract<CaptureResult, { status: 'cancel' | 'captured' }>>;
};

export async function captureDocument(language: Language): Promise<CaptureResult> {
  let permission = await ImagePicker.getCameraPermissionsAsync();
  if (!permission.granted && permission.canAskAgain) {
    permission = await ImagePicker.requestCameraPermissionsAsync();
  }
  if (!permission.granted) {
    return { status: 'permission-denied', canAskAgain: permission.canAskAgain };
  }

  try {
    return await requireNativeModule<NativeLiveCamera>('CameraDocumentScanner').captureLiveDocument(language);
  } catch (error) {
    if (!error || typeof error !== 'object' || !('code' in error) || error.code !== 'ERR_LIVE_CAMERA') {
      throw error;
    }
  }

  const capture = await ImagePicker.launchCameraAsync({
    mediaTypes: ['images'],
    quality: 0.9,
    cameraType: ImagePicker.CameraType.back,
  });

  if (capture.canceled) return { status: 'cancel' };
  const photo = capture.assets[0];
  if (!photo) throw new Error('Camera did not return a photo');
  return { status: 'captured', uri: photo.uri };
}
