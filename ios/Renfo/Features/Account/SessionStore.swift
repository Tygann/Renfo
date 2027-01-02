import AuthenticationServices
import SwiftUI
import Supabase

@MainActor
final class SessionStore: ObservableObject {
    @Published private(set) var isSignedIn = false
    @Published private(set) var userID: String?
    @Published private(set) var userEmail: String?
    @Published private(set) var userName: String?
    @Published private(set) var userRole: String?
    @Published private(set) var avatarURL: URL?
    @Published private(set) var isLoading = false
    @Published private(set) var profileReady = false
    @Published var accountErrorMessage: String?
    @Published private(set) var accountNotice: String?
    @Published private(set) var pendingEmail: String?

    private let authService: AuthService
    private let profileService: ProfileService
    private var sessionRevision = 0
    private var accountGeneration = 0
    private var operationBusy = false

    init(authService: AuthService = .shared, profileService: ProfileService = .shared) {
        self.authService = authService
        self.profileService = profileService
        authService.observeAuthState { [weak self] session in
            await self?.applySession(session)
        }
        Task { await refreshSession() }
    }

    func dismissAccountNotice() {
        accountNotice = nil
    }

    func refreshSession() async {
        let revision = sessionRevision
        let session = await authService.currentSession()
        guard revision == sessionRevision else { return }
        await applySession(session)
    }

    func reloadAccount() async {
        guard !operationBusy, let id = userID else { return }
        let generation = accountGeneration
        do {
            let session = try await authService.refreshSession()
            guard userID == id, accountGeneration == generation else { return }
            await applySession(session)
        } catch {
            guard userID == id, accountGeneration == generation else { return }
            accountErrorMessage = error.localizedDescription
        }
    }

    func signInWithApple(result: Result<ASAuthorization, Error>) {
        guard case .success(let authorization) = result,
              let credential = authorization.credential as? ASAuthorizationAppleIDCredential,
              let tokenData = credential.identityToken,
              let idToken = String(data: tokenData, encoding: .utf8) else {
            if case .failure(let error) = result,
               (error as NSError).code != ASAuthorizationError.canceled.rawValue {
                accountErrorMessage = error.localizedDescription
            }
            return
        }
        Task {
            guard !operationBusy else { return }
            operationBusy = true
            isLoading = true
            defer { operationBusy = false; isLoading = false }
            do {
                let session = try await authService.signInWithApple(idToken: idToken)
                await applySession(session, forceProfile: true)
            } catch {
                accountErrorMessage = error.localizedDescription
            }
        }
    }

    func signIn(email: String, password: String) async throws {
        guard !operationBusy else { throw APIError.http(statusCode: 409, message: "Wait for the current account action to finish.") }
        operationBusy = true
        isLoading = true
        defer { operationBusy = false; isLoading = false }
        let session = try await authService.signIn(email: email, password: password)
        await applySession(session, forceProfile: true)
    }

    func signOut() {
        Task {
            guard !operationBusy else { return }
            operationBusy = true
            isLoading = true
            defer { operationBusy = false; isLoading = false }
            do {
                await SocialNotificationRegistration.shared.disableBeforeSignOut(owner:userID)
                try await authService.signOut()
                clearSession()
            } catch {
                accountErrorMessage = error.localizedDescription
            }
        }
    }

    // These writes are independent. Report completed steps if a later step fails.
    func saveAccount(username: String, email: String, password: String) async throws {
        let context = try await beginAccountOperation()
        defer { operationBusy = false; isLoading = false }
        var saved: [String] = []
        accountNotice = nil
        do {
            if username != userName {
                let profile = try await profileService.updateUsername(username, accessToken: context.token)
                try requireCurrentAccount(context)
                applyProfile(profile)
                saved.append("Username saved.")
            }
            if !password.isEmpty {
                try requireCurrentAccount(context)
                try await authService.updateCurrentPassword(password, expectedUserID: context.id)
                try requireCurrentAccount(context)
                saved.append("Password saved.")
            }
            if email.trimmingCharacters(in: .whitespacesAndNewlines).lowercased() != userEmail?.lowercased() {
                try requireCurrentAccount(context)
                try await authService.updateCurrentEmail(email, expectedUserID: context.id)
                try requireCurrentAccount(context)
                saved.append("Email change requested. Follow the confirmation links sent to your current and new inboxes.")
            }
            accountNotice = saved.isEmpty ? nil : saved.joined(separator: " ")
        } catch {
            // Clear plaintext password fields even when a later operation failed.
            if userID == context.id && accountGeneration == context.generation {
                accountNotice = saved.isEmpty ? nil : saved.joined(separator: " ")
            }
            throw APIError.http(statusCode: 400, message: (saved + [error.localizedDescription]).joined(separator: " "))
        }
    }

