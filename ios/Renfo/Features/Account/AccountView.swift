import AuthenticationServices
import PhotosUI
import SwiftUI

// A single native path is shared by Settings' Account destination and by
// Account sheets. A guild entry appends exactly one native destination:
// the Guild destination resolves primary eligibility after the native push.
struct AccountNavigationStack<Root: View>: View {
    @State private var path = NavigationPath()
    @StateObject private var social = AccountSocialStores()
    @EnvironmentObject private var sessionStore:SessionStore
    @ViewBuilder let root: () -> Root
    var body: some View {
        NavigationStack(path:$path) { root() }
            .environment(\.accountNavigationPath,$path)
            .environment(\.accountSocialStores,social)
            // The stack can resolve two destinations before Account's
            // StateObject is mounted. Own the private stores at this stable
            // host, and invalidate even when Account is not on screen.
            .onChange(of:sessionStore.userID) { _,owner in
                social.friends.prepareOwner(owner)
                social.guilds.invalidateOwner(owner)
                social.discovery.reset(owner)
            }
            #if DEBUG && targetEnvironment(simulator)
            .onChange(of:path.count,initial:true) { _,depth in UITestFixtures.recordAccountPathDepth(depth) }
            #endif
    }
}
private struct AccountSocialStoresKey:EnvironmentKey {
    static let defaultValue:AccountSocialStores?=nil
}
private extension EnvironmentValues {
    var accountSocialStores:AccountSocialStores? {
        get {self[AccountSocialStoresKey.self]}
        set {self[AccountSocialStoresKey.self]=newValue}
    }
}
private struct AccountNavigationPathKey: EnvironmentKey {
    static let defaultValue: Binding<NavigationPath>? = nil
}
extension EnvironmentValues {
    var accountNavigationPath: Binding<NavigationPath>? {
        get { self[AccountNavigationPathKey.self] }
        set { self[AccountNavigationPathKey.self] = newValue }
    }
}
enum SettingsAccountRoute: Hashable { case account }
struct AccountGuildListRoute: Hashable {
    let owner: String
    let depth: Int
}

// Account owns only the currently signed-in owner's navigation snapshots.
// Child updates must not invalidate the Account Form or its scroll identity.
@MainActor
private final class AccountSocialStores: ObservableObject {
    let friends = FriendsScreenStore()
    let guilds = GuildScreenStore()
    let discovery = FriendDiscoveryStore()
}

// Native Account rows use the same stock icon tile as Settings and Guilds.
private struct AccountSettingsLabel: View {
    let title: LocalizedStringKey
    let symbol: String
    let tint: Color
    var body: some View {
        Label { Text(title) } icon: { SettingsRowIcon(systemImage: symbol, tint: tint) }
    }
}

private struct AccountPrivacySection: View {
    @EnvironmentObject private var sessionStore: SessionStore
    @Environment(\.scenePhase) private var scenePhase
    @ObservedObject var discovery: FriendDiscoveryStore
    @ObservedObject var guilds: GuildScreenStore
    let friendsAvailable: Bool
    let onBadgeUpdated: () -> Void
    @State private var selectedFallback: GuildSummary?
    @State private var selectedFallbackOwner: String?
    @State private var fallbackError = false
    @State private var fallbackRevision = UUID()
    private struct BadgeIntent {
        let owner:String
        let guild:String
        let request:UUID
        let requestedVisibility:Bool
    }
    @State private var badgeIntent:BadgeIntent?

