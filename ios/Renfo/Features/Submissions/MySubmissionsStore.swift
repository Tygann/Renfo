import SwiftUI

@MainActor
final class MySubmissionsStore: ObservableObject {
    @Published private(set) var items: [FestivalSubmission] = []
    @Published private(set) var isLoading = false
    @Published private(set) var hasLoaded=false
    @Published private(set) var owner:String?
    @Published private(set) var error: String?
    let reviewer: Bool
    @Published private(set) var isReviewing = false
    @Published private(set) var needsReviewRefresh = false
    @Published private(set) var reviewAccessDenied = false
    @Published private(set) var isPreparingBulk = false
    @Published private(set) var bulkOutcomes: [BulkReviewOutcome] = []
    @Published private(set) var bulkError: String?
    @Published private(set) var bulkProgress = 0
    @Published private(set) var bulkTotal = 0
    private var preparationRevision = 0
    private var preparedBulk: [FestivalSubmission] = []
    private var revision = 0
    private var accountGeneration = 0
    private let pendingCountStore: PendingReviewCountStore?
    private let service: MySubmissionsService
    private let tokenProvider: @Sendable (String) async throws -> String
    init(reviewer: Bool = false, pendingCountStore: PendingReviewCountStore? = nil, service: MySubmissionsService = .shared,
         tokenProvider: @escaping @Sendable (String) async throws -> String = { expectedID in
             guard let session = await AuthService.shared.currentSession(), session.user.id.uuidString == expectedID,
                   session.expiresAt > Date().timeIntervalSince1970 else { throw APIError.missingAuthToken }
             return session.accessToken
         }) {
        self.reviewer = reviewer
        self.pendingCountStore = pendingCountStore
        self.service = service; self.tokenProvider = tokenProvider
    }
    func clear() {
        revision += 1; accountGeneration += 1; owner=nil;items=[];hasLoaded=false;isLoading=false;error=nil;needsReviewRefresh=false;reviewAccessDenied=false
        preparationRevision += 1
        preparedBulk = []; bulkOutcomes = []; bulkError = nil; bulkProgress = 0; bulkTotal = 0
    }
    func load(userID: String) async {
        guard !Task.isCancelled else{return}
        if owner != userID {
            clear();owner=userID
        }
        // One account-scoped read at a time. A refresh retains its last
        // successful (including empty) state, never another account's rows.
        guard !isLoading,!isReviewing,!isPreparingBulk else{return}
        cancelBulkPreparation()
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
            items = loaded;hasLoaded=true
            if reviewer { pendingCountStore?.replace(loaded, userID: userID) }
            needsReviewRefresh = false
            reviewAccessDenied = false
        } catch {
            guard request == revision, !Task.isCancelled else { return }
            if reviewer {needsReviewRefresh=true}
            // A definite loss of authorization revokes the private snapshot.
            // Transient failures may retain same-owner rows, but privileged
            // writes stay locked until a fresh successful queue read.
            switch error as? APIError {
            case .missingAuthToken,.http(401,_),.http(403,_):
                items=[];hasLoaded=false;reviewAccessDenied=reviewer
                if reviewer {pendingCountStore?.invalidate()}
                if reviewer, let failure = error as? APIError, case .http(403, _) = failure {
                    self.error="Editor or administrator access is required to review submissions."
                } else {self.error=error.localizedDescription}
            default:self.error=error.localizedDescription
            }
        }
    }
    func comparison(_ submission: FestivalSubmission) async throws -> SubmissionComparison {
        try await service.comparison(submission)
    }

    func review(_ submission: FestivalSubmission, decision: MySubmissionsService.Decision, notes: String, userID: String) async throws {
        guard owner==userID,reviewer, !reviewAccessDenied, !isReviewing, !isPreparingBulk, !isLoading, !needsReviewRefresh,
              items.contains(where: { $0.id == submission.id && $0.status == "pending" }) else { throw APIError.invalidResponse }
        isReviewing = true
        revision += 1
        let generation = accountGeneration
        defer { isReviewing = false }
        let token = try await tokenProvider(userID)
        try Task.checkCancellation()
        guard generation == accountGeneration else { throw APIError.missingAuthToken }
        pendingCountStore?.invalidate()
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

    func bulkReady(_ ids: Set<String>) -> Bool {
        !ids.isEmpty && Set(preparedBulk.map(\.id)) == ids && !isPreparingBulk && !isReviewing && !isLoading && !needsReviewRefresh && !reviewAccessDenied
    }
    func prepareBulk(_ ids: Set<String>, userID: String) async throws {
        guard owner==userID,reviewer, !reviewAccessDenied, !isReviewing, !isPreparingBulk, !isLoading, !needsReviewRefresh, !ids.isEmpty else { throw APIError.invalidResponse }
        let selected = items.filter { ids.contains($0.id) }
        guard selected.count == ids.count, selected.allSatisfy({ $0.status == "pending" }), !ReviewQueueFilter.overlap(selected) else {
            throw APIError.http(statusCode: 409, message: "Select one pending proposal per festival. Review other proposals after its changes are published.")
        }
        preparedBulk = []; bulkOutcomes = []; bulkError = nil
        preparationRevision += 1
        let preparation = preparationRevision
        isPreparingBulk = true
        let generation = accountGeneration
        defer { isPreparingBulk = false }
        _ = try await tokenProvider(userID)
        for submission in selected {
            try Task.checkCancellation()
            guard generation == accountGeneration else { throw APIError.missingAuthToken }
            guard preparation == preparationRevision else { throw CancellationError() }
            let comparison = try await service.comparison(submission)
            try Task.checkCancellation()
            guard generation == accountGeneration else { throw APIError.missingAuthToken }
            guard preparation == preparationRevision else { throw CancellationError() }
            guard comparison.approvalReady else {
                throw APIError.http(statusCode: 409, message: comparison.warning ?? "A selected proposal needs a fresh comparison.")
            }
        }
        _ = try await tokenProvider(userID)
        guard generation == accountGeneration else { throw APIError.missingAuthToken }
        try Task.checkCancellation()
        guard preparation == preparationRevision else { throw CancellationError() }
        preparedBulk = selected
    }
    func cancelBulkPreparation() {
        preparationRevision += 1
        preparedBulk = []
    }
    func approveBulk(_ ids: Set<String>, notes: String, userID: String) async throws {
        guard owner==userID,reviewer, bulkReady(ids), notes.utf16.count <= 2000,
              preparedBulk.allSatisfy({ selected in items.contains { $0.id == selected.id && $0.status == "pending" && $0.changes == selected.changes && $0.schedule == selected.schedule } }) else { throw APIError.invalidResponse }
        let plan = preparedBulk
        preparedBulk = []; bulkOutcomes = []; bulkError = nil; bulkProgress = 0; bulkTotal = plan.count
        pendingCountStore?.invalidate()
        isReviewing = true; needsReviewRefresh = true
        revision += 1
        let generation = accountGeneration
        defer { isReviewing = false }
        var outcomes: [BulkReviewOutcome] = []
        for offset in stride(from: 0, to: plan.count, by: 5) {
            let batch = Array(plan[offset..<min(offset + 5, plan.count)])
            var sent = false
            do {
                let token = try await tokenProvider(userID)
                try Task.checkCancellation()
                guard generation == accountGeneration else { throw APIError.missingAuthToken }
                sent = true
                let results = try await service.approveBatch(batch, notes: notes, accessToken: token)
                _ = try await tokenProvider(userID)
                guard generation == accountGeneration else { throw APIError.missingAuthToken }
                for (submission, result) in zip(batch, results) {
                    outcomes.append(BulkReviewOutcome(submission: submission, state: result.approved ? .approved : .failed,
                        message: result.approved ? nil : result.message ?? "Approval failed. Refresh and review this proposal."))
                    if result.approved, let index = items.firstIndex(where: { $0.id == submission.id }) { items[index].status = "approved" }
                }
                bulkProgress += batch.count
                bulkOutcomes = outcomes
            } catch {
                guard generation == accountGeneration else { throw APIError.missingAuthToken }
                outcomes += batch.map { BulkReviewOutcome(submission: $0, state: sent ? .uncertain : .notAttempted, message: error.localizedDescription) }
                outcomes += plan.dropFirst(offset + batch.count).map { BulkReviewOutcome(submission: $0, state: .notAttempted, message: "Stopped after the previous batch. No approval request was sent for this proposal.") }
                bulkOutcomes = outcomes
                bulkError = "Approval stopped. Refresh the queue to confirm current statuses before trying again. " + error.localizedDescription
                if let failure = error as? APIError, case .http(let status, _) = failure, [401, 403].contains(status) {
                    items = []; reviewAccessDenied = true
                }
                break
            }
        }
    }

    func asset(_ asset: SubmissionAsset, submission: FestivalSubmission, userID: String) async throws -> Data {
        guard owner==userID else{throw APIError.missingAuthToken}
        let generation=accountGeneration
        let token = try await tokenProvider(userID)
        let data = try await service.asset(asset, submission: submission, accessToken: token)
        _ = try await tokenProvider(userID)
        guard owner==userID,generation==accountGeneration,!Task.isCancelled else{throw APIError.missingAuthToken}
        try Task.checkCancellation()
        return data
    }
}
