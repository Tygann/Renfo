import Foundation

struct SubmissionComparison: Sendable {
    var listing: [String: SubmissionValue] = [:]
    var schedule: [String: SubmissionValue] = [:]
    var seasons: [[String: SubmissionValue]] = []
    var warning: String?
    var approvalReady: Bool { warning == nil }

    static func camelCase(_ row: [String: SubmissionValue]) -> [String: SubmissionValue] {
        let mapping = ["start_date": "startDate", "end_date": "endDate", "date_status": "dateStatus",
            "event_status": "eventStatus", "schedule_completeness": "scheduleCompleteness", "ticket_url": "ticketUrl",
            "opening_time": "openingTime", "closing_time": "closingTime", "last_entry_time": "lastEntryTime",
            "event_type": "eventType", "theme_description": "themeDescription", "minimum_age": "minimumAge", "admission_type": "admissionType"]
        return Dictionary(uniqueKeysWithValues: row.map { (mapping[$0.key] ?? $0.key, $0.value) })
    }
}
