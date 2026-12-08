import * as ImagePicker from 'expo-image-picker';

type CaptureResult =
  | { status: 'permission-denied'; canAskAgain: boolean }
  | { status: 'cancel' }
  | { status: 'captured'; uri: string };

export async function captureDocument(): Promise<CaptureResult> {
  let permission = await ImagePicker.getCameraPermissionsAsync();
  if (!permission.granted && permission.canAskAgain) {
    permission = await ImagePicker.requestCameraPermissionsAsync();
  }
  if (!permission.granted) {
    return { status: 'permission-denied', canAskAgain: permission.canAskAgain };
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
