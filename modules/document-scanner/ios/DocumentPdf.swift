import CoreText
import Foundation
import ImageIO
import UIKit

private func pdfCache() throws -> URL {
  try FileManager.default.url(for: .cachesDirectory, in: .userDomainMask, appropriateFor: nil, create: true)
    .resolvingSymlinksInPath().standardizedFileURL
}

private func validPdfName(_ name: String) -> Bool {
  name.count <= 100 && name.count > 4 && name.lowercased().hasSuffix(".pdf") &&
    name.rangeOfCharacter(from: CharacterSet(charactersIn: "/\\").union(.controlCharacters)) == nil
}

func exportedPdfURL(_ uri: String, name: String) throws -> URL {
  guard validPdfName(name), let url = URL(string: uri), url.isFileURL else {
    throw CocoaError(.fileReadInvalidFileName)
  }
  let file = url.resolvingSymlinksInPath().standardizedFileURL
  let folder = file.deletingLastPathComponent()
  guard folder.deletingLastPathComponent().path == (try pdfCache()).path,
        folder.lastPathComponent.hasPrefix("scan-pdf-"),
        file.lastPathComponent == name, FileManager.default.isReadableFile(atPath: file.path) else {
    throw CocoaError(.fileReadInvalidFileName)
  }
  return file
}

func createScanPdf(_ images: [String], name: String, layouts: [String]? = nil) throws -> String {
  guard !images.isEmpty, validPdfName(name), layouts == nil || layouts?.count == images.count else {
    throw CocoaError(.fileWriteInvalidFileName)
  }
  let files = try images.map { try scanImageURL($0, allowDraft: true) }
  let folder = try pdfCache().appendingPathComponent("scan-pdf-\(UUID().uuidString)", isDirectory: true)
  try FileManager.default.createDirectory(at: folder, withIntermediateDirectories: false)
  let destination = folder.appendingPathComponent(name)
  do {
    let a4 = CGSize(width: 595.28, height: 841.89)
    let renderer = UIGraphicsPDFRenderer(bounds: CGRect(origin: .zero, size: a4))
    var failure: Error?
    try renderer.writePDF(to: destination) { output in
      for (index, file) in files.enumerated() {
        do {
          try autoreleasepool {
            let image = try uprightScanImage(file)
            let size = image.width > image.height ? CGSize(width: a4.height, height: a4.width) : a4
            output.beginPage(withBounds: CGRect(origin: .zero, size: size), pageInfo: [:])
            let width = CGFloat(image.width)
            let height = CGFloat(image.height)
            let scale = min((size.width - 36) / width, (size.height - 36) / height)
            let frame = CGRect(
              x: (size.width - width * scale) / 2, y: (size.height - height * scale) / 2,
              width: width * scale, height: height * scale
            )
            UIImage(cgImage: image).draw(in: frame)
            if let layout = layouts?[index], !layout.isEmpty {
              try drawPdfText(layout, in: frame, context: output.cgContext)
            }
          }
        } catch {
          failure = error
          return
        }
      }
    }
    if let failure { throw failure }
    return destination.absoluteString
  } catch {
    try? FileManager.default.removeItem(at: folder)
    throw error
  }
}

private func uprightScanImage(_ file: URL) throws -> CGImage {
  guard let source = CGImageSourceCreateWithURL(file as CFURL, nil),
        let image = CGImageSourceCreateThumbnailAtIndex(source, 0, [
          kCGImageSourceCreateThumbnailFromImageAlways as String: true,
          kCGImageSourceCreateThumbnailWithTransform as String: true,
          kCGImageSourceThumbnailMaxPixelSize as String: 3200
        ] as CFDictionary) else {
    throw CocoaError(.fileReadCorruptFile)
  }
  return image
}

private func drawPdfText(_ layout: String, in image: CGRect, context: CGContext) throws {
  let value = try JSONSerialization.jsonObject(with: Data(layout.utf8))
  guard let words = value as? [[Any]] else { throw CocoaError(.fileReadCorruptFile) }

  let font = CTFontCreateWithName("Helvetica" as CFString, 1, nil)
  let attributes: [NSAttributedString.Key: Any] = [
    NSAttributedString.Key(kCTFontAttributeName as String): font,
    NSAttributedString.Key(kCTForegroundColorFromContextAttributeName as String): true
  ]

  context.saveGState()
  defer { context.restoreGState() }
  context.scaleBy(x: 1, y: -1)
  context.setTextDrawingMode(.invisible)
  for word in words {
    guard word.count == 9, let raw = word.first as? String,
          let coords = Array(word.dropFirst()) as? [Double],
          coords.allSatisfy({ (0...1).contains($0) }) else { throw CocoaError(.fileReadCorruptFile) }
    let text = raw.precomposedStringWithCanonicalMapping.trimmingCharacters(in: .whitespacesAndNewlines)
    if text.isEmpty { continue }

    func point(_ index: Int) -> CGPoint {
      CGPoint(x: image.minX + CGFloat(coords[index]) * image.width,
              y: -(image.minY + CGFloat(coords[index + 1]) * image.height))
    }
    let topLeft = point(0)
    let bottomRight = point(4)
    let bottomLeft = point(6)
    let attributed = NSAttributedString(string: text, attributes: attributes)
    let line = CTLineCreateWithAttributedString(attributed as CFAttributedString)
    var ascent: CGFloat = 0
    var descent: CGFloat = 0
    let advance = CGFloat(CTLineGetTypographicBounds(line, &ascent, &descent, nil))
    if advance <= 0 || ascent + descent <= 0 { continue }

    let a = (bottomRight.x - bottomLeft.x) / advance
    let b = (bottomRight.y - bottomLeft.y) / advance
    let c = (topLeft.x - bottomLeft.x) / (ascent + descent)
    let d = (topLeft.y - bottomLeft.y) / (ascent + descent)
    if a * d - b * c <= 0 { continue }

    context.saveGState()
    context.translateBy(x: bottomLeft.x + c * descent, y: bottomLeft.y + d * descent)
    context.concatenate(CGAffineTransform(a: a, b: b, c: c, d: d, tx: 0, ty: 0))
    context.textMatrix = .identity
    context.textPosition = .zero
    CTLineDraw(line, context)
    context.restoreGState()
  }
}
