import ExpoModulesCore
import Foundation
import ImageIO
import UIKit
import Vision

public final class DocumentTextModule: Module {
  @MainActor private var pdfPicker: PdfExportPicker?

  public func definition() -> ModuleDefinition {
    Name("CameraDocumentText")

    AsyncFunction("getLauncherIcon") { (promise: Promise) in
      Task { @MainActor in
        let app = UIApplication.shared
        guard app.supportsAlternateIcons else {
          promise.resolve(nil)
          return
        }
        promise.resolve(app.alternateIconName?.replacingOccurrences(of: "CameraScannerIcon", with: "") ?? "Blue")
      }
    }

    AsyncFunction("setLauncherIcon") { (id: String, promise: Promise) in
      Task { @MainActor in
        let app = UIApplication.shared
        guard app.supportsAlternateIcons,
          ["Blue", "Teal", "Violet", "Rose", "Sky", "Forest", "Coral", "Lime"].contains(id) else {
          promise.reject(CocoaError(.featureUnsupported))
          return
        }
        app.setAlternateIconName(id == "Blue" ? nil : "CameraScannerIcon" + id) { error in
          if let error {
            promise.reject(error)
          } else {
            promise.resolve(nil)
          }
        }
      }
    }

    AsyncFunction("recognizeDocumentText") { (uri: String) -> String in
      try recognizePage(uri, allowDraft: false).map(\.string).joined(separator: "\n")
    }

    AsyncFunction("recognizeDocumentLayout") { (uri: String) -> String in
      try recognizeLayout(uri)
    }

    AsyncFunction("createDocumentPdf") { (images: [String], name: String) -> String in
      try createScanPdf(images, name: name)
    }

    AsyncFunction("createSearchableDocumentPdf") { (images: [String], name: String, layouts: [String]) -> String in
      try createScanPdf(images, name: name, layouts: layouts)
    }

    AsyncFunction("saveDocumentPdf") { (uri: String, name: String, promise: Promise) in
      Task { @MainActor in
        do {
          try self.presentPdfPicker(uri, name: name, promise: promise)
        } catch {
          promise.reject(error)
        }
      }
    }
  }

  @MainActor private func presentPdfPicker(_ uri: String, name: String, promise: Promise) throws {
    guard pdfPicker == nil, let controller = appContext?.utilities?.currentViewController(),
          controller.viewIfLoaded?.window != nil, !controller.isBeingDismissed else {
      throw CocoaError(.fileWriteUnknown)
    }
    let file = try exportedPdfURL(uri, name: name)
    let delegate = PdfExportPicker { [weak self] saved in
      self?.pdfPicker = nil
      promise.resolve(saved)
    }
    let picker = UIDocumentPickerViewController(forExporting: [file], asCopy: true)
    picker.delegate = delegate
    picker.modalPresentationStyle = .fullScreen
    pdfPicker = delegate
    controller.present(picker, animated: true)
  }
}

@MainActor private final class PdfExportPicker: NSObject, UIDocumentPickerDelegate {
  private let finish: (Bool) -> Void

  init(finish: @escaping (Bool) -> Void) {
    self.finish = finish
  }

  func documentPicker(_ controller: UIDocumentPickerViewController, didPickDocumentsAt urls: [URL]) {
    finish(!urls.isEmpty)
  }

  func documentPickerWasCancelled(_ controller: UIDocumentPickerViewController) {
    finish(false)
  }
}

func scanImageURL(_ uri: String, allowDraft: Bool) throws -> URL {
  let documents = try FileManager.default.url(
    for: .documentDirectory, in: .userDomainMask, appropriateFor: nil, create: false
  ).resolvingSymlinksInPath().standardizedFileURL
  let root = documents.appendingPathComponent("scanned-documents")
  guard let url = URL(string: uri), url.isFileURL else { throw CocoaError(.fileReadInvalidFileName) }
  let file = url.resolvingSymlinksInPath().standardizedFileURL
  let fromLibrary = file.path.hasPrefix(root.path + "/")
  // VisionKit's React Native scanner writes its unsaved pages directly to Documents.
  let fromDraft = allowDraft && file.deletingLastPathComponent().path == documents.path &&
    file.lastPathComponent.hasPrefix("DOCUMENT_SCAN_") && file.pathExtension.lowercased() == "jpg"
  guard fromLibrary || fromDraft else { throw CocoaError(.fileReadInvalidFileName) }
  return file
}

private func recognizePage(_ uri: String, allowDraft: Bool) throws -> [VNRecognizedText] {
  let url = try scanImageURL(uri, allowDraft: allowDraft)
  guard let source = CGImageSourceCreateWithURL(url as CFURL, nil) else {
    throw CocoaError(.fileReadCorruptFile)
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
  return (request.results ?? []).compactMap { $0.topCandidates(1).first }
}

private func recognizeLayout(_ uri: String) throws -> String {
  var words: [[Any]] = []
  for line in try recognizePage(uri, allowDraft: true) {
    for word in line.string.split(whereSeparator: \.isWhitespace) {
      guard let box = try? line.boundingBox(for: word.startIndex..<word.endIndex) else { continue }
      var entry: [Any] = [String(word)]
      for point in [box.topLeft, box.topRight, box.bottomRight, box.bottomLeft] {
        entry.append(Double(min(max(point.x, 0), 1)))
        entry.append(Double(min(max(1 - point.y, 0), 1)))
      }
      words.append(entry)
    }
  }
  if words.isEmpty { return "" }
  return String(decoding: try JSONSerialization.data(withJSONObject: words), as: UTF8.self)
}
