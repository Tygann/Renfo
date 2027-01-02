import SwiftUI

// Inline overview disclosure, matching the original web client's visitor flow.
struct FestivalScheduleView: View {
    let festival: Festival
    @StateObject private var store: FestivalScheduleStore
    @Environment(\.scenePhase) private var scenePhase
    @State private var expanded = false
    @State private var suspended = false
    init(festival: Festival) {
        self.festival = festival
        _store = StateObject(wrappedValue: FestivalScheduleStore(festivalID: festival.id, catalogRevision: festival.modified))
    }
    private var season: FestivalSeason? { store.season }
    private var openings: [FestivalOpening] { store.openings }
    private var loading: Bool { store.loading }
    private var failed: Bool { store.failed }

    private var start: String? { festival.dateBegin ?? season?.startDate }
    private var end: String? { festival.dateEnd ?? season?.endDate }
    private var useful: Bool { FestivalSchedulePresentation.hasUsefulSchedule(openings) }
    private var sameOverview: Bool { season?.startDate == festival.dateBegin && season?.endDate == festival.dateEnd }
    private var showYear: Bool {
        !sameOverview || season?.startDate?.prefix(4) != season?.endDate?.prefix(4)
    }

    var body: some View {
        Group {
            if loading && !store.hasLoaded && start == nil && end == nil {
                ProgressView("Loading schedule…")
            }
            if start != nil || end != nil {
                if useful {
                    DisclosureGroup(isExpanded: $expanded) {
                        scheduleContent
                    } label: { dateLabel }
                    .accessibilityIdentifier("schedule.disclosure")
                } else { dateLabel }
            }
            if festival.timeBegin != nil || festival.timeEnd != nil {
                Label(FestivalSchedulePresentation.hoursLabel(festival.timeBegin, festival.timeEnd), systemImage: "clock")
                    .foregroundStyle(.primary)
            }
            if failed {
                if store.hasLoaded { Label("Schedule may be outdated", systemImage: "exclamationmark.triangle").foregroundStyle(.secondary) }
                Button { store.reload() } label: {
                    Label("Retry schedule", systemImage: "arrow.clockwise")
                }
                .accessibilityHint("The opening schedule could not be loaded.")
                .disabled(loading)
            }
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .background { suspended = true; store.suspend() }
            else if phase == .active && suspended { suspended = false; store.reload() }
        }
    }

    private var dateLabel: some View {
        HStack {
            Label(FestivalSchedulePresentation.rangeLabel(start, end), systemImage: "calendar")
                .foregroundStyle(.primary)
            if loading && !store.hasLoaded { Spacer(); ProgressView().controlSize(.small) }
        }
    }

    private var scheduleContent: some View {
        VStack(alignment: .leading, spacing: 16) {
            if let season {
                if let end = season.endDate, end < FestivalSchedulePresentation.today(in: season.timezone) {
                    Text("\(season.label) · Past season").font(.subheadline.weight(.semibold)).foregroundStyle(.secondary)
                }
                if season.scheduleCompleteness != "complete" {
                    Text("More opening days may be announced.").font(.footnote).foregroundStyle(.secondary)
                }
            }
            ForEach(FestivalSchedulePresentation.groups(openings)) { group in
                openingRow(group)
            }
        }
        .padding(.vertical, 8)
    }

    private func openingRow(_ group: FestivalSchedulePresentation.OpeningGroup) -> some View {
        let row = group.first
        let differentHours = row.openingTime?.prefix(5) != festival.timeBegin?.prefix(5) || row.closingTime?.prefix(5) != festival.timeEnd?.prefix(5)
        return HStack(alignment: .top, spacing: 12) {
            Image(systemName: FestivalSchedulePresentation.symbol(row.icon))
                .frame(width: 24).accessibilityHidden(true)
            VStack(alignment: .leading, spacing: 5) {
                HStack(alignment: .firstTextBaseline) {
                    Text(FestivalSchedulePresentation.title(group)).font(.subheadline.weight(.semibold))
                    Spacer(minLength: 8)
                    Text(FestivalSchedulePresentation.rangeLabel(group.first.startDate, group.last.endDate, showYear: showYear))
                        .font(.caption).foregroundStyle(.secondary)
                }
                if !sameOverview || differentHours {
                    Text(FestivalSchedulePresentation.hoursLabel(row.openingTime, row.closingTime))
                        .font(.footnote).foregroundStyle(.secondary)
                }
                if row.eventStatus != "scheduled" {
                    Text(row.eventStatus.capitalized).font(.footnote.weight(.semibold)).foregroundStyle(.red)
                }
                if let description = row.themeDescription, !description.isEmpty {
                    Text(description).font(.footnote).foregroundStyle(.secondary)
                }
                if let age = row.minimumAge { Text("Ages \(age)+").font(.footnote) }
                if row.admissionType != "unknown" {
                    Text(row.admissionType.replacingOccurrences(of: "_", with: " ").capitalized)
                        .font(.footnote).foregroundStyle(.secondary)
                }
                if let raw = row.ticketURL, let url = URL(string: raw), ["http", "https"].contains(url.scheme?.lowercased() ?? "") {
                    Link("Tickets", destination: url).font(.footnote)
                }
            }
        }
    }
}
