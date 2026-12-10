import ExpoModulesCore
import Foundation
import ImageIO
import Vision

public final class DocumentTextModule: Module {
  public func definition() -> ModuleDefinition {
    Name("CameraDocumentText")

    AsyncFunction("recognizeDocumentText") { (uri: String) -> String in
      try recognizePage(uri)
    }
  }
}

private func recognizePage(_ uri: String) throws -> String {
  let files = FileManager.default
  let documents = try files.url(for: .documentDirectory, in: .userDomainMask, appropriateFor: nil, create: false)
  let root = documents.appendingPathComponent("scanned-documents").resolvingSymlinksInPath()
  guard let url = URL(string: uri), url.isFileURL,
        url.resolvingSymlinksInPath().path.hasPrefix(root.path + "/"),
        let source = CGImageSourceCreateWithURL(url as CFURL, nil) else {
    throw CocoaError(.fileReadInvalidFileName)
  }

  let properties = CGImageSourceCopyPropertiesAtIndex(source, 0, nil) as? [String: Any]
  let exif = (properties?[kCGImagePropertyOrientation as String] as? NSNumber)?.uint32Value ?? 1
  let orientation = CGImagePropertyOrientation(rawValue: exif) ?? .up
  let request = VNRecognizeTextRequest()
  request.recognitionLevel = .accurate
  request.usesLanguageCorrection = true
  let supported = try request.supportedRecognitionLanguages()
  if let vietnamese = supported.first(where: { $0 == "vi" || $0.hasPrefix("vi-") }) {
    request.recognitionLanguages = supported.contains("en-US") ? [vietnamese, "en-US"] : [vietnamese]
  } else {
    request.automaticallyDetectsLanguage = true
  }

  try VNImageRequestHandler(url: url, orientation: orientation, options: [:]).perform([request])
  return (request.results ?? []).compactMap { $0.topCandidates(1).first?.string }.joined(separator: "\n")
}
