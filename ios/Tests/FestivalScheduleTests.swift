import Foundation

@main
struct FestivalScheduleTests {
    static func main() throws {
        func check(_ value: @autoclosure () -> Bool, _ message: String) {
            precondition(value(), message)
            print("PASS: \(message)")
        }
        let data = try Data(contentsOf: URL(fileURLWithPath: CommandLine.arguments[1]))
        struct Fixture: Decodable { let openings: [FestivalOpening] }
        let rows = try JSONDecoder().decode(Fixture.self, from: data).openings
        let groups = FestivalSchedulePresentation.groups(rows.reversed())
        check(rows.count == 17 && groups.count == 8, "TRF's 17 opening days form eight themed weekends regardless of response order")
        check(groups.last?.openings.count == 3, "Thanksgiving's three consecutive opening days remain together")
        check(FestivalSchedulePresentation.hasUsefulSchedule(rows), "Themed openings offer an expandable schedule")
        func opening(_ id: Int64, _ date: String, close: String = "20:00:00", status: String = "scheduled") -> FestivalOpening {
            FestivalOpening(id: id, startDate: date, endDate: date, openingTime: "09:00:00", closingTime: close, lastEntryTime: nil, eventType: "general_admission", eventStatus: status, theme: nil, themeDescription: nil, admissionType: "unknown", minimumAge: nil, ticketURL: nil, icon: nil)
        }
        let plain = [opening(1, "2026-10-10"), opening(2, "2026-10-11")]
        check(!FestivalSchedulePresentation.hasUsefulSchedule(plain), "A continuous plain schedule does not duplicate the overview")
        check(FestivalSchedulePresentation.groups([plain[0], opening(2, "2026-10-11", close: "18:00:00")]).count == 2, "Different hours stay separate")
        check(FestivalSchedulePresentation.groups([plain[0], opening(2, "2026-10-11", status: "cancelled")]).count == 2, "Cancelled days stay separate")
        check(FestivalSchedulePresentation.hasUsefulSchedule([plain[0], opening(3, "2026-10-17")]), "Weekend gaps offer an expandable schedule")
        func season(_ start: String, _ end: String, origin: String = "reviewed", status: String = "scheduled") -> FestivalSeason {
            FestivalSeason(id: UUID(), label: start, startDate: start, endDate: end, dateStatus: "confirmed", eventStatus: status, scheduleCompleteness: "complete", timezone: "America/Chicago", needsReview: false, origin: origin)
        }
        let now = ISO8601DateFormatter().date(from: "2026-10-12T02:00:00Z")!
        check(FestivalSchedulePresentation.today(in: "America/Chicago", now: now) == "2026-10-11", "Season eligibility uses the festival's calendar day")
        let ongoing = season("2026-10-10", "2026-10-11")
        let future = season("2027-10-10", "2027-11-11")
        check(FestivalSchedulePresentation.visibleSeason([future, ongoing], now: now)?.id == ongoing.id, "Ongoing season precedes a future season")
        let past = season("2025-10-10", "2025-11-11")
        check(FestivalSchedulePresentation.visibleSeason([past], now: now)?.id == past.id, "Reviewed past season remains available")
        check(FestivalSchedulePresentation.visibleSeason([season("2025-10-10", "2025-11-11", origin: "legacy")], now: now) == nil, "Unreviewed legacy past season is excluded")
        check(FestivalSchedulePresentation.visibleSeason([season("2027-10-10", "2027-11-11", status: "cancelled")], now: now) == nil, "Cancelled season is excluded")
        let unknown = ScheduleSeasonDraft()
        check(unknown.startDate == nil && unknown.endDate == nil && unknown.dateStatus == "tbd", "Unknown season bounds stay unset")
        var opening = ScheduleOpeningDraft()
        check(opening.openingTime == nil && opening.closingTime == nil, "Unknown hours stay unset")
        opening.startDate = "2026-10-10"
        check(opening.endDate == nil && opening.openingTime == nil, "Choosing one field does not fabricate others")
        check(FestivalSchedulePresentation.calendarDate("2026-02-30") == nil, "Invalid calendar dates are rejected")
        print("All 16 festival schedule checks passed.")
    }
}