    func updateAvatar(_ png: Data?) async throws {
        let context = try await beginAccountOperation()
        defer { operationBusy = false; isLoading = false }
        let profile = try await profileService.updateAvatar(png, accessToken: context.token)
        try requireCurrentAccount(context)
        applyProfile(profile)
    }

    func deleteUserAccount() async {
        do {
            let context = try await beginAccountOperation(requireProfile: false)
            defer { operationBusy = false; isLoading = false }
            await SocialNotificationRegistration.shared.disableBeforeSignOut(owner:context.id)
            try await authService.deleteCurrentUserAccount()
            if userID == context.id { clearSession() }
        } catch {
            accountErrorMessage = error.localizedDescription
        }
    }

    func currentAccessToken() async -> String? {
        await authService.currentAccessToken()
    }

    private struct AccountContext {
        let id: String
        let generation: Int
        let token: String
    }

    private func beginAccountOperation(requireProfile: Bool = true) async throws -> AccountContext {
        guard !operationBusy, (!requireProfile || profileReady), let id = userID else { throw APIError.missingAuthToken }
        operationBusy = true
        isLoading = true
        sessionRevision += 1 // Invalidate any older profile read.
        let generation = accountGeneration
        guard let session = await authService.currentSession(), !session.isExpired,
              session.user.id.uuidString == id, userID == id, accountGeneration == generation else {
            operationBusy = false
            isLoading = false
            throw APIError.missingAuthToken
        }
        return AccountContext(id: id, generation: generation, token: session.accessToken)
    }

    private func requireCurrentAccount(_ context: AccountContext) throws {
        guard userID == context.id, accountGeneration == context.generation else { throw APIError.missingAuthToken }
    }

    private func applySession(_ session: Session?, forceProfile: Bool = false) async {
        guard let session else {
            SocialNotificationRegistration.shared.accountChanged(to:nil)
            sessionRevision += 1
            clearSession()
            if !operationBusy { isLoading = false }
            return
        }
        let id = session.user.id.uuidString
        SocialNotificationRegistration.shared.accountChanged(to:id)
        let changedAccount = userID != id
        if changedAccount { clearSession() }
        userID = id
        if changedAccount {Task{await GuildEventReminder.cancelOtherOwners(id)}}
        userEmail = session.user.email
        pendingEmail = session.user.newEmail
        isSignedIn = true
        // Credential updates emit auth events. Do not reload an older profile
        // while an account save is in flight, or discard its confirmation notice.
        guard !operationBusy || changedAccount || forceProfile else { return }
        // An ignored same-account event must not invalidate the profile load
        // started by sign-in. Only a replacement load (or sign-out) supersedes it.
        sessionRevision += 1
        let revision = sessionRevision
        // Supabase can emit an expired stored session before refreshing it.
        // Preserve the account display offline, but wait for a valid session
        // before initializing the profile with an authenticated API request.
        guard !session.isExpired else {
            if !operationBusy { isLoading = false }
            return
        }
        isLoading = true
        do {
            let profile = try await profileService.initialize(accessToken: session.accessToken)
            guard sessionRevision == revision, userID == id else { return }
            applyProfile(profile)
        } catch {
            guard sessionRevision == revision, userID == id else { return }
            accountErrorMessage = "Signed in, but your profile could not load. \(error.localizedDescription)"
        }
        if sessionRevision == revision && !operationBusy { isLoading = false }
    }

    private func applyProfile(_ profile: UserData) {
        guard profile.id.caseInsensitiveCompare(userID ?? "") == .orderedSame else { return }
        userName = profile.username
        userRole = profile.role
        avatarURL = profile.resolvedAvatarURL
        profileReady = true
        // Supabase Auth owns the confirmed email; profile email may lag it.
    }

    private func clearSession() {
        if let previous=userID {Task{await GuildEventReminder.cancelOwner(previous)}}
        accountGeneration += 1
        isSignedIn = false
        userID = nil
        userEmail = nil
        userName = nil
        userRole = nil
        avatarURL = nil
        profileReady = false
        accountNotice = nil
        pendingEmail = nil
        accountErrorMessage = nil
    }
}
