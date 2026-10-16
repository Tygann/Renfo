import Foundation

struct FestivalScheduleProposal: Codable, Equatable {
    var festivalId: Int
    var seasonId: UUID?
    var expectedVersion: Int
    var season = ScheduleSeasonDraft()
    var dates: [ScheduleOpeningDraft] = []
    var evidence: [ScheduleEvidenceDraft] = []
    var submissionNotes: String?

    // Basic form completeness only; schedule business validation belongs to the API.
    var missingRequiredInput: String? {
        if season.label.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty { return "Enter a season name." }
        if season.timezone.isEmpty { return "Enter the festival's IANA timezone, such as America/Chicago." }
        if dates.contains(where: { $0.startDate == nil || $0.endDate == nil }) { return "Choose opening and closing dates for every opening." }
        if evidence.isEmpty || evidence.contains(where: { $0.url.isEmpty || $0.excerpt.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }) {
            return "Include a source URL and announcement excerpt for each source."
        }
        return nil
    }
}

struct ScheduleSeasonDraft: Codable, Equatable {
    var label = ""
    var year: Int?
    var startDate: String?
    var endDate: String?
    var dateStatus = "tbd"
    var eventStatus = "scheduled"
    var scheduleCompleteness = "unknown"
    var timezone = ""
    var ticketUrl: String?

    init() {}
    init(_ row: FestivalSeason) {
        label = row.label; year = row.year; startDate = row.startDate; endDate = row.endDate
        dateStatus = row.dateStatus; eventStatus = row.eventStatus
        scheduleCompleteness = row.scheduleCompleteness; timezone = row.timezone ?? ""; ticketUrl = row.ticketURL
    }
}

struct ScheduleOpeningDraft: Codable, Equatable, Identifiable {
    var localID = UUID()
    var id: UUID { localID }
    var recordID: Int64?
    var startDate: String?
    var endDate: String?
    var openingTime: String?
    var closingTime: String?
    var lastEntryTime: String?
    var eventType = "general_admission"
    var icon: String?
    var theme: String?
    var themeDescription: String?
    var status = "scheduled"
    var minimumAge: Int?
    var admissionType = "unknown"
    var ticketUrl: String?

    enum CodingKeys: String, CodingKey {
        case recordID = "id"
        case startDate, endDate, openingTime, closingTime, lastEntryTime, eventType, icon
        case theme, themeDescription, status, minimumAge, admissionType, ticketUrl
    }
    init() {}
    init(_ row: FestivalOpening) {
        recordID = row.id; startDate = row.startDate; endDate = row.endDate
        openingTime = row.openingTime; closingTime = row.closingTime; lastEntryTime = row.lastEntryTime
        eventType = row.eventType; icon = row.icon; theme = row.theme; themeDescription = row.themeDescription
        status = row.eventStatus; minimumAge = row.minimumAge; admissionType = row.admissionType; ticketUrl = row.ticketURL
    }
    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(recordID, forKey: .recordID)
        try c.encode(startDate, forKey: .startDate); try c.encode(endDate, forKey: .endDate)
        try c.encode(openingTime, forKey: .openingTime); try c.encode(closingTime, forKey: .closingTime)
        try c.encode(lastEntryTime, forKey: .lastEntryTime); try c.encode(eventType, forKey: .eventType)
        try c.encode(icon, forKey: .icon); try c.encode(theme, forKey: .theme)
        try c.encode(themeDescription, forKey: .themeDescription); try c.encode(status, forKey: .status)
        try c.encode(minimumAge, forKey: .minimumAge); try c.encode(admissionType, forKey: .admissionType)
        try c.encode(ticketUrl, forKey: .ticketUrl)
    }
}

struct ScheduleEvidenceDraft: Codable, Equatable, Identifiable {
    var localID = UUID()
    var id: UUID { localID }
    var url = ""
    var sourceType = "festival_website"
    var excerpt = ""
    var publishedAt: String?
    enum CodingKeys: String, CodingKey { case url, sourceType, excerpt, publishedAt }
}
