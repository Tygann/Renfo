import SwiftUI

@MainActor
final class MySubmissionsStore: ObservableObject {
    @Published private(set) var items: [FestivalSubmission] = []
    @Published private(set) var isLoading = false
    @Published private(set) var error: String?
    private var revision = 0
    private let service: MySubmissionsService
    private let tokenProvider: @Sendable (String) async throws -> String
    init(service: MySubmissionsService = .shared,
         tokenProvider: @escaping @Sendable (String) async throws -> String = { expectedID in
             guard let session = await AuthService.shared.currentSession(), session.user.id.uuidString == expectedID,
                   session.expiresAt > Date().timeIntervalSince1970 else { throw APIError.missingAuthToken }
             return session.accessToken
         }) {
        self.service = service; self.tokenProvider = tokenProvider
    }
    func clear() {
        revision += 1; items = []; isLoading = false; error = nil
    }
    func load(userID: String) async {
        revision += 1
        let request = revision
        isLoading = true; error = nil
        defer { if revision == request { isLoading = false } }
        do {
            let token = try await tokenProvider(userID)
            try Task.checkCancellation()
            let loaded = try await service.submissions(accessToken: token)
            _ = try await tokenProvider(userID)
            guard request == revision, !Task.isCancelled else { return }
            items = loaded
        } catch {
            guard request == revision, !Task.isCancelled else { return }
            self.error = error.localizedDescription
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
