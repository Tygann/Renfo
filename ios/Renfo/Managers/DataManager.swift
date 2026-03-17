import SwiftUI
import Combine
import Foundation

// MARK: - Festival Data Manager
@MainActor
final class DataManager: ObservableObject {
    @Published var festivals: [Festival] = []
    @Published var isLoading: Bool = true

    private let festivalStore: FestivalStore
    private let fetchFestivalsRemote: () async throws -> [Festival]
    private let prefetchImages: ([Festival]) async -> Void

    init(
        festivalStore: FestivalStore = FestivalStore(),
        fetchFestivalsRemote: @escaping () async throws -> [Festival] = { try await fetchFestivals() },
        prefetchImages: @escaping ([Festival]) async -> Void = { await ImageStore.prefetchAll(for: $0) }
    ) {
        self.festivalStore = festivalStore
        self.fetchFestivalsRemote = fetchFestivalsRemote
        self.prefetchImages = prefetchImages

        loadLocal()
        Task { await loadFestivals() }
    }

    private func loadLocal() {
        let loaded = festivalStore.load()
        if !loaded.isEmpty {
            self.festivals = loaded
            self.isLoading = false
        }
    }

    private func merge(local: [Festival], remote: [Festival]) -> [Festival] {
        var byID = Dictionary(uniqueKeysWithValues: local.map { ($0.id, $0) })
        for r in remote {
            if let l = byID[r.id] {
                if r.modified > l.modified { byID[r.id] = r }
            } else {
                byID[r.id] = r
            }
        }
        return Array(byID.values)
    }

    // MARK: - Load Festivals from Supabase
    @MainActor
    func loadFestivals() async {
        isLoading = true
        do {
            let fetchedFestivals = try await fetchFestivalsRemote()
            let merged = merge(local: self.festivals, remote: fetchedFestivals)
            self.festivals = merged
            festivalStore.save(merged)
            isLoading = false
            Task.detached { await self.prefetchImages(merged) }
        } catch {
            print("Failed to fetch festivals: \(error)")
            isLoading = false
        }
    }

    // MARK: - Full Refresh (NEW)
    @MainActor
    func fullRefresh() async {
        isLoading = true
        do {
            let fetchedFestivals = try await fetchFestivalsRemote()
            self.festivals = fetchedFestivals
            festivalStore.save(fetchedFestivals)
            isLoading = false
            Task.detached { await self.prefetchImages(fetchedFestivals) }
        } catch {
            print("Full refresh failed: \(error)")
            isLoading = false
        }
    }
}
