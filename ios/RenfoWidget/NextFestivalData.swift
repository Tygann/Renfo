import Foundation

// A display-only projection of the public festival feed. Schedule eligibility
// comes from the versioned seasons/openings API, never legacy season bounds.
struct WidgetFestival: Codable, Identifiable, Sendable {
    let id: Int
    let name: String
    let city: String?
    let state: String?
    let discontinued: Bool?
    var logoKey: String? = nil
    var abbreviation: String? = nil

    var logoURL: URL? { FestivalLogoSource.url(key: logoKey, state: state, abbreviation: abbreviation) }

    var location: String {
        [city, state].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: ", ")
    }
    var url: URL { URL(string: "renfo://f/\(id)")! }
}

struct WidgetSchedule {
    let festival: WidgetFestival
    let seasons: [FestivalSeason]
    let openings: [UUID: [FestivalOpening]]
    let isStale: Bool
}

actor NextFestivalRepository {
    static let shared = NextFestivalRepository()
    private struct CachedResponse: Codable {
        let data: Data
        let fetchedAt: Date
    }
    private let session: URLSession
    private let directory: URL

    init(session: URLSession = .shared, directory: URL = URL.cachesDirectory.appending(path: "NextFestival")) {
        self.session = session
        self.directory = directory
    }

    func festivals(preferCache: Bool = false) async throws -> [WidgetFestival] {
        let (items, _): ([WidgetFestival], Bool) = try await response(path: "api/festivals", maximumAge: 7 * 86400, preferCache: preferCache)
        return items
            .filter { $0.discontinued != true }
            .sorted { $0.name.localizedStandardCompare($1.name) == .orderedAscending }
    }

    func schedule(for festival: WidgetFestival) async throws -> WidgetSchedule {
        let (seasons, stale): ([FestivalSeason], Bool) = try await pages(path: "api/v1/festivals/\(festival.id)/seasons")
        var openings: [UUID: [FestivalOpening]] = [:]
        var isStale = stale
        for season in seasons where season.eventStatus == "scheduled" && season.dateStatus == "confirmed" &&
            (season.endDate ?? "9999") >= FestivalSchedulePresentation.today(in: season.timezone) {
            let (rows, cached): ([FestivalOpening], Bool) = try await pages(path: "api/v1/seasons/\(season.id.uuidString)/dates")
            openings[season.id] = rows
            isStale = isStale || cached
        }
        return WidgetSchedule(festival: festival, seasons: seasons, openings: openings, isStale: isStale)
    }

    private func pages<T: Decodable & Sendable>(path: String) async throws -> ([T], Bool) {
        var items: [T] = []
        var offset = 0
        var stale = false
        while true {
            let (page, cached): (FestivalSchedulePage<T>, Bool) = try await response(path: path, offset: offset)
            items.append(contentsOf: page.items)
            stale = stale || cached
            guard let next = page.nextOffset else { return (items, stale) }
            guard next > offset, next < 10000 else { throw URLError(.badServerResponse) }
            offset = next
        }
    }

    private func response<T: Decodable>(path: String, offset: Int? = nil, maximumAge: TimeInterval = 86400, preferCache: Bool = false) async throws -> (T, Bool) {
        var components = URLComponents(url: RenfoAPIConfig.apiBaseURL.appending(path: path), resolvingAgainstBaseURL: false)!
        if let offset { components.queryItems = [.init(name: "limit", value: "100"), .init(name: "offset", value: String(offset))] }
        let file = directory.appending(path: path.replacingOccurrences(of: "/", with: "_") + "_\(offset ?? 0).json")
        if preferCache,
           let data = try? Data(contentsOf: file),
           let cached = try? JSONDecoder().decode(CachedResponse.self, from: data),
           Date().timeIntervalSince(cached.fetchedAt) < maximumAge,
           let value = try? JSONDecoder().decode(T.self, from: cached.data) {
            return (value, true)
        }
        do {
            var request = URLRequest(url: components.url!, cachePolicy: .reloadIgnoringLocalCacheData, timeoutInterval: 5)
            request.setValue("application/json", forHTTPHeaderField: "Accept")
            let (data, response) = try await session.data(for: request)
            guard let http = response as? HTTPURLResponse, http.statusCode == 200 else { throw URLError(.badServerResponse) }
            // Validate the contract before replacing the last good response.
            let value = try JSONDecoder().decode(T.self, from: data)
            try? FileManager.default.createDirectory(at: directory, withIntermediateDirectories: true)
            if let encoded = try? JSONEncoder().encode(CachedResponse(data: data, fetchedAt: .now)) {
                try? encoded.write(to: file, options: .atomic)
            }
            return (value, false)
        } catch {
            if let data = try? Data(contentsOf: file), let cached = try? JSONDecoder().decode(CachedResponse.self, from: data),
               Date().timeIntervalSince(cached.fetchedAt) < maximumAge {
                return (try JSONDecoder().decode(T.self, from: cached.data), true)
            }
            throw error
        }
    }
}

