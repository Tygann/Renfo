import SwiftUI

@MainActor
final class FestivalBadgeStore: ObservableObject {
    @Published private(set) var badges: [EarnedFestivalBadge] = []
    @Published private(set) var isLoading = false
    @Published private(set) var error: String?
    private(set) var userID: String?
    private var generation = 0
    private var loadRevision = 0
    private let service: FestivalBadgeService
    private let tokenProvider: @Sendable (String) async throws -> String

    init(service: FestivalBadgeService = .shared,
         tokenProvider: @escaping @Sendable (String) async throws -> String = { expectedID in
             guard let session = await AuthService.shared.currentSession(), session.user.id.uuidString == expectedID,
                   session.expiresAt > Date().timeIntervalSince1970 else { throw APIError.missingAuthToken }
             return session.accessToken
         }) {
        self.service = service; self.tokenProvider = tokenProvider
    }

    func setAccount(_ id: String?) async {
        if userID != id {
            generation += 1; loadRevision += 1
            userID = id; badges = []; error = nil; isLoading = false
        }
        if id != nil { await load() }
    }

    func load() async {
        guard let id = userID else { return }
        let account = generation
        loadRevision += 1
        let revision = loadRevision
        isLoading = true; error = nil
        defer {
            if userID == id && generation == account && loadRevision == revision { isLoading = false }
        }
        do {
            let token = try await tokenProvider(id)
            guard userID == id, generation == account, !Task.isCancelled else { return }
            let loaded = try await service.badges(accessToken: token)
            guard userID == id, generation == account, loadRevision == revision, !Task.isCancelled else { return }
            badges = loaded.filter { !$0.years.isEmpty }
            isLoading = false
        } catch {
            guard userID == id, generation == account, loadRevision == revision else { return }
            isLoading = false
            if !Task.isCancelled { self.error = error.localizedDescription }
        }
    }

    func checkIn(_ payload: FestivalCheckInPayload, expectedUserID: String) async throws -> FestivalCheckInResult {
        guard userID == expectedUserID else { throw APIError.missingAuthToken }
        let account = generation
        let token = try await tokenProvider(expectedUserID)
        guard userID == expectedUserID, generation == account, !Task.isCancelled else { throw APIError.missingAuthToken }
        let result = try await service.checkIn(payload, accessToken: token)
        guard userID == expectedUserID, generation == account, !Task.isCancelled else { throw APIError.missingAuthToken }
        // A check-in response contains this year's record only. Keep other earned
        // years immediately and invalidate older list reads before reloading.
        loadRevision += 1; isLoading = false
        if let index = badges.firstIndex(where: { $0.festivalId == result.badge.festivalId }) {
            badges[index] = badges[index].merging(result.badge)
        } else { badges.append(result.badge) }
        error = nil
        return result
    }
}
