import Foundation

final class WidgetStubProtocol: URLProtocol {
    static var handler: (URLRequest) throws -> (Int, Data) = { _ in throw URLError(.notConnectedToInternet) }
    override class func canInit(with request: URLRequest) -> Bool { true }
    override class func canonicalRequest(for request: URLRequest) -> URLRequest { request }
    override func startLoading() {
        do {
            let (code, data) = try Self.handler(request)
            client?.urlProtocol(self, didReceive: HTTPURLResponse(url: request.url!, statusCode: code, httpVersion: nil, headerFields: nil)!, cacheStoragePolicy: .notAllowed)
            client?.urlProtocol(self, didLoad: data)
            client?.urlProtocolDidFinishLoading(self)
        } catch { client?.urlProtocol(self, didFailWithError: error) }
    }
    override func stopLoading() {}
}

@main
struct NextFestivalWidgetTests {
    static func main() async throws {
        var checks = 0
        func check(_ value: @autoclosure () -> Bool, _ message: String) {
            precondition(value(), message); checks += 1; print("PASS: \(message)")
        }
        func date(_ raw: String) -> Date { ISO8601DateFormatter().date(from: raw)! }
        let festival = WidgetFestival(id: 1, name: "Texas Renaissance Festival", city: "Todd Mission", state: "TX", discontinued: false)
        let seasonID = UUID()
        func season(status: String = "scheduled", dates: String = "confirmed", timezone: String? = "America/Chicago", complete: String = "complete") -> FestivalSeason {
            FestivalSeason(id: seasonID, label: "2026", startDate: "2026-10-10", endDate: "2026-11-29", dateStatus: dates, eventStatus: status, scheduleCompleteness: complete, timezone: timezone, needsReview: false, origin: "reviewed")
        }
        func row(_ id: Int64, _ day: String, status: String = "scheduled", open: String? = "09:00:00", close: String? = "20:00:00") -> FestivalOpening {
            FestivalOpening(id: id, startDate: day, endDate: day, openingTime: open, closingTime: close, lastEntryTime: nil, eventType: "general_admission", eventStatus: status, theme: "1001 Dreams", themeDescription: nil, admissionType: "included", minimumAge: nil, ticketURL: nil, icon: nil)
        }
        func display(_ now: String, rows: [FestivalOpening], season value: FestivalSeason? = nil) -> NextFestivalDisplay {
            .make(schedule: WidgetSchedule(festival: festival, seasons: [value ?? season()], openings: [seasonID: rows], isStale: false), now: date(now))
        }
        let saturday = row(1, "2026-10-17")
        let sunday = row(2, "2026-10-18")
        let next = display("2026-10-16T18:00:00Z", rows: [sunday, saturday])
        check(next.days == 1 && next.headline == "Next opening", "Sort published opening days and count down in festival timezone")
        check(display("2026-10-17T02:00:00Z", rows: [saturday]).days == 1, "UTC midnight does not advance Chicago's calendar day")
        check(display("2026-10-17T12:00:00Z", rows: [saturday]).headline == "Opens today", "Before opening is not shown as open")
        check(display("2026-10-17T14:00:00Z", rows: [saturday]).headline == "Open now", "Opening boundary updates immediately")
        check(display("2026-10-18T01:00:00Z", rows: [saturday, sunday]).headline == "Next opening", "Closing boundary advances to the next opening")
        check(display("2026-10-16T18:00:00Z", rows: [row(1, "2026-10-17", status: "cancelled"), sunday]).days == 2, "Cancelled openings are excluded")
        check(display("2026-10-16T18:00:00Z", rows: [row(1, "2026-10-17", status: "postponed"), sunday]).days == 2, "Postponed openings are excluded")
        check(display("2026-10-17T18:00:00Z", rows: [saturday], season: season(status: "cancelled")).days == nil, "Cancelled seasons cannot produce a countdown")
        check(display("2026-10-17T18:00:00Z", rows: [row(1, "2026-10-17", open: nil, close: nil)]).headline == "Scheduled today", "Unknown hours never claim the festival is open now")
        check(display("2026-10-16T18:00:00Z", rows: [], season: season(dates: "partial")).headline == "Dates to be confirmed", "Tentative bounds are labeled without inventing opening days")
        check(display("2026-10-16T18:00:00Z", rows: []).headline == "Opening days not announced", "Season bounds alone never imply daily opening")
        check(display("2026-10-16T18:00:00Z", rows: [saturday], season: season(complete: "partial")).headline == "Next published opening", "Partial schedules are labeled honestly")
        check(display("2027-01-01T18:00:00Z", rows: [saturday]).headline == "Season has ended", "Past seasons do not roll forward to fabricated annual dates")
        check(display("2026-10-16T18:00:00Z", rows: [saturday], season: season(timezone: nil)).days == nil, "Missing timezone does not invent a countdown")
        check(festival.url.absoluteString == "renfo://f/1" && FestivalLink(url: festival.url)?.value == "1", "Widget links use the existing festival deep-link route")
        let multiDay = FestivalOpening(id: 8, startDate: "2026-10-17", endDate: "2026-10-18", openingTime: "09:00:00", closingTime: "20:00:00", lastEntryTime: nil, eventType: "general_admission", eventStatus: "scheduled", theme: nil, themeDescription: nil, admissionType: "included", minimumAge: nil, ticketURL: nil, icon: nil)
        check(display("2026-10-18T08:00:00Z", rows: [multiDay]).headline == "Scheduled today", "Multi-day ranges never claim uninterrupted overnight opening")
        let schoolDay = FestivalOpening(id: 9, startDate: "2026-10-16", endDate: "2026-10-16", openingTime: "09:00:00", closingTime: "20:00:00", lastEntryTime: nil, eventType: "school_day", eventStatus: "scheduled", theme: nil, themeDescription: nil, admissionType: "separate_ticket", minimumAge: nil, ticketURL: nil, icon: nil)
        check(display("2026-10-16T18:00:00Z", rows: [schoolDay, saturday]).days == 1, "Restricted school days do not replace the next general-admission opening")
        let fixture = try Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1]))
        struct Fixture: Decodable { let openings: [FestivalOpening] }
        let rows = try JSONDecoder().decode(Fixture.self, from: fixture).openings
        check(display("2026-10-19T18:00:00Z", rows: rows).days == 5, "Real schedule fixture skips the closed weekday gap")
        check(NextFestivalDisplay.instant(day: "2026-02-30", time: "09:00", zone: TimeZone(identifier: "America/Chicago")!) == nil, "Invalid calendar dates are rejected")
        let config = URLSessionConfiguration.ephemeral; config.protocolClasses = [WidgetStubProtocol.self]
        let directory = FileManager.default.temporaryDirectory.appending(path: "renfo-widget-tests-\(UUID())")
        defer { try? FileManager.default.removeItem(at: directory) }
        let repository = NextFestivalRepository(session: URLSession(configuration: config), directory: directory)
        let fixtureObject = try JSONSerialization.jsonObject(with: fixture) as! [String: Any]
        let openingsData = try JSONSerialization.data(withJSONObject: ["items": fixtureObject["openings"]!, "nextOffset": NSNull()])
        let seasonData = Data("""
        {"items":[{"id":"\(seasonID)","label":"2026","start_date":"2026-10-10","end_date":"2026-11-29","date_status":"confirmed","event_status":"scheduled","schedule_completeness":"complete","timezone":"America/Chicago","needs_review":false}],"nextOffset":null}
        """.utf8)
        WidgetStubProtocol.handler = { request in
            if request.url!.path == "/api/festivals" { return (200, Data("[{\"id\":1,\"name\":\"Texas Renaissance Festival\",\"city\":\"Todd Mission\",\"state\":\"TX\"}]".utf8)) }
            return (200, request.url!.path.hasSuffix("/seasons") ? seasonData : openingsData)
        }
        let catalog = try await repository.festivals()
        check(catalog.first?.id == 1, "Festival catalog loads without authentication")
        let loaded = try await repository.schedule(for: festival)
        check(!loaded.isStale && loaded.openings[seasonID]?.count == rows.count, "Repository loads authoritative seasons and opening days")
        WidgetStubProtocol.handler = { _ in throw URLError(.notConnectedToInternet) }
        let offline = try await repository.schedule(for: festival)
        check(offline.isStale && offline.openings[seasonID]?.count == rows.count, "Offline refresh retains the last good schedule and marks it stale")
        WidgetStubProtocol.handler = { _ in (200, Data("{\"invalid\":true}".utf8)) }
        let malformed = try await repository.schedule(for: festival)
        check(malformed.isStale, "Malformed success responses cannot overwrite the last good cache")
        for file in try FileManager.default.contentsOfDirectory(at: directory, includingPropertiesForKeys: nil) {
            var value = try JSONSerialization.jsonObject(with: Data(contentsOf: file)) as! [String: Any]
            value["fetchedAt"] = Date().addingTimeInterval(-8 * 86400).timeIntervalSinceReferenceDate
            try JSONSerialization.data(withJSONObject: value).write(to: file)
        }
        do {
            _ = try await repository.schedule(for: festival)
            preconditionFailure("Expired schedule must not be presented as current")
        } catch { check(true, "Expired offline schedules fail explicitly") }
        if CommandLine.arguments.contains("--live") {
            let live = NextFestivalRepository(directory: directory.appending(path: "live"))
            let catalog = try await live.festivals()
            let selected = catalog.first { $0.id == 1 }!
            let schedule = try await live.schedule(for: selected)
            check(!schedule.seasons.isEmpty && !schedule.isStale, "Live public API supports the widget without credentials")
            let result = NextFestivalDisplay.make(schedule: schedule, now: date("2026-10-16T18:00:00Z"))
            check(result.days == 1, "Live Texas schedule resolves the next opening correctly")
        }
        print("All \(checks) next-festival widget checks passed.")
    }
}
