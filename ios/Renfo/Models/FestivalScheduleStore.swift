import SwiftUI

// Own loading independently of Form's conditional row identities. No request is
// started by a row appearing, disappearing, or becoming a disclosure group.
@MainActor
final class FestivalScheduleStore: ObservableObject {
    @Published private(set) var season: FestivalSeason?
    @Published private(set) var openings: [FestivalOpening] = []
    @Published private(set) var loading = true
    @Published private(set) var failed = false
    private let festivalID: Int
    private var request: Task<Void, Never>?

    init(festivalID: Int) {
        self.festivalID = festivalID
        reload()
    }
    deinit { request?.cancel() }

    func reload() {
        request?.cancel()
        loading = true; failed = false; season = nil; openings = []
        let id = festivalID
        request = Task { [weak self] in
            do {
                let seasons = try await FestivalScheduleRepository.shared.seasons(festivalID: id)
                try Task.checkCancellation()
                let visible = FestivalSchedulePresentation.visibleSeason(seasons)
                let dates: [FestivalOpening]
                if let visible { dates = try await FestivalScheduleRepository.shared.openings(seasonID: visible.id) }
                else { dates = [] }
                try Task.checkCancellation()
                guard let self else { return }
                season = visible; openings = dates; loading = false
            } catch {
                guard !Task.isCancelled, let self else { return }
                failed = true; loading = false
            }
        }
    }
}
