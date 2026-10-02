import SwiftUI

@MainActor
final class FestivalContributionStore: ObservableObject {
    @Published private(set) var pending: FestivalContributionService.Pending?
    @Published private(set) var isWorking = false
    @Published private(set) var journalUnavailable = false
    @Published var error: String?
    @Published private(set) var candidates: [FestivalSubmission] = []
    let kind: FestivalContributionService.Kind
    let festivalID: Int?
    private let service: FestivalContributionService
    private let tokenProvider: @Sendable (String) async throws -> String
    init(kind: FestivalContributionService.Kind, festivalID: Int? = nil, service: FestivalContributionService = .shared,
         tokenProvider: @escaping @Sendable (String) async throws -> String = { expectedID in
        guard let session = await AuthService.shared.currentSession(), session.user.id.uuidString == expectedID,
              session.expiresAt > Date().timeIntervalSince1970 else { throw APIError.missingAuthToken }
        return session.accessToken
    }) {
        self.kind = kind; self.festivalID = festivalID; self.service = service; self.tokenProvider = tokenProvider
    }
    func load(userID: String) async {
        do { pending = try await service.pending(userID: userID, kind: kind, festivalID: festivalID); journalUnavailable = false }
        catch { journalUnavailable = true; self.error = error.localizedDescription }
    }
    func submit(body: Data = Data(), uploads: [FestivalUpload] = [], userID: String) async -> Bool {
        guard !isWorking, !journalUnavailable else { return false }
        isWorking = true; error = nil
        defer { isWorking = false }
        do {
            try await service.submit(body: body, uploads: uploads, userID: userID, kind: kind, festivalID: festivalID, tokenProvider: tokenProvider)
            pending = nil
            return true
        } catch {
            self.error = error.localizedDescription
            await load(userID: userID)
            return false
        }
    }
    func findCandidates(userID: String) async {
        guard !isWorking else { return }
        isWorking = true; error = nil
        defer { isWorking = false }
        do { candidates = try await service.recoveryCandidates(userID: userID, tokenProvider: tokenProvider) }
        catch { self.error = error.localizedDescription }
    }
    func recover(_ candidate: FestivalSubmission, userID: String) async -> Bool {
        guard !isWorking else { return false }
        isWorking = true; error = nil
        do {
            try await service.recover(candidate, userID: userID, tokenProvider: tokenProvider)
            await load(userID: userID)
            isWorking = false
            return await submit(userID: userID)
        } catch { self.error = error.localizedDescription; isWorking = false; return false }
    }
    func discard(userID: String) async {
        guard !isWorking else { return }
        do { try await service.discard(userID: userID, kind: kind, festivalID: festivalID); pending = nil; error = nil; candidates = []; journalUnavailable = false }
        catch { self.error = error.localizedDescription }
    }
}
