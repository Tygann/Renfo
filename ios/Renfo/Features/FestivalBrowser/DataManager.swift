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
    private var activeRefresh = false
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
            if UITestFixtures.scenario == "festival-catalog-retry" {
                loadErrorMessage = "Fixture festival feed unavailable"
            } else {
                festivals = [UITestFixtures.festival]
                if ["festival-search-parity","festival-filter-map","festival-filter-empty"].contains(UITestFixtures.scenario) {
                    festivals = UITestFixtures.catalogFilterFestivals
                    if UITestFixtures.scenario == "festival-filter-empty" {festivals=festivals.filter{$0.discontinued == true}}
                    if UITestFixtures.scenario == "festival-search-parity" {loadErrorMessage="Fixture live festival updates unavailable"}
                }
                if UITestFixtures.scenario.hasPrefix("festival-distance") {
                    var nearest = UITestFixtures.festival
                    nearest.id = 901; nearest.name = "Z Nearby Festival"
                    nearest.latitude = 30; nearest.longitude = -97
                    nearest.attendance = 10000; nearest.established = 2000; nearest.dateBegin = "2027-01-01"
                    var far = nearest
                    far.id = 903; far.name = "Middle Festival"; far.latitude = 31
                    var unknown = UITestFixtures.festival
                    unknown.id = 904; unknown.name = "A Unknown Festival"
                    festivals = [unknown, far, nearest]
                }
                if UITestFixtures.scenario.hasPrefix("checkin-nearby-") {
                    festivals = UITestFixtures.nearbyCheckInFestivals
                }
                if UITestFixtures.scenario == "festival-catalog-stale" {
                    loadErrorMessage = "Fixture live festival updates unavailable"
                }
            }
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
        guard !activeRefresh else { return }
        activeRefresh = true
        defer { activeRefresh = false }
        #if DEBUG && targetEnvironment(simulator)
        if UITestFixtures.enabled {
            fixtureRefreshes += 1
            if UITestFixtures.scenario == "festival-catalog-retry" { festivals = [UITestFixtures.festival] }
            isLoading = false
            loadErrorMessage = UITestFixtures.scenario == "links" && fixtureRefreshes == 1 ? "Fixture festival feed unavailable" : nil
            return
        }
        #endif
        isLoading = true
        if festivals.isEmpty { loadErrorMessage = nil }
        do {
            let feed = try await festivalRepository.loadFestivalFeed(forceRefresh: forceRefresh)
            festivals = feed.festivals
            loadErrorMessage = feed.dataState?.lowercased() == "stale"
                ? "Live festival updates are unavailable. Try again when connected."
                : nil
            isLoading = false
            // Temporarily disabled: current SDWebImage prefetch bridge can resume its continuation more than once and crash.
        } catch {
            if Task.isCancelled {
                if festivals.isEmpty { loadErrorMessage = "Loading festivals was interrupted. Please try again." }
            } else {
                loadErrorMessage = error.localizedDescription
            }
            isLoading = false
        }
    }
}