    private var owner: String? { sessionStore.userID }
    private var guildOwner: Bool { owner != nil && guilds.owner == owner }
    private var snapshot: GuildResponse? { guildOwner ? guilds.list : nil }
    private var primaryID: String? { snapshot?.primaryGuildId }
    private var chosen: GuildSummary? {
        guard let id = primaryID else { return nil }
        return snapshot?.guilds?.first(where: { $0.id == id }) ??
            (selectedFallbackOwner == owner && selectedFallback?.id == id ? selectedFallback : nil)
    }
    private var scopedBadgeIntent:BadgeIntent? {
        guard guildOwner,scenePhase != .background,let intent=badgeIntent,
              intent.owner == owner,intent.guild == primaryID else{return nil}
        return intent
    }
    private var displayedBadgeVisibility:Bool {
        scopedBadgeIntent?.requestedVisibility ?? (snapshot?.badgeVisible == true)
    }
    private var canChangeBadge: Bool {
        guildOwner && scenePhase == .active && snapshot != nil && primaryID != nil && scopedBadgeIntent == nil && !guilds.busy && guilds.retry == nil &&
            guilds.error == nil && (chosen?.identityBadge != nil || snapshot?.badgeVisible == true)
    }
    private var discoveryOwner: Bool { owner != nil && discovery.owner == owner }

    var body: some View {
        Section {
            if friendsAvailable {
                if discoveryOwner, let preference = discovery.preference {
                    Toggle(isOn: Binding(get: { preference }, set: { discovery.save($0) })) {
                        AccountSettingsLabel(title: "Allow Username Search", symbol: "magnifyingglass", tint: .teal)
                    }
                    .accessibilityIdentifier("friends.discovery.toggle")
                    .disabled(discovery.busy || discovery.error != nil)
                } else if discoveryOwner && discovery.error != nil {
                    Toggle(isOn: .constant(false)) {
                        AccountSettingsLabel(title: "Allow Username Search", symbol: "magnifyingglass", tint: .teal)
                    }.disabled(true).accessibilityIdentifier("friends.discovery.unavailable")
                } else {
                    LabeledContent {
                        ProgressView().controlSize(.small).accessibilityLabel("Loading username search preference")
                    } label: {
                        AccountSettingsLabel(title: "Allow Username Search", symbol: "magnifyingglass", tint: .teal)
                    }.accessibilityIdentifier("friends.discovery.loading")
                }
                if discoveryOwner, let error = discovery.error {
                    Text(error).foregroundStyle(.secondary)
                    Button("Retry Username Search") { discovery.retry() }
                        .disabled(discovery.busy).accessibilityIdentifier("friends.discovery.retry")
                }
            }

            if snapshot == nil && (!guildOwner || guilds.error == nil) && guilds.retry == nil {
                LabeledContent {
                    ProgressView().controlSize(.small).accessibilityLabel("Loading guild badge preference")
                } label: {
                    AccountSettingsLabel(title: "Show Guild Badge", symbol: "person.crop.circle.badge.checkmark", tint: .indigo)
                }.accessibilityIdentifier("account.guild-badge.loading")
            } else {
                Toggle(isOn: Binding(get: { displayedBadgeVisibility }, set: { setBadgeVisibility($0) })) {
                    HStack(spacing:8) {
                        AccountSettingsLabel(title: "Show Guild Badge", symbol: "person.crop.circle.badge.checkmark", tint: .indigo)
                        // Reserve only the small native progress slot. A
                        // requested switch change must not insert a new row
                        // or imply the privacy setting is already confirmed.
                        ProgressView().controlSize(.mini)
                            .frame(width:16,height:16)
                            .opacity(scopedBadgeIntent == nil ? 0 : 1)
                            .accessibilityHidden(true)
                    }
                }
                .accessibilityIdentifier("account.guild-badge.visibility")
                .accessibilityHint(scopedBadgeIntent == nil ? "Only accepted friends can see your badge." : "Badge update pending. The privacy change has not yet been confirmed.")
                .disabled(!canChangeBadge)
            }

            if guildOwner, let command = guilds.retry, command.op == "set_badge_visibility" {
                Text("The badge update couldn’t be confirmed. Your last confirmed setting is shown. Retry the same request.").foregroundStyle(.secondary)
                Button("Retry Badge Update") { performBadgeUpdate(command) }
                    .disabled(guilds.busy || scopedBadgeIntent != nil || command.guildId != primaryID || scenePhase != .active).accessibilityIdentifier("account.guild-badge.retry")
                if command.guildId != primaryID {
                    Button("Refresh Guild Badge") {Task {await guilds.refresh();onBadgeUpdated()}}
                        .disabled(guilds.busy || scenePhase != .active)
                        .accessibilityIdentifier("account.guild-badge.refresh")
                }
            } else if guildOwner && guilds.retry != nil {
                Text("Finish the pending update in Guilds before changing your badge.").foregroundStyle(.secondary)
            } else if guildOwner, let error = guilds.error {
                Text(error).foregroundStyle(.secondary)
                Button("Refresh Guild Badge") { Task { await guilds.refresh(); onBadgeUpdated() } }
                    .disabled(guilds.busy).accessibilityIdentifier("account.guild-badge.refresh")
            } else if fallbackError {
                Button("Retry Badge Availability") { fallbackRevision = UUID() }
                    .accessibilityIdentifier("account.guild-badge.availability-retry")
            }
        } header: {
            Text("Privacy")
        } footer: {
            VStack(alignment: .leading, spacing: 6) {
                if friendsAvailable {
                    Text("Exact usernames always work, even when search is off.")
                }
                if snapshot != nil && primaryID == nil {
                    Text("Choose a primary guild in Guilds before sharing your badge.")
                        .accessibilityIdentifier("account.guild-badge.no-primary")
                } else if primaryID != nil && chosen != nil && chosen?.identityBadge == nil {
                    Text("Your primary guild needs a claimed tag and crest to display its badge.")
                        .accessibilityIdentifier("account.guild-badge.no-identity")
                } else if primaryID != nil && chosen == nil && !fallbackError {
                    Text("Checking primary guild badge availability…")
                }
                Text("Only accepted friends can see your badge. Changing your primary guild turns sharing off.")
            }
        }
        .onChange(of:owner) { _,_ in badgeIntent=nil }
        .onChange(of:primaryID) { _,_ in badgeIntent=nil }
        .task(id: "\(owner ?? ""):\(primaryID ?? ""):\(scenePhase == .background):\(fallbackRevision)") {
            selectedFallback = nil; selectedFallbackOwner = nil; fallbackError = false
            guard scenePhase != .background, let owner, let id = primaryID,
                  !((snapshot?.guilds ?? []).contains(where: { $0.id == id })) else { return }
            do {
                let response = try await GuildsService.execute(GuildCommand(op: "detail", guildId: id), owner: owner)
                guard !Task.isCancelled, sessionStore.userID == owner, primaryID == id else { return }
                guard let guild = response.guild, guild.id == id else { throw APIError.invalidResponse }
                selectedFallback = guild; selectedFallbackOwner = owner
            } catch {
                guard !Task.isCancelled, sessionStore.userID == owner, primaryID == id else { return }
                fallbackError = true
            }
        }
    }

