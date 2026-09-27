import SwiftUI

struct FestivalScheduleView: View {
    let festivalID: Int
    @State private var seasons: [FestivalSeason] = []
    @State private var errorMessage: String?
    @State private var loading = true
    @State private var attempt = 0

    var body: some View {
        List {
            if loading { ProgressView("Loading seasons…") }
            if let errorMessage {
                Text(errorMessage)
                Button("Retry") { attempt += 1 }
            }
            if !loading && errorMessage == nil && seasons.isEmpty {
                Text("No seasons have been published yet.")
            }
            ForEach(seasons) { season in
                NavigationLink {
                    FestivalSeasonView(season: season)
                } label: {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(season.label).font(.headline)
                        Text("\(season.startDate ?? "TBD") – \(season.endDate ?? "TBD")")
                        if season.eventStatus != "scheduled" {
                            Text(season.eventStatus.capitalized).foregroundStyle(.secondary)
                        }
                    }
                }
            }
        }
        .navigationTitle("Seasons & Opening Days")
        .task(id: "\(festivalID):\(attempt)") {
            loading = true
            errorMessage = nil
            seasons = []
            do {
                let rows = try await FestivalScheduleRepository.shared.seasons(festivalID: festivalID)
                guard !Task.isCancelled else { return }
                seasons = rows
                loading = false
            } catch {
                guard !Task.isCancelled else { return }
                errorMessage = "Could not load the schedule. Please try again."
                loading = false
            }
        }
    }
}

private struct FestivalSeasonView: View {
    let season: FestivalSeason
    @State private var openings: [FestivalOpening] = []
    @State private var loading = true
    @State private var failed = false
    @State private var attempt = 0

    var body: some View {
        List {
            Section("Season") {
                Text("\(season.startDate ?? "TBD") – \(season.endDate ?? "TBD")")
                Text("Status: \(season.eventStatus.capitalized)")
                Text(season.timezone.map { "Times are local to \($0)." } ?? "Timezone has not been verified.")
                if season.needsReview {
                    Text("Imported schedule awaiting verification.").foregroundStyle(.secondary)
                }
                if season.scheduleCompleteness != "complete" {
                    Text("The opening-day schedule is not complete. A season range does not mean the festival opens every day.").foregroundStyle(.secondary)
                }
            }
            Section("Opening Days") {
                if loading { ProgressView() }
                if failed {
                    Text("Could not load opening days.")
                    Button("Retry") { attempt += 1 }
                } else if !loading && openings.isEmpty {
                    Text("No individual opening days have been published.")
                }
                ForEach(openings) { opening in
                    VStack(alignment: .leading, spacing: 6) {
                        Text(opening.startDate == opening.endDate ? opening.startDate : "\(opening.startDate) – \(opening.endDate)").font(.headline)
                        Text("\(opening.openingTime ?? "TBD") – \(opening.closingTime ?? "TBD")")
                        if let theme = opening.theme { Text(theme).font(.subheadline.bold()) }
                        if let description = opening.themeDescription { Text(description) }
                        Text(opening.eventType.replacingOccurrences(of: "_", with: " ").capitalized)
                        if opening.eventStatus != "scheduled" { Text(opening.eventStatus.capitalized).foregroundStyle(.red) }
                        if let lastEntry = opening.lastEntryTime { Text("Last entry: \(lastEntry)") }
                        Text("Admission: \(opening.admissionType.replacingOccurrences(of: "_", with: " "))")
                        if let age = opening.minimumAge { Text("Ages \(age)+") }
                        if let raw = opening.ticketURL, let url = URL(string: raw), ["https", "http"].contains(url.scheme?.lowercased() ?? "") {
                            Link("Tickets", destination: url)
                        }
                    }
                }
            }
        }
        .navigationTitle(season.label)
        .task(id: "\(season.id):\(attempt)") {
            loading = true
            failed = false
            openings = []
            do {
                let rows = try await FestivalScheduleRepository.shared.openings(seasonID: season.id)
                guard !Task.isCancelled else { return }
                openings = rows
                loading = false
            } catch {
                guard !Task.isCancelled else { return }
                failed = true
                loading = false
            }
        }
    }
}
