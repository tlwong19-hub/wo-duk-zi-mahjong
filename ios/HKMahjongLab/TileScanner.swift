import CoreML
import Foundation
import UIKit
import Vision

/// Offline on-device Apple Vision / CoreML Mahjong tile detector (uses `mahjong_tiles.mlmodelc`
/// if bundled; otherwise returns photo preview cleanly so user can tap tiles visually).
final class TileScanner {
    // Maps YOLO class index (0..36) to hk-mahjong-lab tile index (0..33)
    private static let classToHkTile: [Int] = [
        0,  9, 18, 27, // 1m, 1p, 1s, E
        1, 10, 19, 28, // 2m, 2p, 2s, S
        2, 11, 20, 29, // 3m, 3p, 3s, W
        3, 12, 21, 30, // 4m, 4p, 4s, N
        4, 13, 22, 31, // 5m, 5p, 5s, Wh
        5, 14, 23, 32, // 6m, 6p, 6s, G
        6, 15, 24, 33, // 7m, 7p, 7s, R
        7, 16, 25,     // 8m, 8p, 8s
        8, 17, 26,     // 9m, 9p, 9s
        4, 13, 22      // red 5m, 5p, 5s -> 5m, 5p, 5s
    ]

    private var vnModel: VNCoreMLModel?
    private var triedLoad = false

    private func loadIfAvailable() {
        if triedLoad { return }
        triedLoad = true
        guard let url = Bundle.main.url(forResource: "mahjong_tiles", withExtension: "mlmodelc"),
              let mlModel = try? MLModel(contentsOf: url),
              let visionModel = try? VNCoreMLModel(for: mlModel) else {
            return
        }
        self.vnModel = visionModel
    }

    func detectJson(image: UIImage) -> String {
        let t0 = CFAbsoluteTimeGetCurrent()
        loadIfAvailable()

        guard let model = vnModel, let cgImage = image.cgImage else {
            return "{\"ok\":true,\"elapsed_ms\":0,\"detections\":[]}"
        }

        var detections: [[String: Any]] = []
        let request = VNCoreMLRequest(model: model) { req, _ in
            guard let results = req.results as? [VNRecognizedObjectObservation] else { return }
            for obs in results where obs.confidence >= 0.35 {
                guard let top = obs.labels.first else { continue }
                let clsIdx = Int(top.identifier) ?? -1
                guard clsIdx >= 0 && clsIdx < Self.classToHkTile.count else { continue }
                let hkTile = Self.classToHkTile[clsIdx]
                // Vision boundingBox origin is bottom-left; convert to top-left center [0..1]
                let bb = obs.boundingBox
                let cx = bb.midX
                let cy = 1.0 - bb.midY
                detections.append([
                    "tile": hkTile,
                    "x": (cx * 10000).rounded() / 10000,
                    "y": (cy * 10000).rounded() / 10000,
                    "w": (bb.width * 10000).rounded() / 10000,
                    "h": (bb.height * 10000).rounded() / 10000,
                    "conf": (Double(obs.confidence) * 1000).rounded() / 1000
                ])
            }
        }
        request.imageCropAndScaleOption = .scaleFit

        let handler = VNImageRequestHandler(cgImage: cgImage, options: [:])
        try? handler.perform([request])

        let elapsedMs = Int((CFAbsoluteTimeGetCurrent() - t0) * 1000.0)
        let payload: [String: Any] = [
            "ok": true,
            "elapsed_ms": elapsedMs,
            "detections": detections
        ]
        if let data = try? JSONSerialization.data(withJSONObject: payload),
           let str = String(data: data, encoding: .utf8) {
            return str
        }
        return "{\"ok\":true,\"elapsed_ms\":\(elapsedMs),\"detections\":[]}"
    }
}