    private func setBadgeVisibility(_ value: Bool) {
        guard canChangeBadge, let id = primaryID, snapshot?.badgeVisible != value else { return }
        performBadgeUpdate(GuildCommand(op: "set_badge_visibility", guildId: id, requestId: UUID(), visible: value))
    }

    private func performBadgeUpdate(_ command: GuildCommand) {
        guard guildOwner,scenePhase == .active,let owner,let id=primaryID,command.guildId == id,
              let request=command.requestId,let value=command.visible,scopedBadgeIntent == nil,!guilds.busy,
              guilds.retry == nil || guilds.retry?.requestId == request else{return}
        // This is a local presentation intent, not a store or permission
        // change. It is set synchronously before the network Task can start.
        badgeIntent=BadgeIntent(owner:owner,guild:id,request:request,requestedVisibility:value)
        Task {
            let confirmed=await guilds.mutate(command)
            guard sessionStore.userID == owner,guilds.owner == owner else{return}
            // If a primary switch invalidated the intent, don't resurrect it
            // on late completion. A confirmed refetch may still refresh the
            // owner's actual badge presentation through the existing callback.
            if badgeIntent?.owner == owner,badgeIntent?.guild == id,badgeIntent?.request == request {badgeIntent=nil}
            if confirmed {onBadgeUpdated()}
        }
    }
}