struct NextFestivalDisplay {
    let headline: String
    let dateLabel: String?
    let detail: String
    let days: Int?
    var theme: String? = nil
    var hours: String? = nil

    static func make(schedule: WidgetSchedule, now: Date) -> Self {
        struct Candidate {
            let season: FestivalSeason
            let opening: FestivalOpening
            let start: Date
        }
        var candidates: [Candidate] = []
        for season in schedule.seasons where season.eventStatus == "scheduled" && season.dateStatus == "confirmed" {
            guard let zone = season.timezone.flatMap(TimeZone.init(identifier:)) else { continue }
            for row in schedule.openings[season.id] ?? [] where row.eventStatus == "scheduled" && row.eventType == "general_admission" {
                guard let start = instant(day: row.startDate, time: row.openingTime ?? "00:00:00", zone: zone),
                      let endDay = instant(day: row.endDate, time: row.closingTime ?? "00:00:00", zone: zone) else { continue }
                var calendar = Calendar(identifier: .gregorian); calendar.timeZone = zone
                let end = row.closingTime == nil ? calendar.date(byAdding: .day, value: 1, to: endDay)! : endDay
                if end > now { candidates.append(Candidate(season: season, opening: row, start: start)) }
            }
        }
        if let next = candidates.sorted(by: { $0.start < $1.start }).first {
            let zone = TimeZone(identifier: next.season.timezone!)!
            var calendar = Calendar(identifier: .gregorian); calendar.timeZone = zone
            let days = calendar.dateComponents([.day], from: calendar.startOfDay(for: now), to: calendar.startOfDay(for: next.start)).day ?? 0
            let hasHours = next.opening.startDate == next.opening.endDate && next.opening.openingTime != nil && next.opening.closingTime != nil
            let headline = next.start <= now ? (hasHours ? "Open now" : "Scheduled today") : (days == 0 ? "Opens today" : (next.season.scheduleCompleteness == "complete" ? "Next opening" : "Next published opening"))
            let hours = FestivalSchedulePresentation.hoursLabel(next.opening.openingTime, next.opening.closingTime)
            let zoneLabel = zone.abbreviation(for: next.start) ?? zone.identifier
            let detail = [next.opening.theme, hours + " (" + zoneLabel + ")"].compactMap { $0 }.filter { !$0.isEmpty }.joined(separator: " · ")
            return Self(headline: headline,
                        dateLabel: FestivalSchedulePresentation.rangeLabel(next.opening.startDate, next.opening.endDate, showYear: true),
                        detail: detail, days: max(0, days), theme: next.opening.theme, hours: hours + " (" + zoneLabel + ")")
        }
        let future = schedule.seasons.filter {
            $0.eventStatus == "scheduled" && ($0.endDate ?? "9999") >= FestivalSchedulePresentation.today(in: $0.timezone, now: now)
        }
        if let season = future.sorted(by: { ($0.startDate ?? "9999") < ($1.startDate ?? "9999") }).first {
            let hasPublishedDays = !(schedule.openings[season.id] ?? []).isEmpty
            return Self(headline: season.dateStatus == "confirmed" ? (hasPublishedDays ? "Check festival schedule" : "Opening days not announced") : "Dates to be confirmed",
                        dateLabel: season.startDate == nil ? nil : FestivalSchedulePresentation.rangeLabel(season.startDate, season.endDate),
                        detail: "Check the festival schedule in Renfo.", days: nil)
        }
        let past = schedule.seasons.contains { ($0.endDate ?? "9999") < FestivalSchedulePresentation.today(in: $0.timezone, now: now) }
        return Self(headline: past ? "Season has ended" : "No upcoming dates", dateLabel: nil,
                    detail: past ? "Next season’s dates haven’t been announced." : "Check Renfo for schedule updates.", days: nil)
    }

    static func instant(day: String, time: String, zone: TimeZone) -> Date? {
        let formatter = FestivalSchedulePresentation.dateFormatter("yyyy-MM-dd HH:mm:ss")
        formatter.timeZone = zone
        let value = day + " " + (time.count == 5 ? time + ":00" : time)
        guard let date = formatter.date(from: value), formatter.string(from: date) == value else { return nil }
        return date
    }
}
