import DocumentScanner, { ResponseType } from 'react-native-document-scanner-plugin';

export function scanDocument() {
  return DocumentScanner.scanDocument({
    responseType: ResponseType.ImageFilePath,
    croppedImageQuality: 90,
  });
}
