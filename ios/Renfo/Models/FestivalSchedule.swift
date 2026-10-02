import Foundation

// Calendar dates and local times deliberately remain strings: converting them
// through the device timezone would shift dates for visitors in another zone.
struct FestivalSeason: Decodable, Identifiable, Sendable {
    let id: UUID
    let label: String
    let startDate: String?
    let endDate: String?
    let dateStatus: String
    let eventStatus: String
    let scheduleCompleteness: String
    let timezone: String?
    let needsReview: Bool
    let origin: String?
    var year: Int? = nil
    var ticketURL: String? = nil

    enum CodingKeys: String, CodingKey {
        case id, label, timezone, origin, year
        case ticketURL = "ticket_url"
        case startDate = "start_date", endDate = "end_date"
        case dateStatus = "date_status", eventStatus = "event_status"
        case scheduleCompleteness = "schedule_completeness", needsReview = "needs_review"
    }
}

struct FestivalOpening: Decodable, Identifiable, Sendable {
    let id: Int64
    let startDate: String
    let endDate: String
    let openingTime: String?
    let closingTime: String?
    let lastEntryTime: String?
    let eventType: String
    let eventStatus: String
    let theme: String?
    let themeDescription: String?
    let admissionType: String
    let minimumAge: Int?
    let ticketURL: String?
    let icon: String?

    enum CodingKeys: String, CodingKey {
        case id, theme, icon
        case startDate = "start_date", endDate = "end_date"
        case openingTime = "opening_time", closingTime = "closing_time"
        case lastEntryTime = "last_entry_time", eventType = "event_type"
        case eventStatus = "event_status", themeDescription = "theme_description"
        case admissionType = "admission_type", minimumAge = "minimum_age"
        case ticketURL = "ticket_url"
    }
}

struct FestivalSchedulePage<Item: Decodable & Sendable>: Decodable, Sendable {
    let items: [Item]
    let nextOffset: Int?
}
