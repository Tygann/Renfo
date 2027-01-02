import SwiftUI

@MainActor
final class FestivalContributionStore: ObservableObject {
    @Published private(set) var pending: FestivalContributionService.Pending?
    @Published private(set) var isWorking = false
    @Published private(set) var journalUnavailable = false
    @Published private(set) var journalOwner: String?
    @Published private(set) var journalReady = false
    @Published private(set) var journalLoading = false
    @Published private(set) var candidatesLoaded = false
    private var journalGeneration = 0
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
    func isReady(userID: String?) -> Bool {
        guard let userID else { return false }
        return journalOwner == userID && journalReady && !journalLoading && !journalUnavailable
    }

    func load(userID: String) async {
        guard !isWorking else { return }
        if journalUnavailable { error = nil }
        await refreshJournal(userID: userID)
    }

    private func refreshJournal(userID: String) async {
        guard !Task.isCancelled else { return }
        if journalOwner != userID {
            journalGeneration += 1; journalOwner = userID
            pending = nil; candidates = []; candidatesLoaded = false
            journalReady = false; journalUnavailable = false; journalLoading = false; error = nil
        }
        guard !journalLoading else { return }
        journalGeneration += 1
        let revision = journalGeneration
        journalLoading = true; journalReady = false
        #if DEBUG && targetEnvironment(simulator)
        if UITestFixtures.enabled, UITestFixtures.scenario == "contribution-journal-loading" {
            try? await Task.sleep(for: .seconds(7))
        }
        #endif
        defer { if revision == journalGeneration { journalLoading = false } }
        do {
            let saved = try await service.pending(userID: userID, kind: kind, festivalID: festivalID)
            guard !Task.isCancelled, revision == journalGeneration, journalOwner == userID else { return }
            pending = saved; journalUnavailable = false; journalReady = true
        } catch {
            guard !Task.isCancelled, revision == journalGeneration, journalOwner == userID else { return }
            pending = nil; journalUnavailable = true; self.error = error.localizedDescription
        }
    }
    func submit(body: Data = Data(), uploads: [FestivalUpload] = [], userID: String) async -> Bool {
        guard !isWorking, isReady(userID: userID) else { return false }
        // A fresh form must never silently send a previous durable receipt.
        if pending != nil && (!body.isEmpty || !uploads.isEmpty) {
            error = "Resolve the saved submission before sending a new proposal."
            return false
        }
        guard pending != nil || !body.isEmpty else { return false }
        isWorking = true; error = nil
        defer { isWorking = false }
        do {
            try await service.submit(body: body, uploads: uploads, userID: userID, kind: kind, festivalID: festivalID, tokenProvider: tokenProvider)
            pending = nil; candidates = []; candidatesLoaded = false
            return true
        } catch {
            self.error = error.localizedDescription
            journalReady = false
            await refreshJournal(userID: userID)
            return false
        }
    }
    func findCandidates(userID: String) async {
        guard !isWorking, isReady(userID: userID), pending?.uncertainCreate == true else { return }
        isWorking = true; error = nil; candidates = []; candidatesLoaded = false
        defer { isWorking = false }
        do {
            let result = try await service.recoveryCandidates(userID: userID, tokenProvider: tokenProvider)
            guard !Task.isCancelled, journalOwner == userID else { return }
            candidates = result; candidatesLoaded = true
        }
        catch { if !Task.isCancelled && journalOwner == userID { self.error = error.localizedDescription } }
    }
    func recover(_ candidate: FestivalSubmission, userID: String) async -> Bool {
        guard !isWorking, isReady(userID: userID), candidatesLoaded, candidates.contains(where: { $0.id == candidate.id }) else { return false }
        isWorking = true; error = nil
        do {
            try await service.recover(candidate, userID: userID, tokenProvider: tokenProvider)
            journalReady = false
            await refreshJournal(userID: userID)
            isWorking = false
            return await submit(userID: userID)
        } catch { self.error = error.localizedDescription; isWorking = false; return false }
    }
    func discard(userID: String) async {
        guard !isWorking, !journalLoading, journalOwner == userID, journalReady || journalUnavailable else { return }
        isWorking = true
        defer { isWorking = false }
        do { try await service.discard(userID: userID, kind: kind, festivalID: festivalID); pending = nil; error = nil; candidates = []; candidatesLoaded = false; journalUnavailable = false; journalReady = true }
        catch { self.error = error.localizedDescription }
    }
}
