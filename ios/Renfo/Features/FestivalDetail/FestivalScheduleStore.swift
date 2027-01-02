import SwiftUI

// Own loading independently of conditional Form rows; snapshots are public,
// scoped to the exact festival and catalog revision, never used for editing.
@MainActor
final class FestivalScheduleStore: ObservableObject {
    @Published private(set) var season: FestivalSeason?
    @Published private(set) var openings: [FestivalOpening] = []
    @Published private(set) var hasLoaded = false
    @Published private(set) var loading = true
    @Published private(set) var failed = false
    private struct CacheEntry {
        let snapshot: FestivalVisitorSchedule
        let checkedAt: Date
    }
    private static var cache: [FestivalScheduleScope: CacheEntry] = [:]
    private let scope: FestivalScheduleScope
    private var request: Task<Void, Never>?
    private var generation = 0

    init(festivalID: Int, catalogRevision: Date) {
        scope = FestivalScheduleScope(festivalID: festivalID, catalogRevision: catalogRevision)
        let now = Date()
        Self.cache = Self.cache.filter { now.timeIntervalSince($0.value.checkedAt) <= 900 }
        if let cached = Self.cache[scope] {
            season = cached.snapshot.season; openings = cached.snapshot.openings; hasLoaded = true
        }
        reload()
    }

    deinit { request?.cancel() }

    func suspend() {
        generation += 1
        request?.cancel(); request = nil; loading = false
    }

    func reload() {
        guard request == nil else { return }
        loading = true
        if !hasLoaded { failed = false }
        generation += 1
        let currentGeneration = generation, requestedScope = scope
        request = Task { [weak self] in
            do {
                let snapshot = try await FestivalScheduleRepository.shared.visitorSchedule(scope: requestedScope)
                guard !Task.isCancelled, let self, generation == currentGeneration else { return }
                season = snapshot.season; openings = snapshot.openings; hasLoaded = true
                if Self.cache.count >= 128, let oldest = Self.cache.min(by: { $0.value.checkedAt < $1.value.checkedAt })?.key {
                    Self.cache.removeValue(forKey: oldest)
                }
                Self.cache[requestedScope] = CacheEntry(snapshot: snapshot, checkedAt: Date())
                failed = false; loading = false; request = nil
            } catch {
                guard !Task.isCancelled, let self, generation == currentGeneration else { return }
                failed = true; loading = false; request = nil
            }
        }
    }
}
