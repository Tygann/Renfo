import Foundation

// Display-only mirrors of web/src/features/schedule-display.js. The API remains
// authoritative for schedules, eligibility, validation and moderation.
enum FestivalSchedulePresentation {
    struct OpeningGroup: Identifiable {
        var id: Int64 { openings[0].id }
        var first: FestivalOpening { openings[0] }
        var last: FestivalOpening { openings[openings.count - 1] }
        let openings: [FestivalOpening]
    }

    static func visibleSeason(_ seasons: [FestivalSeason], now: Date = Date()) -> FestivalSeason? {
        let dated = seasons.filter { $0.eventStatus == "scheduled" && $0.startDate != nil && $0.endDate != nil }
        let eligible = dated.filter { $0.endDate! >= today(in: $0.timezone, now: now) }
        if let current = eligible.sorted(by: { $0.startDate! < $1.startDate! }).first { return current }
        return dated.filter { $0.origin == "reviewed" }.sorted { $0.endDate! > $1.endDate! }.first
    }

    static func today(in timezone: String?, now: Date = Date()) -> String {
        let formatter = dateFormatter("yyyy-MM-dd")
        formatter.timeZone = timezone.flatMap(TimeZone.init(identifier:)) ?? TimeZone(secondsFromGMT: 0)
        return formatter.string(from: now)
    }

    static func groups(_ openings: [FestivalOpening]) -> [OpeningGroup] {
        var groups: [[FestivalOpening]] = []
        for row in openings.sorted(by: {
            if $0.startDate != $1.startDate { return $0.startDate < $1.startDate }
            if $0.openingTime != $1.openingTime { return ($0.openingTime ?? "") < ($1.openingTime ?? "") }
            return $0.id < $1.id
        }) {
            if let previous = groups.last?.last,
               row.startDate == row.endDate, previous.startDate == previous.endDate,
               let start = calendarDate(row.startDate), let end = calendarDate(previous.endDate),
               start.timeIntervalSince(end) == 86400,
               row.eventStatus == "scheduled", sameDisplay(row, previous) {
                groups[groups.count - 1].append(row)
            } else { groups.append([row]) }
        }
        return groups.map { OpeningGroup(openings: $0) }
    }

    private static func sameDisplay(_ a: FestivalOpening, _ b: FestivalOpening) -> Bool {
        a.theme == b.theme && a.icon == b.icon && a.themeDescription == b.themeDescription &&
        a.openingTime == b.openingTime && a.closingTime == b.closingTime &&
        a.eventType == b.eventType && a.eventStatus == b.eventStatus &&
        a.minimumAge == b.minimumAge && a.admissionType == b.admissionType && a.ticketURL == b.ticketURL
    }

    static func hasUsefulSchedule(_ openings: [FestivalOpening]) -> Bool {
        guard !openings.isEmpty else { return false }
        if openings.contains(where: {
            !($0.theme ?? "").isEmpty || $0.eventType != "general_admission" || $0.eventStatus != "scheduled" ||
            $0.minimumAge != nil || $0.admissionType == "separate_ticket"
        }) { return true }
        let sorted = openings.sorted { $0.startDate < $1.startDate }
        return sorted.enumerated().contains { index, row in
            guard index > 0 else { return false }
            if row.openingTime != sorted[0].openingTime || row.closingTime != sorted[0].closingTime { return true }
            guard let start = calendarDate(row.startDate), let end = calendarDate(sorted[index - 1].endDate) else { return false }
            return start.timeIntervalSince(end) > 86400
        }
    }

    static func rangeLabel(_ start: String?, _ end: String?, showYear: Bool = true) -> String {
        func label(_ raw: String?) -> String {
            guard let raw, let date = calendarDate(raw) else { return "TBD" }
            let formatter = dateFormatter("yyyy-MM-dd")
            formatter.locale = .autoupdatingCurrent
            formatter.setLocalizedDateFormatFromTemplate(showYear ? "yMMMd" : "MMMd")
            return formatter.string(from: date)
        }
        return start != nil && start == end ? label(start) : "\(label(start)) – \(label(end))"
    }

    static func hoursLabel(_ open: String?, _ close: String?) -> String {
        func label(_ raw: String?) -> String? {
            guard let date = localTime(raw) else { return nil }
            let formatter = dateFormatter("HH:mm:ss")
            formatter.locale = .autoupdatingCurrent
            formatter.dateStyle = .none
            formatter.timeStyle = .short
            return formatter.string(from: date)
        }
        switch (label(open), label(close)) {
        case let (open?, close?): return "\(open) – \(close)"
        case let (open?, nil): return "Opens \(open) · Closing time not announced"
        case let (nil, close?): return "Opening time not announced · Closes \(close)"
        default: return "Hours not announced"
        }
    }

    static func title(_ group: OpeningGroup) -> String {
        let row = group.first
        if let theme = row.theme, !theme.isEmpty { return theme }
        if row.eventType != "general_admission" { return row.eventType.replacingOccurrences(of: "_", with: " ").capitalized }
        if group.openings.count > 1 || row.startDate != row.endDate { return "Opening days" }
        guard let date = calendarDate(row.startDate) else { return "Opening day" }
        let formatter = dateFormatter("EEEE")
        formatter.locale = .autoupdatingCurrent
        return formatter.string(from: date)
    }

    static func symbol(_ icon: String?) -> String {
        switch icon {
        case "beer": return "mug.fill"
        case "anchor": return "sailboat.fill"
        case "shield": return "shield"
        case "crown": return "crown"
        case "sparkles": return "sparkles"
        case "tree-pine": return "tree.fill"
        case "music": return "music.note"
        case "tent": return "tent"
        case "swords": return "figure.fencing"
        case "ghost": return "moon.stars"
        case "flag": return "flag"
        default: return "calendar"
        }
    }

    static func calendarDate(_ raw: String?) -> Date? {
        guard let raw, raw.count == 10 else { return nil }
        let formatter = dateFormatter("yyyy-MM-dd")
        guard let date = formatter.date(from: raw), formatter.string(from: date) == raw else { return nil }
        return date
    }

    static func localTime(_ raw: String?) -> Date? {
        guard let raw else { return nil }
        let formatter = dateFormatter(raw.count == 5 ? "HH:mm" : "HH:mm:ss")
        guard let date = formatter.date(from: raw), formatter.string(from: date) == raw else { return nil }
        return date
    }

    static func dateFormatter(_ format: String) -> DateFormatter {
        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = TimeZone(secondsFromGMT: 0)
        formatter.isLenient = false
        formatter.dateFormat = format
        return formatter
    }
}
