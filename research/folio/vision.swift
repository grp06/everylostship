// Read one upright page as PNG from stdin. Keep the scan off disk.
import Foundation
import ImageIO
import Vision

func recognize() throws -> Data {
    let input = FileHandle.standardInput.readDataToEndOfFile()
    guard let source = CGImageSourceCreateWithData(input as CFData, nil),
          let image = CGImageSourceCreateImageAtIndex(source, 0, nil) else {
        throw CocoaError(.fileReadCorruptFile)
    }
    let request = VNRecognizeTextRequest()
    request.recognitionLevel = .accurate
    request.usesLanguageCorrection = false
    request.recognitionLanguages = ["en-US"]
    request.minimumTextHeight = 0.003
    if ProcessInfo.processInfo.environment["ELS_OCR_REVISION"] == "2" {
        // Historical tables can use the older detector on a stalled request.
        request.revision = 2
    } else {
        request.preferBackgroundProcessing = true
    }
    try VNImageRequestHandler(cgImage: image, options: [:]).perform([request])

    var words = [[String: Any]]()
    for observation in request.results ?? [] {
        guard let best = observation.topCandidates(1).first else { continue }
        let text = best.string
        for range in text.ranges(of: /\S+/) {
            var item: [String: Any] = ["text": String(text[range]), "confidence": best.confidence]
            if let bounds = try? best.boundingBox(for: range) {
                let box = bounds.boundingBox
                // Vision uses a bottom-left origin. Python handles clipping and rounding.
                item["box"] = [box.minX, 1 - box.maxY, box.maxX, 1 - box.minY]
            }
            words.append(item)
        }
    }
    return try JSONSerialization.data(withJSONObject: words)
}

do {
    FileHandle.standardOutput.write(try recognize())
} catch {
    FileHandle.standardError.write(Data("\(error.localizedDescription)\n".utf8))
    exit(1)
}
