import SwiftUI

// Inline overview disclosure, matching the original web client's visitor flow.
struct FestivalScheduleView: View {
    let festival: Festival
    @State private var season: FestivalSeason?
    @State private var openings: [FestivalOpening] = []
    @State private var expanded = false
    @State private var loading = false
    @State private var failed = false
    @State private var attempt = 0

    private var start: String? { festival.dateBegin ?? season?.startDate }
    private var end: String? { festival.dateEnd ?? season?.endDate }
    private var useful: Bool { FestivalSchedulePresentation.hasUsefulSchedule(openings) }
    private var sameOverview: Bool { season?.startDate == festival.dateBegin && season?.endDate == festival.dateEnd }
    private var showYear: Bool {
        !sameOverview || season?.startDate?.prefix(4) != season?.endDate?.prefix(4)
    }

    var body: some View {
        Group {
            if start != nil || end != nil {
                if useful {
                    DisclosureGroup(isExpanded: $expanded) {
                        scheduleContent
                    } label: { dateLabel }
                } else { dateLabel }
            }
            if festival.timeBegin != nil || festival.timeEnd != nil {
                Label(FestivalSchedulePresentation.hoursLabel(festival.timeBegin, festival.timeEnd), systemImage: "clock")
                    .foregroundStyle(.primary)
            }
            if failed {
                Button { attempt += 1 } label: {
                    Label("Retry schedule", systemImage: "arrow.clockwise")
                }
                .accessibilityHint("The opening schedule could not be loaded.")
            }
        }
        .task(id: "\(festival.id):\(festival.modified.timeIntervalSince1970):\(attempt)") {
            loading = true
            failed = false
            expanded = false
            season = nil
            openings = []
            do {
                let seasons = try await FestivalScheduleRepository.shared.seasons(festivalID: festival.id)
                guard !Task.isCancelled else { return }
                if let visible = FestivalSchedulePresentation.visibleSeason(seasons) {
                    let dates = try await FestivalScheduleRepository.shared.openings(seasonID: visible.id)
                    guard !Task.isCancelled else { return }
                    season = visible
                    openings = dates
                }
                loading = false
            } catch {
                guard !Task.isCancelled else { return }
                failed = true
                loading = false
            }
        }
    }

    private var dateLabel: some View {
        HStack {
            Label(FestivalSchedulePresentation.rangeLabel(start, end), systemImage: "calendar")
                .foregroundStyle(.primary)
            if loading { Spacer(); ProgressView().controlSize(.small) }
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