// Observe only the transient badge success instead of invalidating the
// entire Account Form each time a Guild store publishes a change.
private struct AccountGuildBadgeHUD: View {
    @ObservedObject var store: GuildScreenStore
    let owner: String?
    var body: some View {
        if owner != nil, store.owner == owner, let notice = store.notice,
           ["Guild badge shared.", "Guild badge hidden."].contains(notice) {
            TransientSuccessHUD(message: notice, accessibilityID: "guild.notice")
        }
    }
}

struct AccountView: View {
    @EnvironmentObject private var sessionStore: SessionStore
    @EnvironmentObject private var badgeStore: FestivalBadgeStore
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.scenePhase) private var scenePhase
    @StateObject private var standaloneSocial = AccountSocialStores()
    @Environment(\.accountSocialStores) private var hostSocial
    private var social:AccountSocialStores {hostSocial ?? standaloneSocial}
    @Environment(\.accountNavigationPath) private var accountNavigationPath
    @State private var pilotOwner: String?
    @State private var ownGuildBadge: GuildBadgeValue?
    @State private var guildBadgeOwner: String?
    @State private var guildBadgeRevision = UUID()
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
    @ScaledMetric(relativeTo:.title) private var headerBadgeSize: CGFloat = 26

    private enum EditField: Hashable { case username, email, password, confirmation }
    private enum SignInField: Hashable { case email, password }
    private var canSignIn: Bool {
        !busy && !signInEmail.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && !signInPassword.isEmpty
    }

    private var busy: Bool { sessionStore.isLoading || loadingPhoto }
    private var friendsAvailable: Bool { pilotOwner != nil && pilotOwner == sessionStore.userID }

    var body: some View {
        let guildStore=social.guilds
        return Form {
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
                    Section {
                        if let owner=sessionStore.userID {
                            NavigationLink { SocialProfileEditorView(owner:owner) } label: {
                                AccountSettingsLabel(title:"Faire Profile",symbol:"person.text.rectangle",tint:.blue)
                            }.accessibilityIdentifier("account.faire-profile")
                            if sessionStore.userRole=="admin" {
                                NavigationLink {SocialProfileModerationView(owner:owner)} label: {
                                    AccountSettingsLabel(title:"Profile Reports",symbol:"shield.lefthalf.filled",tint:.orange)
                                }
                            }
                        }
                        NavigationLink { FestivalBadgeView() } label: {
                            HStack {
                                AccountSettingsLabel(title: "Badges", symbol: "rosette", tint: .orange)
                                Spacer()
                                if badgeStore.userID == sessionStore.userID && badgeStore.hasLoaded {
                                    Text(badgeStore.badges.count, format: .number).foregroundStyle(.secondary)
                                        .accessibilityLabel("\(badgeStore.badges.count) earned \(badgeStore.badges.count == 1 ? "badge" : "badges")")
                                }
                            }
                        }.accessibilityIdentifier("account.badges")
                        if let owner=sessionStore.userID,let path=accountNavigationPath {
                            NavigationLink(value:AccountGuildListRoute(owner:owner,depth:path.wrappedValue.count+1)) {
                                AccountSettingsLabel(title:"Guilds",symbol:"shield",tint:.purple)
                            }.accessibilityIdentifier("account.guilds")
                        } else {
                            // Isolated previews without the shared path retain
                            // the normal native navigation link to Guilds.
                            NavigationLink { GuildsView(store:social.guilds) } label: {
                                AccountSettingsLabel(title:"Guilds",symbol:"shield",tint:.purple)
                            }.accessibilityIdentifier("account.guilds")
                        }
                        if friendsAvailable {
                            NavigationLink { FriendsView(store: social.friends) } label: {
                                AccountSettingsLabel(title: "Friends", symbol: "person.2", tint: .blue)
                            }.accessibilityIdentifier("account.friends")
                        }
                        if let owner=sessionStore.userID {
                            NavigationLink { SocialNotificationSettingsView(owner:owner) } label: {
                                AccountSettingsLabel(title:"Notifications",symbol:"bell.fill",tint:.red)
                            }.accessibilityIdentifier("account.notifications")
                        }
                    }
                    AccountPrivacySection(discovery: social.discovery, guilds: social.guilds, friendsAvailable: friendsAvailable) {
                        if social.guilds.owner == sessionStore.userID && social.guilds.list?.badgeVisible == false {
                            ownGuildBadge = nil
                        }
                        guildBadgeRevision = UUID()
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
        .navigationDestination(for:AccountGuildListRoute.self) { route in
            if route.owner == sessionStore.userID {
                GuildsView(store:guildStore,entry:route)
            } else { ContentUnavailableView("Guild Unavailable",systemImage:"shield") }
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
                    async let roster: Void = social.friends.preload(owner)
                    async let preference: Void = social.discovery.load(owner)
                    _ = await (roster, preference)
                } else {
                    pilotOwner = nil
                    social.friends.confirmAvailability(owner, enabled: false)
                    social.discovery.reset()
                }
            } catch {
                guard !Task.isCancelled, sessionStore.userID == owner, scenePhase != .background else { return }
                if let apiError = error as? APIError {
                    switch apiError {
                    case .http(401, _), .http(403, _), .missingAuthToken:
                        pilotOwner = nil
                        social.friends.confirmAvailability(owner, enabled: false)
                        social.discovery.reset()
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
            AccountGuildBadgeHUD(store: social.guilds, owner: sessionStore.userID)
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
        .refreshable {
            await sessionStore.reloadAccount()
            await badgeStore.load()
            if let owner = sessionStore.userID {
                await social.guilds.refresh()
                if friendsAvailable { await social.discovery.load(owner, refresh: true) }
                guildBadgeRevision = UUID()
            }
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active { Task { await sessionStore.reloadAccount() } }
            else if phase == .background {
                // The same-owner availability row is not private roster
                // content. Preserve its navigation identity during suspension;
                // the active-scene availability read still revokes a denial.
                ownGuildBadge = nil; guildBadgeOwner = nil
                social.friends.suspend(); social.guilds.suspend(); social.discovery.reset()
            }
        }
        .onChange(of: sessionStore.userID) { _, owner in
            pilotOwner = nil; ownGuildBadge = nil; guildBadgeOwner = nil
            social.friends.prepareOwner(owner); social.guilds.invalidateOwner(owner); social.discovery.reset(owner)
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
                        ? AnyLayout(VStackLayout(spacing: 6)) : AnyLayout(HStackLayout(alignment: .center, spacing: 5))
                    layout {
                        Text(sessionStore.isSignedIn ? sessionStore.userName ?? "User" : "Guest")
                            .font(.title.bold()).fontDesign(.rounded)
                            .multilineTextAlignment(.center)
                            .accessibilityIdentifier("account.header.name")
                        if guildBadgeOwner==sessionStore.userID,let badge=ownGuildBadge {
                            GuildBadgeView(badge:badge,markSizeOverride:headerBadgeSize)
                        }
                    }
                    if let email = sessionStore.userEmail {
                        Text(email).foregroundStyle(.secondary).multilineTextAlignment(.center)
                            .accessibilityIdentifier("account.header.email")
                    }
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
    AccountNavigationStack { AccountView() }
        .environmentObject(SessionStore()).environmentObject(FestivalBadgeStore()).environmentObject(DataManager())
}
