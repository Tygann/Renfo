import SwiftUI

@MainActor
final class MySubmissionsStore: ObservableObject {
    @Published private(set) var items: [FestivalSubmission] = []
    @Published private(set) var isLoading = false
    @Published private(set) var error: String?
    let reviewer: Bool
    @Published private(set) var isReviewing = false
    @Published private(set) var needsReviewRefresh = false
    @Published private(set) var reviewAccessDenied = false
    private var revision = 0
    private var accountGeneration = 0
    private let service: MySubmissionsService
    private let tokenProvider: @Sendable (String) async throws -> String
    init(reviewer: Bool = false, service: MySubmissionsService = .shared,
         tokenProvider: @escaping @Sendable (String) async throws -> String = { expectedID in
             guard let session = await AuthService.shared.currentSession(), session.user.id.uuidString == expectedID,
                   session.expiresAt > Date().timeIntervalSince1970 else { throw APIError.missingAuthToken }
             return session.accessToken
         }) {
        self.reviewer = reviewer
        self.service = service; self.tokenProvider = tokenProvider
    }
    func clear() {
        revision += 1; accountGeneration += 1; items = []; isLoading = false; error = nil; needsReviewRefresh = false; reviewAccessDenied = false
    }
    func load(userID: String) async {
        guard !isReviewing else { return }
        revision += 1
        let request = revision
        isLoading = true; error = nil
        defer { if revision == request { isLoading = false } }
        do {
            let token = try await tokenProvider(userID)
            try Task.checkCancellation()
            let loaded = try await service.submissions(accessToken: token, reviewer: reviewer)
            _ = try await tokenProvider(userID)
            guard request == revision, !Task.isCancelled else { return }
            items = loaded
            needsReviewRefresh = false
            reviewAccessDenied = false
        } catch {
            guard request == revision, !Task.isCancelled else { return }
            if reviewer, let failure = error as? APIError, case .http(let status, _) = failure, [401, 403].contains(status) {
                items = []; reviewAccessDenied = true
                self.error = status == 403 ? "Editor or administrator access is required to review submissions." : "Sign in again to review submissions."
            } else { self.error = error.localizedDescription }
        }
    }
    func comparison(_ submission: FestivalSubmission) async throws -> SubmissionComparison {
        try await service.comparison(submission)
    }

    func review(_ submission: FestivalSubmission, decision: MySubmissionsService.Decision, notes: String, userID: String) async throws {
        guard reviewer, !reviewAccessDenied, !isReviewing, !isLoading, !needsReviewRefresh,
              items.contains(where: { $0.id == submission.id && $0.status == "pending" }) else { throw APIError.invalidResponse }
        isReviewing = true
        revision += 1
        let generation = accountGeneration
        defer { isReviewing = false }
        let token = try await tokenProvider(userID)
        try Task.checkCancellation()
        guard generation == accountGeneration else { throw APIError.missingAuthToken }
        do {
            try await service.review(submission, decision: decision, notes: notes, accessToken: token)
            _ = try await tokenProvider(userID)
            guard generation == accountGeneration else { throw APIError.missingAuthToken }
            // Prevent a second action while status is stale, including a lost response.
            if let index = items.firstIndex(where: { $0.id == submission.id }) { items[index].status = decision.status }
            needsReviewRefresh = true
        } catch {
            if generation == accountGeneration {
                needsReviewRefresh = true
                if let failure = error as? APIError, case .http(let status, _) = failure, [401, 403].contains(status) {
                    items = []; reviewAccessDenied = true
                    self.error = status == 403 ? "Editor or administrator access is required to review submissions." : "Sign in again to review submissions."
                }
            }
            throw error
        }
    }

    func asset(_ asset: SubmissionAsset, submission: FestivalSubmission, userID: String) async throws -> Data {
        let token = try await tokenProvider(userID)
        let data = try await service.asset(asset, submission: submission, accessToken: token)
        _ = try await tokenProvider(userID)
        try Task.checkCancellation()
        return data
    }
}
