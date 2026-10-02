import SwiftUI

@MainActor
final class PendingReviewCountStore: ObservableObject {
    static let shared = PendingReviewCountStore()
    @Published private(set) var count: Int?
    private var owner: String?
    private var generation = 0
    private var updatedAt: Date?
    private var request: Task<Void, Never>?
    private let now: () -> Date
    private let load: @Sendable (String) async throws -> [FestivalSubmission]
    init(now: @escaping () -> Date = Date.init,
         load: @escaping @Sendable (String) async throws -> [FestivalSubmission] = { id in
             guard let session = await AuthService.shared.currentSession(), session.user.id.uuidString == id,
                   session.expiresAt > Date().timeIntervalSince1970 else { throw APIError.missingAuthToken }
             let items = try await MySubmissionsService.shared.submissions(accessToken: session.accessToken, reviewer: true)
             guard let current = await AuthService.shared.currentSession(), current.user.id.uuidString == id,
                   current.expiresAt > Date().timeIntervalSince1970 else { throw APIError.missingAuthToken }
             return items
         }) {
        self.now = now; self.load = load
    }
    func setAccount(_ id: String?, reviewer: Bool) {
        let next = reviewer ? id : nil
        guard next != owner else { return }
        invalidate(); owner = next
    }
    func invalidate() {
        generation += 1; request?.cancel(); request = nil; count = nil; updatedAt = nil
    }
    func replace(_ items: [FestivalSubmission], userID: String) {
        guard owner == userID else { return }
        invalidate()
        count = items.filter { $0.status == "pending" }.count
        updatedAt = now()
    }
    func refresh() async {
        guard let owner else { return }
        if let updatedAt, now().timeIntervalSince(updatedAt) < 60 { return }
        if let request { await request.value; return }
        // An expired count is not presented as current during a failed refresh.
        count = nil
        let revision = generation
        let loader = load
        let task = Task { [weak self] in
            do {
                let items = try await loader(owner)
                guard let self, self.generation == revision, self.owner == owner, !Task.isCancelled else { return }
                self.count = items.filter { $0.status == "pending" }.count
                self.updatedAt = self.now()
            } catch {
                guard let self, self.generation == revision else { return }
                self.count = nil; self.updatedAt = nil
            }
            guard let self, self.generation == revision else { return }
            self.request = nil
        }
        request = task
        await task.value
    }
}
