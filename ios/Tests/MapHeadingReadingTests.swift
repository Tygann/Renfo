import Foundation

@main struct MapHeadingReadingTests {
    static func main() {
        let now = Date(timeIntervalSince1970: 1000)
        func reading(_ heading: Double, _ accuracy: Double = 8, _ age: Double = 0) -> MapHeadingReading {
            MapHeadingReading(trueHeading: heading, accuracy: accuracy, timestamp: now.addingTimeInterval(-age))
        }
        precondition(reading(90).relativeAngle(cameraHeading: 0, now: now) == 90)
        precondition(reading(90).relativeAngle(cameraHeading: 90, now: now) == 0)
        precondition(reading(5).relativeAngle(cameraHeading: 355, now: now) == 10)
        precondition(reading(355).relativeAngle(cameraHeading: 5, now: now) == 350)
        precondition(reading(-1).relativeAngle(cameraHeading: 0, now: now) == nil)
        precondition(reading(.nan).relativeAngle(cameraHeading: 0, now: now) == nil)
        precondition(reading(360).relativeAngle(cameraHeading: 0, now: now) == nil)
        precondition(reading(10, -1).relativeAngle(cameraHeading: 0, now: now) == nil)
        precondition(reading(10, 36).relativeAngle(cameraHeading: 0, now: now) == nil)
        precondition(reading(10, 8, 11).relativeAngle(cameraHeading: 0, now: now) == nil)
        precondition(reading(10, 8, -2).relativeAngle(cameraHeading: 0, now: now) == nil)
        precondition(reading(10).relativeAngle(cameraHeading: .infinity, now: now) == nil)
        print("PASS: camera compensation, true heading, wraparound, invalid accuracy and stale readings")
    }
}
