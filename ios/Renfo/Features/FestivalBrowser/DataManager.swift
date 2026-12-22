import Foundation
import SwiftUI

@MainActor
final class DataManager: ObservableObject {
    @Published var festivals: [Festival] = []
    @Published var isLoading = true
    @Published var loadErrorMessage: String?

    #if DEBUG && targetEnvironment(simulator)
    private var fixtureRefreshes = 0
    #endif
    private let festivalStore: FestivalStore
    private let festivalRepository: FestivalRepository
    private let prefetchImages: ([Festival]) async -> Void

    init(
        festivalStore: FestivalStore = FestivalStore(),
        festivalRepository: FestivalRepository = .shared,
        prefetchImages: @escaping ([Festival]) async -> Void = { await ImageStore.prefetchAll(for: $0) }
    ) {
        self.festivalStore = festivalStore
        self.festivalRepository = festivalRepository
        self.prefetchImages = prefetchImages

        #if DEBUG && targetEnvironment(simulator)
        if UITestFixtures.enabled {
            festivals = MarketingFestivalFixture.enabled ? MarketingFestivalFixture.festivals : [UITestFixtures.festival]
            isLoading = false
            return
        }
        #endif
        loadLocal()
        Task { await loadFestivals() }
    }

    private func loadLocal() {
        guard let cachedFeed = festivalStore.loadFeed(), cachedFeed.festivals.isEmpty == false else {
            return
        }
        festivals = cachedFeed.festivals
        isLoading = false
    }

    func loadFestivals() async {
        await refresh(forceRefresh: false)
    }

    func fullRefresh() async {
        await refresh(forceRefresh: true)
    }

    private func refresh(forceRefresh: Bool) async {
        #if DEBUG && targetEnvironment(simulator)
        if UITestFixtures.enabled {
            fixtureRefreshes += 1
            isLoading = false
            loadErrorMessage = UITestFixtures.scenario == "links" && fixtureRefreshes == 1 ? "Fixture festival feed unavailable" : nil
            return
        }
        #endif
        isLoading = true
        do {
            let feed = try await festivalRepository.loadFestivalFeed(forceRefresh: forceRefresh)
            festivals = feed.festivals
            loadErrorMessage = nil
            isLoading = false
            // Temporarily disabled: current SDWebImage prefetch bridge can resume its continuation more than once and crash.
        } catch {
            loadErrorMessage = error.localizedDescription
            isLoading = false
        }
    }
}
