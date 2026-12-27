import Foundation

/// A local device compass reading, never derived from GPS course or transmitted.
struct MapHeadingReading: Equatable {
    let trueHeading: Double
    let accuracy: Double
    let timestamp: Date

    func relativeAngle(cameraHeading: Double, now: Date = Date()) -> Double? {
        let age = now.timeIntervalSince(timestamp)
        guard trueHeading.isFinite, (0..<360).contains(trueHeading),
              accuracy.isFinite, (0...35).contains(accuracy),
              cameraHeading.isFinite, (-1...10).contains(age) else { return nil }
        let wrapped = (trueHeading - cameraHeading).truncatingRemainder(dividingBy: 360)
        return wrapped < 0 ? wrapped + 360 : wrapped
    }
}
