import AuthenticationServices
import PhotosUI
import SwiftUI

// Account owns only the currently signed-in owner's navigation snapshots.
// Child updates must not invalidate the Account Form or its scroll identity.
@MainActor
private final class AccountSocialStores: ObservableObject {
    let friends = FriendsScreenStore()
    let guilds = GuildScreenStore()
}

struct AccountView: View {
    @EnvironmentObject private var sessionStore: SessionStore
    @EnvironmentObject private var badgeStore: FestivalBadgeStore
    @EnvironmentObject private var dataManager: DataManager
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.scenePhase) private var scenePhase
    @StateObject private var social = AccountSocialStores()
    @State private var pilotOwner: String?
    @State private var ownGuildBadge: GuildBadgeValue?
    @State private var guildBadgeOwner: String?
    @State private var guildBadgeRevision = UUID()
    @State private var selectedBadge: EarnedFestivalBadge?
    @State private var showDeleteAlert = false
    @State private var isEditing = false
    @State private var newUsername = ""
    @State private var newEmail = ""
    @State private var newPassword = ""
    @State private var confirmPassword = ""
    @State private var signInEmail = ""
    @State private var signInPassword = ""
    @State private var selectedPhoto: PhotosPickerItem?
    @State private var cropSelection: AvatarCropSelection?
    @State private var loadingPhoto = false
    @State private var bannerMessage: String?
    @FocusState private var signInFocus: SignInField?
    @FocusState private var editFocus: EditField?
    @Environment(\.dynamicTypeSize) private var typeSize

    private enum EditField: Hashable { case username, email, password, confirmation }
    private enum SignInField: Hashable { case email, password }
    private var canSignIn: Bool {
        !busy && !signInEmail.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && !signInPassword.isEmpty
    }

    private var busy: Bool { sessionStore.isLoading || loadingPhoto }

    var body: some View {
        Form {
            headerSection
            if let email = sessionStore.pendingEmail, !email.isEmpty {
                Section { Text("Email change pending: \(email). Follow the confirmation links in your inboxes.").foregroundStyle(.secondary) }
            }
            if sessionStore.isSignedIn && !sessionStore.profileReady && !sessionStore.isLoading {
                Section {
                    Text("Your account profile is unavailable.")
                    Button("Retry") { Task { await sessionStore.refreshSession() } }
                        .disabled(busy)
                }
            }
            if isEditing {
                editSection
            } else {
                if sessionStore.isSignedIn {
                    Section("Festival Badges") {
                        EarnedFestivalBadgeGallery { selectedBadge = $0 }
                            .listRowSeparator(.hidden)
                    }
                }
                if sessionStore.isSignedIn {
                    Section {
                        NavigationLink { GuildsView(store: social.guilds) } label: { Label("Guilds", systemImage: "shield") }
                            .accessibilityIdentifier("account.guilds")
                        NavigationLink { GuildProfileSettingsView(store: social.guilds) } label: { Label("Guild Badge", systemImage: "person.crop.circle.badge.checkmark") }
                            .accessibilityIdentifier("account.guild-badge")
                    }
                }
                if sessionStore.isSignedIn && pilotOwner == sessionStore.userID && pilotOwner != nil {
                    Section {
                        NavigationLink { FriendsView(store: social.friends) } label: { Label("Friends", systemImage: "person.2") }
                            .accessibilityIdentifier("account.friends")
                        NavigationLink { FriendDiscoverySettingsView() } label: { Label("Friend Discovery", systemImage: "magnifyingglass") }
                            .accessibilityIdentifier("account.friend-discovery")
                    }
                }
                authenticationSection
                if sessionStore.isSignedIn {
                    Section {
                        Button("Delete Account", role: .destructive) { showDeleteAlert = true }
                            .frame(maxWidth: .infinity).disabled(busy)
                    }
                }
            }
        }
        .task(id: "\(sessionStore.userID ?? ""):\(scenePhase == .background)") {
            guard scenePhase != .background, let owner = sessionStore.userID else { return }
            // Preload only once per owner/scope; the destination joins the
            // same read if the user taps before the response arrives.
            await social.guilds.preload(owner)
        }
        .task(id: "\(sessionStore.userID ?? ""):\(scenePhase == .background)") {
            guard scenePhase != .background, let owner = sessionStore.userID else { return }
            do {
                let response = try await FriendsService.execute(FriendCommand(op: "availability"), owner: owner)
                guard !Task.isCancelled, sessionStore.userID == owner, scenePhase != .background else { return }
                // Never hide the same-owner rows while checking availability.
                // An authoritative denial immediately invalidates the roster.
                if response.enabled == true {
                    pilotOwner = owner
                    social.friends.confirmAvailability(owner, enabled: true)
                    await social.friends.preload(owner)
                } else {
                    pilotOwner = nil
                    social.friends.confirmAvailability(owner, enabled: false)
                }
            } catch {
                guard !Task.isCancelled, sessionStore.userID == owner, scenePhase != .background else { return }
                if let apiError = error as? APIError {
                    switch apiError {
                    case .http(401, _), .http(403, _), .missingAuthToken:
                        pilotOwner = nil
                        social.friends.confirmAvailability(owner, enabled: false)
                    default: break
                    }
                }
            }
        }
        .onAppear { guildBadgeRevision = UUID() }
        .task(id:"\(sessionStore.userID ?? ""):\(scenePhase == .background):\(guildBadgeRevision)") {
            guard scenePhase != .background, let owner=sessionStore.userID else{return}
            do {
                let response=try await GuildsService.execute(GuildCommand(op:"own_badge"),owner:owner)
                guard !Task.isCancelled,sessionStore.userID==owner,scenePhase != .background else{return}
                ownGuildBadge=response.badge;guildBadgeOwner=owner
            } catch {
                guard !Task.isCancelled,sessionStore.userID==owner,scenePhase != .background else{return}
                if let apiError=error as? APIError {
                    switch apiError {
                    case .http(401, _), .http(403, _), .missingAuthToken:
                        ownGuildBadge=nil;guildBadgeOwner=nil
                    default: break
                    }
                }
            }
        }
        .scrollDismissesKeyboard(.interactively)
        .safeAreaBar(edge: .bottom, spacing: 0) {
            if signInFocus != nil || editFocus != nil {
                HStack {
                    Spacer()
                    Button { signInFocus = nil; editFocus = nil } label: {
                        Text("Done").frame(minWidth: 44, minHeight: 44)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.borderless)
                    .accessibilityIdentifier("account.keyboard-done")
                }
                .padding(.horizontal)
            }
        }
        .overlay {
            if let bannerMessage {
                AlertOverlay(message: bannerMessage)
                    .allowsHitTesting(false)
            }
        }
        .onChange(of: sessionStore.accountNotice, initial: true) { _, notice in
            guard let notice else { return }
            withAnimation { bannerMessage = notice }
            sessionStore.dismissAccountNotice()
        }
        .task(id: bannerMessage) {
            guard bannerMessage != nil else { return }
            do { try await Task.sleep(for: .seconds(1.5)) }
            catch { return }
            withAnimation { bannerMessage = nil }
        }
        .navigationTitle(isEditing ? "Edit Account" : "Account")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if sessionStore.isSignedIn {
                ToolbarItem(placement: .primaryAction) {
                    Button(isEditing ? "Cancel" : "Edit") {
                        if isEditing { endEditing() }
                        else {
                            newUsername = sessionStore.userName ?? ""
                            newEmail = sessionStore.userEmail ?? ""
                            clearPasswords()
                            isEditing = true
                        }
                    }
                    .disabled(busy || !sessionStore.profileReady)
                }
            }
        }
        .alert("Account Error", isPresented: Binding(
            get: { sessionStore.accountErrorMessage != nil },
            set: { if !$0 { sessionStore.accountErrorMessage = nil } }
        )) {
            Button("OK", role: .cancel) { sessionStore.accountErrorMessage = nil }
        } message: { Text(sessionStore.accountErrorMessage ?? "Please try again.") }
        .confirmationDialog("Delete Account", isPresented: $showDeleteAlert, titleVisibility: .visible) {
            Button("Delete Account", role: .destructive) { Task { await sessionStore.deleteUserAccount() } }
        } message: { Text("Deleting this account will remove its data from Renfo.") }
        .sheet(item: $cropSelection) { selection in
            AvatarCropView(selection: selection).environmentObject(sessionStore)
        }
        .task(id: selectedPhoto) { await loadSelectedPhoto() }
        .navigationDestination(item: $selectedBadge) { badge in
            FestivalBadgeDetailView(festival: EarnedFestivalBadgeGallery.festival(badge, festivals: dataManager.festivals), badge: badge)
        }
        .refreshable {
            await sessionStore.reloadAccount()
            await badgeStore.load()
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active { Task { await sessionStore.reloadAccount() } }
            else if phase == .background {
                pilotOwner = nil; ownGuildBadge = nil; guildBadgeOwner = nil
                social.friends.reset(); social.guilds.suspend()
            }
        }
        .onChange(of: sessionStore.userID) { _, owner in
            pilotOwner = nil; ownGuildBadge = nil; guildBadgeOwner = nil
            social.friends.prepareOwner(owner); social.guilds.invalidateOwner(owner)
            selectedBadge = nil
            endEditing()
            signInEmail = ""
            selectedPhoto = nil
            cropSelection = nil
            showDeleteAlert = false
            bannerMessage = nil
            signInFocus = nil
        }
        .onDisappear { clearPasswords(); bannerMessage = nil }
    }

    @ViewBuilder private func avatarPicker(photoTitle: String) -> some View {
        #if DEBUG && targetEnvironment(simulator)
        if UITestFixtures.enabled, UITestFixtures.scenario == "account-avatar" {
            Button { cropSelection = AvatarCropSelection(image: UITestFixtures.cropImage, ownerID: sessionStore.userID!) } label: { avatarEditIcon }
                .buttonStyle(.glass).buttonBorderShape(.circle).controlSize(.mini)
                .frame(minWidth: 44, minHeight: 44, alignment: .bottomTrailing)
                .offset(x: 5, y: -1).accessibilityLabel(photoTitle).disabled(busy)
        } else { nativeAvatarPicker(photoTitle: photoTitle) }
        #else
        nativeAvatarPicker(photoTitle: photoTitle)
        #endif
    }
    private var avatarEditIcon: some View {
        Image(systemName: "pencil").font(.system(size: 16, weight: .regular)).foregroundStyle(.primary)
            .frame(width: 20, height: 20)
    }
    private func nativeAvatarPicker(photoTitle: String) -> some View {
        PhotosPicker(selection: $selectedPhoto, matching: .images) { avatarEditIcon }
            .buttonStyle(.glass).buttonBorderShape(.circle).controlSize(.mini)
            .frame(minWidth: 44, minHeight: 44, alignment: .bottomTrailing)
            .offset(x: 5, y: -1).accessibilityLabel(photoTitle).disabled(busy)
    }

    private var headerSection: some View {
        let photoTitle = sessionStore.avatarURL == nil ? "Add Photo" : "Change Photo"
        return Section {
            VStack(spacing: 12) {
                avatar
                    .frame(width: 100, height: 100)
                    .clipShape(Circle())
                    .accessibilityLabel("Account photo")
                    .overlay(alignment: .bottomTrailing) {
                        if isEditing {
                            avatarPicker(photoTitle: photoTitle)
                        }
                    }
                if isEditing {
                    if sessionStore.avatarURL != nil {
                        Button("Remove Photo", role: .destructive) {
                            Task {
                                do { try await sessionStore.updateAvatar(nil) }
                                catch { sessionStore.accountErrorMessage = error.localizedDescription }
                            }
                        }
                        .buttonStyle(.borderless)
                        .disabled(busy)
                    }
                } else {
                    let layout = typeSize.isAccessibilitySize
                        ? AnyLayout(VStackLayout(spacing: 8)) : AnyLayout(HStackLayout())
                    layout {
                        Text(sessionStore.isSignedIn ? sessionStore.userName ?? "User" : "Guest")
                            .font(.title.bold()).fontDesign(.rounded)

                    }
                    if guildBadgeOwner==sessionStore.userID,let badge=ownGuildBadge { GuildBadgeView(badge:badge) }
                    if let email = sessionStore.userEmail { Text(email).foregroundStyle(.secondary).multilineTextAlignment(.center) }
                }
                if busy { ProgressView() }
            }
            .frame(maxWidth: .infinity)
            .padding(.vertical, 8)
        }
        .listRowBackground(Color.clear)
    }

    @ViewBuilder private var avatar: some View {
        if let url = sessionStore.avatarURL {
            AsyncImage(url: url) { phase in
                if let image = phase.image { image.resizable().scaledToFill() }
                else { avatarPlaceholder }
            }
        } else { avatarPlaceholder }
    }

    private var avatarPlaceholder: some View {
        Circle().fill(.quaternary).overlay {
            if let name = sessionStore.userName, !name.isEmpty {
                Text(name.split(separator: " ").prefix(2).compactMap { $0.first }.map(String.init).joined().uppercased())
                    .font(.largeTitle.bold()).foregroundStyle(.secondary)
            } else {
                Image(systemName: "person.fill").font(.system(size: 48)).foregroundStyle(.secondary)
            }
        }
    }

    private var editSection: some View {
        Group {
            Section {
                LabeledInputRow("Username") {
                    TextField("Username", text: $newUsername)
                        .textContentType(.username).textInputAutocapitalization(.never).autocorrectionDisabled()
                        .focused($editFocus, equals: .username).submitLabel(.next)
                        .onSubmit { editFocus = .email }
                }
                LabeledInputRow("Email") {
                    TextField("Email address", text: $newEmail, axis: typeSize.isAccessibilitySize ? .vertical : .horizontal)
                        .lineLimit(1...3).textContentType(.emailAddress)
                        .keyboardType(.emailAddress).textInputAutocapitalization(.never).autocorrectionDisabled()
                        .focused($editFocus, equals: .email).submitLabel(.next)
                        .onSubmit { editFocus = .password }
                }
            }
            Section {
                LabeledInputRow("New Password") {
                    SecureField("Optional", text: $newPassword).textContentType(.newPassword)
                        .focused($editFocus, equals: .password).submitLabel(.next)
                        .onSubmit { editFocus = .confirmation }
                }
                LabeledInputRow("Confirm Password") {
                    SecureField("Re-enter password", text: $confirmPassword).textContentType(.newPassword)
                        .focused($editFocus, equals: .confirmation).submitLabel(.done)
                        .onSubmit { editFocus = nil }
                }
            } header: { Text("Password") }
              footer: { Text("Leave blank to keep your current password. A password also lets you sign in on the web.") }
            Section {
                Button("Save") { Task { await saveAccount() } }
                    .frame(maxWidth: .infinity)
                    .disabled(busy || newUsername.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || newEmail.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty)
            }
        }
        .disabled(busy)
    }

    private var authenticationSection: some View {
        Group {
            if sessionStore.isSignedIn {
                Section {
                    Button("Sign Out") { sessionStore.signOut() }
                        .frame(maxWidth: .infinity).disabled(busy)
                }
            } else {
                Section("Sign In") {
                    LabeledInputRow("Email") {
                        TextField("Email address", text: $signInEmail, axis: typeSize.isAccessibilitySize ? .vertical : .horizontal)
                            .lineLimit(1...3).accessibilityIdentifier("account.sign-in-email")
                            .textContentType(.username)
                            .keyboardType(.emailAddress)
                            .textInputAutocapitalization(.never)
                            .autocorrectionDisabled()
                            .focused($signInFocus, equals: .email)
                            .submitLabel(.next)
                            .onSubmit { signInFocus = .password }
                    }
                    LabeledInputRow("Password") {
                        SecureField("Required", text: $signInPassword)
                            .accessibilityIdentifier("account.sign-in-password")
                            .textContentType(.password)
                            .focused($signInFocus, equals: .password)
                            .submitLabel(.go)
                            .onSubmit {
                                if canSignIn { Task { await signIn() } }
                            }
                    }
                }
                .disabled(busy)
                Section {
                    Button("Sign In") { Task { await signIn() } }
                        .accessibilityIdentifier("account.sign-in")
                        .frame(maxWidth: .infinity)
                        .disabled(!canSignIn)
                }
                Section {
                    SignInWithAppleButton { request in
                        request.requestedScopes = [.fullName, .email]
                    } onCompletion: { result in sessionStore.signInWithApple(result: result) }
                    .signInWithAppleButtonStyle(colorScheme == .dark ? .white : .black)
                    .frame(height: 45).disabled(busy)
                }
                .listRowBackground(Color.clear)
            }
        }
    }

    private func saveAccount() async {
        editFocus = nil
        guard newPassword == confirmPassword else {
            sessionStore.accountErrorMessage = "Passwords do not match."
            return
        }
        let owner = sessionStore.userID
        // Snapshot fields: auth refreshes and account switches may update this view.
        let username = newUsername.trimmingCharacters(in: .whitespacesAndNewlines)
        let email = newEmail.trimmingCharacters(in: .whitespacesAndNewlines)
        let password = newPassword
        do {
            try await sessionStore.saveAccount(username: username, email: email, password: password)
            if sessionStore.userID == owner { endEditing() }
        } catch {
            if sessionStore.userID == owner {
                clearPasswords()
                sessionStore.accountErrorMessage = error.localizedDescription
            }
        }
    }

    private func signIn() async {
        guard canSignIn else { return }
        signInFocus = nil
        let email = signInEmail
        let password = signInPassword
        defer { signInPassword = "" }
        do { try await sessionStore.signIn(email: email, password: password) }
        catch { sessionStore.accountErrorMessage = error.localizedDescription }
    }

    private func loadSelectedPhoto() async {
        guard let selectedPhoto, let owner = sessionStore.userID else { return }
        loadingPhoto = true
        defer { loadingPhoto = false }
        do {
            guard let data = try await selectedPhoto.loadTransferable(type: Data.self) else { throw APIError.invalidResponse }
            let image = try AvatarImageService.image(from: data)
            guard !Task.isCancelled, sessionStore.userID == owner else { return }
            cropSelection = AvatarCropSelection(image: image, ownerID: owner)
            self.selectedPhoto = nil
        } catch {
            guard !Task.isCancelled, sessionStore.userID == owner else { return }
            sessionStore.accountErrorMessage = error.localizedDescription
            self.selectedPhoto = nil
        }
    }

    private func clearPasswords() { newPassword = ""; confirmPassword = ""; signInPassword = "" }
    private func endEditing() { editFocus = nil; isEditing = false; newUsername = ""; newEmail = ""; clearPasswords() }
}

#Preview {
    NavigationStack { AccountView().environmentObject(SessionStore()).environmentObject(FestivalBadgeStore()).environmentObject(DataManager()) }
}
