import Foundation

@main
struct SessionStoreRaceTests {
    @MainActor static func main() async {
        do { try await run() }
        catch { print("FAIL: \(error)"); exit(1) }
    }

    @MainActor static func run() async throws {
        let configuration = URLSessionConfiguration.ephemeral
        configuration.protocolClasses = [AccountStubProtocol.self]
        let service = ProfileService(client: APIClient(session: URLSession(configuration: configuration)), baseURL: URL(string: "https://example.test")!)
        let profile = """
        {"id":"11111111-1111-4111-8111-111111111111","username":"Test User","role":"admin","avatar_url":"/api/avatars/11111111-1111-4111-8111-111111111111?v=test"}
        """
        let auth = AuthService()
        let store = SessionStore(authService: auth, profileService: service)
        // Drain the initial signed-out restoration before starting a sign-in.
        try await Task.sleep(for: .milliseconds(30))
        AccountStubProtocol.reset(body: profile)
        AccountStubProtocol.onRequest = {
            Task { @MainActor in await auth.emitCurrentSession() }
        }
        try await store.signIn(email: "test@example.com", password: "test-password")
        try expect(store.isSignedIn && store.profileReady, "Same-user auth event discarded the successful sign-in profile")
        try expect(store.userName == "Test User" && store.userRole == "admin" && store.avatarURL != nil, "Profile fields were not restored")
        try expect(!store.isLoading && store.accountErrorMessage == nil, "Sign-in left a false error/loading state")
        try expect(AccountStubProtocol.captured().count == 1, "Sign-in needed a replacement profile request")
        print("PASS: same-user auth event during sign-in preserves the profile response")

        let signOutAuth = AuthService()
        let signOutStore = SessionStore(authService: signOutAuth, profileService: service)
        try await Task.sleep(for: .milliseconds(30))
        AccountStubProtocol.reset(body: profile)
        AccountStubProtocol.onRequest = {
            Task { @MainActor in try? await signOutAuth.signOut() }
        }
        try await signOutStore.signIn(email: "test@example.com", password: "test-password")
        try expect(!signOutStore.isSignedIn && !signOutStore.profileReady, "Late profile response undid sign-out")
        try expect(signOutStore.userID == nil && signOutStore.userName == nil && signOutStore.avatarURL == nil, "Late profile response exposed signed-out account data")
        for _ in 0..<20 where GuildEventReminder.cancelledOwners.isEmpty {await Task.yield()}
        try expect(GuildEventReminder.cancelledOwners.contains("11111111-1111-4111-8111-111111111111"), "Sign-out must invalidate account-scoped event reminders")
        print("PASS: sign-out still invalidates an in-flight profile response and account reminders")
        AccountStubProtocol.reset(body: profile)
        let expiredAuth = AuthService()
        expiredAuth.session = Session(user: .init(id: UUID(uuidString: "11111111-1111-4111-8111-111111111111")!, email: "test@example.com"), accessToken: "expired-test-token", isExpired: true)
        let expiredStore = SessionStore(authService: expiredAuth, profileService: service)
        try await Task.sleep(for: .milliseconds(30))
        await expiredAuth.emitCurrentSession()
        try expect(expiredStore.isSignedIn && !expiredStore.profileReady && !expiredStore.isLoading, "Expired initial session lost the offline account display or initialized its profile")
        try expect(AccountStubProtocol.captured().isEmpty, "Expired initial session sent an authenticated profile request")
        do {
            try await expiredStore.updateAvatar(nil)
            throw APIError.invalidResponse
        } catch APIError.missingAuthToken {} catch { throw error }
        try expect(AccountStubProtocol.captured().isEmpty, "Expired session allowed an account mutation")
        print("PASS: expired stored session preserves account display without profile requests or account writes")
        expiredAuth.session = Session(user: expiredAuth.session!.user, accessToken: "refreshed-test-token")
        await expiredAuth.emitCurrentSession()
        try expect(expiredStore.profileReady && expiredStore.userName == "Test User", "Refreshed session failed to initialize the profile")
        try expect(AccountStubProtocol.captured().count == 1, "Token refresh should initialize the profile once")
        print("PASS: refreshed session restores the account profile")
        AccountStubProtocol.reset(body: profile)
        expiredAuth.session!.isExpired = true
        await expiredAuth.emitCurrentSession()
        do {
            try await expiredStore.updateAvatar(nil)
            throw APIError.invalidResponse
        } catch APIError.missingAuthToken {} catch { throw error }
        try expect(AccountStubProtocol.captured().isEmpty && !expiredStore.isLoading, "Previously loaded profile allowed an account write with an expired token")
        print("PASS: cached profile does not authorize account writes after token expiry")
        let registration = SocialNotificationRegistration.shared
        let activeID = "11111111-1111-4111-8111-111111111111"
        let otherID = "22222222-2222-4222-8222-222222222222"
        let lifecycleAuth = AuthService()
        let lifecycleStore = SessionStore(authService: lifecycleAuth, profileService: service)
        try await Task.sleep(for: .milliseconds(30))
        AccountStubProtocol.reset(body: profile)
        registration.resetTrace()
        try await lifecycleStore.signIn(email: "test@example.com", password: "test-password")
        try expect(registration.owner == activeID, "Notification registration must receive the restored account owner")
        lifecycleAuth.session = Session(user: .init(id: UUID(uuidString: otherID)!, email: "other@example.test"), accessToken: "fixture-other")
        await lifecycleAuth.emitCurrentSession()
        try expect(registration.owner == otherID, "Notification registration did not switch to the current account owner")
        registration.resetTrace()
        lifecycleStore.signOut()
        for _ in 0..<100 where lifecycleStore.isSignedIn { try await Task.sleep(for: .milliseconds(5)) }
        try expect(!lifecycleStore.isSignedIn && registration.owner == nil, "Explicit sign-out did not clear notification account ownership")
        try expect(registration.calls == ["disable:" + otherID, "disabled:" + otherID, "auth-sign-out:" + otherID, "account:nil"], "Notification disable must finish before auth sign-out for the current owner")
        AccountStubProtocol.reset(body: profile)
        try await lifecycleStore.signIn(email: "test@example.com", password: "test-password")
        registration.resetTrace()
        await lifecycleStore.deleteUserAccount()
        try expect(!lifecycleStore.isSignedIn && registration.owner == nil, "Explicit account deletion did not clear notification ownership")
        try expect(registration.calls == ["disable:" + activeID, "disabled:" + activeID, "auth-delete:" + activeID, "auth-sign-out:" + activeID, "account:nil"], "Notification disable must finish before account deletion")
        print("PASS: account switch, sign-out and deletion preserve notification owner and awaited revoke ordering")
        print("6 session race checks passed")
    }
}
