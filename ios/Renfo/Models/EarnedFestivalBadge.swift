import Foundation

struct EarnedFestivalBadge: Decodable, Identifiable, Hashable, Sendable {
    var id: Int { festivalId }
    let festivalId: Int
    let festival: BadgeFestival
    var attendanceYears: [Int]
    var earnedCount: Int
    var firstEarnedAt: String
    var lastEarnedAt: String
    var checkIns: [BadgeCheckIn]

    var years: [Int] { Array(Set(attendanceYears)).sorted(by: >) }

    func merging(_ newer: EarnedFestivalBadge) -> EarnedFestivalBadge {
        var merged = newer
        merged.attendanceYears = Array(Set(attendanceYears + newer.attendanceYears)).sorted(by: >)
        merged.earnedCount = merged.attendanceYears.count
        merged.firstEarnedAt = min(firstEarnedAt, newer.firstEarnedAt)
        merged.lastEarnedAt = max(lastEarnedAt, newer.lastEarnedAt)
        merged.checkIns = checkIns.filter { old in !newer.checkIns.contains { $0.attendanceYear == old.attendanceYear } } + newer.checkIns
        return merged
    }
}

struct BadgeFestival: Decodable, Hashable, Sendable {
    let id: Int
    let slug: String?
    let name: String
    let city: String?
    let state: String
    let abbreviation: String
    let logoKey: String?
    let badgeKey: String?
}

struct BadgeCheckIn: Decodable, Hashable, Identifiable, Sendable {
    let id: String
    let attendanceYear: Int
    let checkedInAt: String
    let checkedInLocalDate: String?
    let distanceMiles: Double?
    let validationMethod: String
}

struct FestivalCheckInPayload: Encodable, Sendable {
    let festivalId: Int
    let latitude: Double
    let longitude: Double
    let accuracyMeters: Double
    let clientCheckedInAt: String
    let timezoneOffsetMinutes: Int

    init(festivalID: Int, latitude: Double, longitude: Double, accuracy: Double, now: Date = Date(), timezone: TimeZone = .current) {
        festivalId = festivalID; self.latitude = latitude; self.longitude = longitude
        accuracyMeters = accuracy
        clientCheckedInAt = ISO8601DateFormatter().string(from: now)
        // The API follows JavaScript getTimezoneOffset(): west of UTC is positive.
        timezoneOffsetMinutes = -timezone.secondsFromGMT(for: now) / 60
    }
}

struct FestivalCheckInResult: Decodable, Sendable {
    let created: Bool
    let checkIn: BadgeCheckIn
    let badge: EarnedFestivalBadge
}
