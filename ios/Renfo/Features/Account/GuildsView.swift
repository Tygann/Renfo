import SwiftUI
import Supabase
import UIKit
import CoreImage.CIFilterBuiltins

struct GuildMember: Decodable, Identifiable, Sendable {
    let id: String
    let username: String
    var role: String?
    var avatarURL:String?
    enum CodingKeys:String,CodingKey { case id,username,role; case avatarURL="avatar_url" }
    var photoURL:URL? {
        guard let avatarURL,avatarURL=="/api/avatars/\(id)",UUID(uuidString:id) != nil else { return nil }
        return URL(string:avatarURL,relativeTo:RenfoAPIConfig.apiBaseURL)?.absoluteURL
    }
}
struct GuildResponse: Decodable, Sendable {
    var guilds: [GuildSummary]?
    var invites: [GuildSummary]?
    var invite: GuildSummary?
    var guild: GuildSummary?
    var members: [GuildMember]?
    var pendingInvites: [GuildMember]?
    var canClaim: Bool?
    var hasMoreGuilds: Bool?
    var hasMoreMembers: Bool?
    var ok: Bool?
    var guildId: String?
    var primaryGuildId: String?
    var badgeVisible: Bool?
    var available: Bool?
    var badge: GuildBadgeValue?
}
struct GuildsService {
    static func execute(_ command: GuildCommand, owner: String) async throws -> GuildResponse {
        guard let session = await AuthService.shared.currentSession(), !session.isExpired,
              session.user.id.uuidString == owner else { throw APIError.missingAuthToken }
        let response = try await APIClient.shared.request(
            url: RenfoAPIConfig.apiBaseURL.appending(path: "api/guilds"), method: "POST",
            headers: ["Authorization": "Bearer \(session.accessToken)", "Cache-Control": "no-store"],
            body: JSONEncoder().encode(command), timeoutInterval: 10, cachePolicy: .reloadIgnoringLocalCacheData)
        return try APIClient.shared.decode(GuildResponse.self, from: response)
    }
}

@MainActor
final class GuildScreenStore: ObservableObject {
    @Published var list: GuildResponse?
    @Published var detail: GuildResponse?
    @Published var preview: GuildSummary?
    @Published private(set) var previewToken: UUID?
    @Published var friends: [FriendPerson] = []
    @Published var friendError = false
    @Published private(set) var friendsLoaded = false
    @Published var busy = false
    @Published var error: String?
    @Published private(set) var notice: String?
    private var noticeGeneration=UUID()
    private var noticeTask:Task<Void,Never>?
    @Published var retry: GuildCommand?
    @Published var shareCode: String?
    @Published private(set) var authorizationDenied = false
    private(set) var owner: String?
    private var landingWork: Task<Void, Never>?
    private var landingEntered = false
    private var generation = UUID()
    private var activeMutation: GuildCommand?
    var mutationLocked:Bool { activeMutation != nil || retry != nil }
    @Published private(set) var selectedID: String?
    func reset(_ next: String? = nil) {
        generation = UUID(); landingWork?.cancel(); landingWork = nil; landingEntered = false
        owner = next; list = nil; detail = nil; preview = nil; previewToken = nil; friends = []
        friendError = false; friendsLoaded=false; busy = false; error = nil; dismissNotice(); retry = nil
        shareCode = nil; selectedID = nil; activeMutation = nil; authorizationDenied = false
    }
    // Hide private content when backgrounded, but keep a same-owner interrupted
    // mutation journal in memory so recovery cannot accidentally make a new guild.
    func suspend() {
        let pending = retry ?? activeMutation
        let currentOwner = owner
        reset(currentOwner)
        retry = pending
        if pending != nil { error = "The update couldn’t be confirmed. Retry the same request." }
    }
    func clearPreview(clearError: Bool = true) {
        preview = nil; previewToken = nil
        if clearError && retry == nil { error = nil }
    }
    func beginSheet() {
        guard !busy, retry == nil else { return }
        clearPreview(); dismissNotice()
    }
    func invalidateOwner(_ next: String?) {
        if owner != next { reset(next) }
    }
    func preload(_ next: String?) async {
        guard !Task.isCancelled else { return }
        invalidateOwner(next)
        guard next != nil, list == nil, error == nil, retry == nil else { return }
        await loadLanding()
    }
    func load(_ next: String?) async {
        guard !Task.isCancelled else { return }
        invalidateOwner(next)
        guard next != nil else { return }
        let alreadyEntered = landingEntered
        landingEntered = true
        if let pending = landingWork { await pending.value; return }
        // Keep an explicit failed first read visible. A suspended mutation
        // retains its receipt and may reload the same owner's landing state.
        guard !busy, (error == nil || retry != nil), list == nil || alreadyEntered else { return }
        await loadLanding()
    }
    private func loadLanding() async {
        if let pending = landingWork { await pending.value; return }
        guard !busy, let owner else { return }
        let current = generation
        busy = true
        let task = Task { [weak self] in
            guard let self, !Task.isCancelled, self.generation == current, self.owner == owner else { return }
            await self.refresh(reserved: true)
            if self.generation == current { self.landingWork = nil }
        }
        landingWork = task
        await task.value
    }
    func leaveLanding() {
        // Never retain private detail/preview or a share code across a pop.
        // A pending mutation retains the existing same-owner receipt.
        closeDetail()
        clearPreview(clearError: false)
    }
    func refresh(reserved: Bool = false) async {
        guard let owner, !busy || reserved else { return }
        let current = generation
        busy = true
        if retry == nil { error = nil }
        defer { if current == generation { busy = false } }
        do {
            let response = try await GuildsService.execute(GuildCommand(op: "list"), owner: owner)
            guard current == generation, !Task.isCancelled else { return }
            guard response.guilds != nil, response.invites != nil else { throw APIError.invalidResponse }
            list = response
            authorizationDenied = false
            if let id = selectedID {
                do {
                    let next = try await GuildsService.execute(GuildCommand(op: "detail", guildId: id), owner: owner)
                    guard current == generation, !Task.isCancelled, selectedID == id else { return }
                    detail = next
                } catch APIError.http(let status, _) where status == 401 || status == 404 {
                    guard current == generation else { return }
                    closeDetail()
                    self.error = "That guild is no longer available."
                }
            }
        } catch {
            if current == generation && !Task.isCancelled {
                if let apiError = error as? APIError {
                    switch apiError {
                    case .http(let status, _) where status == 401 || status == 403:
                        authorizationDenied = true; list = nil; closeDetail(); preview = nil; previewToken = nil
                    case .missingAuthToken:
                        authorizationDenied = true; list = nil; closeDetail(); preview = nil; previewToken = nil
                    default: break
                    }
                }
                self.error = "Guilds couldn’t refresh. Try again."
            }
        }
    }
    func select(_ id: String) async {
        guard !busy, owner != nil else { return }
        selectedID = id; detail = nil; shareCode = nil; friends = []; friendError = false; friendsLoaded=false; dismissNotice()
        await refresh()
    }
    func closeDetail() {
        selectedID = nil; detail = nil; shareCode = nil; friends = []; friendError = false; friendsLoaded=false; dismissNotice()
    }
    func loadFriends() async {
        guard let owner, !busy else { return }
        let current = generation
        busy = true; friendError = false; friendsLoaded=false
        defer { if current == generation { busy = false } }
        do {
            let response = try await FriendsService.execute(FriendCommand(op: "list"), owner: owner)
            if current == generation, !Task.isCancelled { friends = (response.people ?? []).filter { $0.status == .friend }; friendsLoaded=true }
        } catch { if current == generation && !Task.isCancelled { friendError = true } }
    }
    func lookup(_ code: String) async {
        guard let owner, !busy, retry == nil, let token = guildInviteToken(code) else { return }
        let current = generation
        clearPreview(); busy = true
        defer { if current == generation { busy = false } }
        do {
            let response = try await GuildsService.execute(GuildCommand(op: "preview_link", token: token.uuidString), owner: owner)
            guard current == generation, !Task.isCancelled else { return }
            guard let invite = response.invite else { throw APIError.invalidResponse }
            preview = invite; previewToken = token
        } catch {
            if current == generation, !Task.isCancelled {
                self.error = "That invitation is unavailable. Check the code or ask for a new invitation."
            }
        }
    }
    func checkTag(_ key: GuildTagCheckKey) async throws -> Bool {
        guard owner == key.owner, list != nil, !authorizationDenied, !mutationLocked else { throw CancellationError() }
        let current = generation
        do {
            let response = try await GuildsService.execute(GuildCommand(op: "tag_availability", tag: key.tag), owner: key.owner)
            guard current == generation, owner == key.owner, !Task.isCancelled else { throw CancellationError() }
            guard let available = response.available else { throw APIError.invalidResponse }
            return available
        } catch {
            guard current == generation, owner == key.owner, !Task.isCancelled else { throw CancellationError() }
            switch error as? APIError {
            case .missingAuthToken, .http(401, _), .http(403, _):
                authorizationDenied = true; list = nil; closeDetail(); preview = nil; previewToken = nil
                self.error = "Guilds couldn’t refresh. Try again."
            default: break
            }
            throw error
        }
    }
    func moreGuilds() async {
        guard let owner, let last = list?.guilds?.last?.id, !busy else { return }
        let current = generation; busy = true
        defer { if current == generation { busy = false } }
        do {
            let page = try await GuildsService.execute(GuildCommand(op: "list", after: last), owner: owner)
            guard current == generation, !Task.isCancelled else { return }
            list?.guilds?.append(contentsOf: page.guilds ?? [])
            list?.hasMoreGuilds = page.hasMoreGuilds
            list?.invites = page.invites
        } catch { if current == generation && !Task.isCancelled { self.error = "Unable to load more guilds." } }
    }
    func moreMembers() async {
        guard let owner, let id = selectedID, let last = detail?.members?.last?.id, !busy else { return }
        let current = generation; busy = true
        defer { if current == generation { busy = false } }
        do {
            let page = try await GuildsService.execute(GuildCommand(op: "detail", guildId: id, after: last), owner: owner)
            guard current == generation, selectedID == id, !Task.isCancelled else { return }
            detail?.members?.append(contentsOf: page.members ?? [])
            detail?.hasMoreMembers = page.hasMoreMembers
        } catch { if current == generation && !Task.isCancelled { self.error = "Unable to load more members." } }
    }
    func dismissNotice() {
        noticeTask?.cancel(); noticeTask=nil; noticeGeneration=UUID()
        notice=nil
    }
    private func showNotice(_ message:String) {
        noticeTask?.cancel()
        let token=UUID();noticeGeneration=token
        let animation:Animation = UIAccessibility.isReduceMotionEnabled ? .easeOut(duration:0.15) : .snappy
        withAnimation(animation) { notice=message }
        UINotificationFeedbackGenerator().notificationOccurred(.success)
        UIAccessibility.post(notification:.announcement,argument:message)
        noticeTask=Task { [weak self] in
            do { try await Task.sleep(for:.seconds(3)) } catch { return }
            guard let self,!Task.isCancelled,self.noticeGeneration==token else { return }
            withAnimation(animation) { self.dismissNotice() }
        }
    }
    @discardableResult
    func mutate(_ command: GuildCommand) async -> Bool {
        guard let owner, !busy, retry == nil || retry?.requestId == command.requestId else { return false }
        let current = generation
        let wasRetry = retry != nil
        busy = true; error = nil; dismissNotice(); activeMutation = command
        defer { if current == generation { busy = false; activeMutation = nil } }
        do {
            let response = try await GuildsService.execute(command, owner: owner)
            guard current == generation else { return false }
            guard !Task.isCancelled, response.ok == true else { throw APIError.invalidResponse }
            retry = nil; activeMutation = nil
            let message: String
            switch command.op {
            case "create", "create_with_emblem": message="Guild created."
            case "accept_link": message="Guild joined."
            case "set_primary": message=command.guildId == nil ? "Primary guild removed." : "Primary guild selected."
            case "set_badge_visibility": message=command.visible == true ? "Guild badge shared." : "Guild badge hidden."
            case "set_identity", "set_identity_with_emblem": message="Guild identity updated."
            case "invite": message="Invitation sent."
            case "create_link": message="Invitation link created."
            default: message="Guild updated."
            }
            if command.op == "create_link" { shareCode = command.token }
            if command.op == "revoke_link" { shareCode = nil }
            if command.op == "accept_link" { clearPreview() }
            if command.op == "leave" || command.op == "resign" { closeDetail() }
            busy = false
            await refresh()
            guard current == generation else { return false }
            showNotice(message)
            return true
        } catch {
            guard current == generation else { return false }
            switch error as? APIError {
            case .missingAuthToken:
                // No request was made; an already ambiguous earlier request must
                // retain its receipt key until the same owner can retry.
                retry = wasRetry ? command : nil
                authorizationDenied = true; list = nil; closeDetail(); preview = nil; previewToken = nil
            case .http(let status, _) where status == 401 || status == 403:
                retry = wasRetry ? command : nil
                authorizationDenied = true; list = nil; closeDetail(); preview = nil; previewToken = nil
            case .http(let status, _) where status < 500 && status != 408:
                retry = nil
                if status == 404 { closeDetail() }
                if command.op == "accept_link" { clearPreview() }
            default: retry = command
            }
            if command.updatesEmblem, let apiError = error as? APIError, case .http(400, let message) = apiError,
               message == "Invalid Guilds request." {
                // A pre-emblem service rejects the explicit alias without a
                // mutation. Never silently retry a legacy write.
                self.error = "Guild emblem customization isn’t available yet. Your changes are still here; try again later."
            } else {
                self.error = (error as? APIError)?.errorDescription ?? "The update couldn’t be confirmed. Retry the same request."
            }
            return false
        }
    }
    func clearRetry() { retry = nil; error = nil }
}

// Navigation destinations subscribe directly to the shared private screen
// store. They must not depend on the off-screen list re-rendering after a write.
private struct GuildObservedDestination<Content:View>:View {
    @ObservedObject var store:GuildScreenStore
    @ViewBuilder var content:() -> Content
    var body: some View { content() }
}

struct GuildsView: View {
    @EnvironmentObject private var sessionStore: SessionStore
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.dynamicTypeSize) private var typeSize
    @StateObject private var store: GuildScreenStore
    init(store: GuildScreenStore? = nil) {
        _store = StateObject(wrappedValue: store ?? GuildScreenStore())
    }
    @State private var name = ""
    @State private var description = ""
    @State private var tag = ""
    private enum TagCheckResult: Equatable { case available, unavailable, failed(String) }
    private struct TagCheckTaskKey: Equatable { let scope: GuildTagCheckKey?; let retry: UUID }
    @State private var tagCheckScope: GuildTagCheckKey?
    @State private var tagCheckResult: TagCheckResult?
    @State private var tagCheckRetry = UUID()
    private var canonicalTag: String { tag.uppercased() }
    @State private var emblem = GuildEmblem(legacy:.oak)
    @FocusState private var editorFocus: EditorFocus?
    private enum EditorFocus: Hashable { case name, description, tag }
    @State private var identity = false
    @State private var renameConfirmation = false
    @State private var code = ""
    @State private var landingSheet: LandingSheet?
    @State private var preserveLandingFeedback = false
    @State private var edit = false
    @State private var manage = false
    @State private var memberManage = false
    @State private var inviteTarget:FriendPerson?
    @State private var selected: String?
    @State private var confirmCommand: GuildCommand?
    @State private var confirmTitle = ""

    private enum LandingSheet: String, Identifiable {
        case join, create
        var id: String { rawValue }
    }
    private var currentOwner: Bool { sessionStore.userID != nil && store.owner == sessionStore.userID }
    private var canAct: Bool { currentOwner && store.list != nil && !store.busy && store.retry == nil }
    private var canOpen: Bool { sessionStore.userID != nil && store.list != nil && canAct }
    private var centeredEmpty: Bool {
        currentOwner && store.list?.guilds?.isEmpty == true && store.list?.invites?.isEmpty == true
    }
    private var initialLoading: Bool {
        sessionStore.userID != nil && (!currentOwner || (store.list == nil && store.error == nil && store.retry == nil))
    }
    private var sheetLocked: Bool { store.busy || store.retry != nil }

    var body: some View {
        VStack(spacing: 0) {
            if initialLoading {
                CenteredAccountPlaceholder(identifier: "guild.loading.viewport") {
                    ProgressView("Loading Guilds…").accessibilityIdentifier("guild.loading")
                }
            } else if centeredEmpty {
                if landingSheet == nil && selected == nil && (store.error != nil || store.retry != nil) {
                    VStack(spacing: 8) { statusContent }.padding().disabled(store.busy)
                }
                CenteredAccountPlaceholder(identifier: "guild.empty.viewport") { emptyPlaceholder }
            } else {
                guildList
            }
        }
        .accessibilityHidden(landingSheet != nil || selected != nil)
        .overlay { successOverlay(visible:landingSheet == nil && selected == nil) }
        .navigationTitle("Guilds")
        .navigationBarTitleDisplayMode(.large)
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Menu {
                    Button("Join Guild", systemImage: "person.badge.plus") { open(.join) }
                        .accessibilityIdentifier("guild.menu.join")
                    Button("Create Guild", systemImage: "shield") { open(.create) }
                        .accessibilityIdentifier("guild.menu.create")
                } label: { Label("Guild Actions", systemImage: "plus").labelStyle(.iconOnly) }
                .disabled(!canOpen)
                .accessibilityIdentifier("guild.add")
            }
        }
        .sheet(item: $landingSheet, onDismiss: landingDismissed) { sheet in
            if sheet == .join { joinSheet.dynamicTypeSize(typeSize) }
            else { editor(isEditing: false).dynamicTypeSize(typeSize) }
        }
                .refreshable { await store.refresh() }
        .task(id: "\(sessionStore.userID ?? ""):\(scenePhase)") {
            if scenePhase == .active { await store.load(sessionStore.userID) }
            else if scenePhase == .background { suspendPrivateScreen() }
        }
        // A sheet on unfolded Duo can outlive a task scheduled for the
        // background phase. Invalidate it synchronously before suspension,
        // while retaining only the same-owner mutation receipt for recovery.
        .onReceive(NotificationCenter.default.publisher(for: UIApplication.willResignActiveNotification)) { _ in
            if landingSheet != nil || edit || identity || manage || memberManage { suspendPrivateScreen() }
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .background || (phase == .inactive && (landingSheet != nil || edit || identity || manage || memberManage)) {
                suspendPrivateScreen()
            }
        }
        .onChange(of: sessionStore.userID) { _, next in
            selected = nil; landingSheet = nil; edit = false; identity = false; manage = false; memberManage = false; inviteTarget=nil; clearLandingDraft(); store.invalidateOwner(next)
        }
        .onChange(of: store.authorizationDenied) { _, denied in
            if denied && landingSheet == .create {
                preserveLandingFeedback = true
                landingSheet = nil; clearLandingDraft()
            }
        }
        .onChange(of: code) { _, _ in if landingSheet == .join { store.clearPreview() } }
        .onChange(of: store.selectedID) { _, next in if next == nil { selected = nil } }
        .onDisappear {
            if selected == nil && landingSheet == nil && !store.mutationLocked { store.leaveLanding() }
        }
    }

    private var emptyPlaceholder: some View {
        ContentUnavailableView {
            Label("No Guilds Yet", systemImage: "shield")
        } description: {
            Text("Join with an invitation or create your own guild. Guild membership doesn’t share your location.")
        } actions: {
            // Adjacent 44pt interaction regions preserve native face sizes
            // without adding a second layer of vertical action padding.
            VStack(spacing: 0) {
                Button("Join Guild") { open(.join) }
                    .buttonStyle(.glassProminent)
                    .frame(minHeight: 44)
                    .contentShape(.interaction, Rectangle())
                    .disabled(!canOpen)
                    .accessibilityIdentifier("guild.empty.join")
                Button { open(.create) } label: {
                    Text("Create Guild").frame(minHeight: 44).contentShape(Rectangle())
                }
                    .disabled(!canOpen)
                    .accessibilityIdentifier("guild.empty.create")
            }
        }
    }

    private var guildList: some View {
        List {
            if landingSheet == nil && selected == nil { status }
            if sessionStore.userID == nil {
                ContentUnavailableView("Sign In to Use Guilds", systemImage: "shield")
            } else if currentOwner, let snapshot = store.list {
                if let invitations = snapshot.invites, !invitations.isEmpty {
                    Section("Invitations") {
                        ForEach(invitations) { invite in
                            VStack(alignment: .leading, spacing: 8) {
                                Text(invite.name).font(.headline)
                                if let badge = invite.identityBadge { GuildBadgeView(badge: badge, showsTag: true) }
                                if !invite.description.isEmpty { Text(invite.description).foregroundStyle(.secondary) }
                                ViewThatFits(in: .horizontal) {
                                    HStack { invitationActions(invite) }
                                    VStack(alignment: .leading) { invitationActions(invite) }
                                }
                            }.disabled(!canAct)
                        }
                    }
                }
                if let guilds = snapshot.guilds, !guilds.isEmpty {
                    Section {
                        ForEach(guilds) { guild in
                            NavigationLink(isActive: Binding(get:{ selected == guild.id },set:{ active in
                                if active {
                                    selected = guild.id
                                    Task { await store.select(guild.id) }
                                } else if selected == guild.id { selected = nil; store.closeDetail() }
                            })) { GuildObservedDestination(store:store) { detailView } } label: {
                                GuildIdentityRow(guild:guild,isPrimary:snapshot.primaryGuildId == guild.id)
                            }.disabled(!canAct && selected != guild.id)
                                .contextMenu {
                                    if snapshot.primaryGuildId == guild.id {
                                        Button("Remove as Primary Guild",systemImage:"checkmark.circle") { updatePrimary(nil) }
                                            .disabled(!canAct).accessibilityIdentifier("guild.primary.context.clear")
                                    } else {
                                        Button("Set as Primary Guild",systemImage:"checkmark.circle") { updatePrimary(guild.id) }
                                            .disabled(!canAct).accessibilityIdentifier("guild.primary.context.set")
                                    }
                                }
                                .accessibilityIdentifier("guild.row.\(guild.id)")
                        }
                        if snapshot.hasMoreGuilds == true {
                            Button("Load More Guilds") { Task { await store.moreGuilds() } }.disabled(!canAct)
                        }
                    } header: {
                        if snapshot.invites?.isEmpty == false { Text("Your Guilds") }
                    }
                }
            }
        }
    }

    @ViewBuilder private func invitationActions(_ invite: GuildSummary) -> some View {
        Button("Accept") { issue("accept", guild: invite.id) }.buttonStyle(.borderedProminent)
            .accessibilityLabel("Accept \(invite.name)")
            .accessibilityIdentifier("guild.invite.accept.\(invite.id)")
        Button("Decline", role: .destructive) { issue("decline", guild: invite.id) }.buttonStyle(.bordered)
            .accessibilityLabel("Decline \(invite.name)")
            .accessibilityIdentifier("guild.invite.decline.\(invite.id)")
    }

    private func suspendPrivateScreen() {
        clearTagCheck()
        // An unsent create form contains only the owner's ordinary draft.
        // Keep it in place across app switches; discard remote/private
        // context and invitation secrets, and revalidate before submission.
        let keepCreate = landingSheet == .create && currentOwner && !store.mutationLocked
        preserveLandingFeedback = !keepCreate
        selected = nil; edit = false; identity = false; manage = false; memberManage = false; inviteTarget=nil
        if keepCreate {
            code = ""
            store.clearPreview(clearError: false)
        } else {
            landingSheet = nil
            clearLandingDraft()
        }
        store.suspend()
    }

    private func open(_ sheet: LandingSheet) {
        guard canOpen else { return }
        preserveLandingFeedback = false; clearLandingDraft(); store.beginSheet(); landingSheet = sheet
    }
    private func clearLandingDraft() {
        editorFocus=nil
        name = ""; description = ""; code = ""; resetIdentityFields(); store.clearPreview(clearError: false)
    }
    private func landingDismissed() {
        clearLandingDraft()
        // A server-confirmed update may still have a failed list refresh. Keep
        // that actual recovery visible after success dismisses the sheet.
        if !preserveLandingFeedback { store.clearPreview() }
        preserveLandingFeedback = false
    }

    @ViewBuilder private var status: some View {
        if currentOwner && (store.error != nil || store.retry != nil) {
            Section { statusContent }.disabled(store.busy)
        }
    }

    @ViewBuilder private var statusContent: some View {
        Text(store.error ?? "The update couldn’t be confirmed. Retry the same request.").foregroundStyle(.secondary)
        if let retry = store.retry {
            Button("Retry Update") { Task { await store.mutate(retry) } }.accessibilityIdentifier("guild.retry")
        }
        if store.retry == nil || !["create","create_with_emblem","accept_link","invite","create_link","set_identity","set_identity_with_emblem","set_primary","set_badge_visibility"].contains(store.retry?.op ?? "") {
            Button("Refresh") { store.clearRetry(); Task { await store.refresh() } }
                .accessibilityIdentifier("guild.refresh")
        }
    }
    @ViewBuilder private func successOverlay(visible:Bool=true) -> some View {
        if visible,let notice=store.notice {
            TransientSuccessHUD(message:notice,accessibilityID:"guild.notice")
        }
    }

    @ViewBuilder private func sheetFeedback(isEditing: Bool = false, showsTagErrors:Bool = false) -> some View {
        if store.busy { ProgressView("Working…").frame(maxWidth: .infinity).accessibilityIdentifier("guild.sheet.busy") }
        if (store.error != nil || store.retry != nil) && !(showsTagErrors && tagError != nil && store.retry == nil) {
            Section {
                Text(store.error ?? "The update couldn’t be confirmed. Retry the same request.")
                    .foregroundStyle(.secondary)
                    .accessibilityIdentifier("guild.sheet.error")
                if let retry = store.retry {
                    Button("Retry Update") { submitSheet(retry, isEditing: isEditing) }
                        .disabled(store.busy).accessibilityIdentifier("guild.sheet.retry")
                } else if store.list == nil {
                    Button("Refresh Guilds") { Task { await store.refresh() } }
                        .disabled(store.busy).accessibilityIdentifier("guild.sheet.refresh")
                }
            }
        }
    }
    private var joinSheet: some View {
        NavigationStack {
            Form {
                sheetFeedback()
                Section {
                    TextField("Invitation code", text: $code)
                        .textInputAutocapitalization(.never).autocorrectionDisabled()
                        .disabled(sheetLocked).accessibilityIdentifier("guild.join.code")
                    Button("Preview Invitation") { Task { await store.lookup(code) } }
                        .disabled(!canAct || guildInviteToken(code) == nil)
                        .accessibilityIdentifier("guild.join.preview")
                } footer: {
                    Text("Paste a one-time code or invitation link. Preview the guild before deciding whether to join. Guild membership never shares location.")
                }
                if let invite = store.preview, let token = store.previewToken, token == guildInviteToken(code) {
                    Section {
                        Text(invite.name).font(.headline)
                        if !invite.description.isEmpty { Text(invite.description).foregroundStyle(.secondary) }
                        Button("Join Guild") {
                            submitSheet(GuildCommand(op: "accept_link", guildId: invite.id, requestId: UUID(), token: token.uuidString))
                        }
                        .buttonStyle(.glassProminent)
                        .disabled(!canAct)
                        .accessibilityIdentifier("guild.join.confirm")
                    } header: { Text("Invitation Preview") }
                }
            }
            .navigationTitle("Join Guild")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Close", systemImage: "xmark") { landingSheet = nil }
                        .labelStyle(.iconOnly).disabled(sheetLocked).accessibilityIdentifier("guild.join.close")
                }
            }
        }
        .interactiveDismissDisabled(sheetLocked)
    }

    private func submitSheet(_ command: GuildCommand, isEditing: Bool = false) {
        Task {
            if await store.mutate(command) {
                if command.updatesIdentity || command.op == "set_identity" { identity = false; resetIdentityFields() }
                else if isEditing { edit = false } else { preserveLandingFeedback = true; landingSheet = nil }
            }
        }
    }
    private var detailView: some View {
        List {
            if let snapshot = store.detail, let guild = snapshot.guild {
                Section {
                    VStack(spacing:8) {
                        GuildCrestMark(emblem:guild.emblem,size:60,describesEmblem:true)
                        Text(guild.name).font(.title2.weight(.semibold)).multilineTextAlignment(.center)
                        let metadata=[guild.tag,guild.role?.capitalized,snapshot.primaryGuildId == guild.id ? "Primary" : nil]
                            .compactMap { $0 }.joined(separator:" · ")
                        Text(metadata).font(.subheadline).foregroundStyle(.secondary)
                        if !guild.description.isEmpty {
                            Text(guild.description).font(.subheadline).foregroundStyle(.secondary).multilineTextAlignment(.center)
                        }
                    }.frame(maxWidth:.infinity).padding(.vertical,16)
                }.listRowBackground(Color.clear).listRowSeparator(.hidden)
                if !edit && !manage { status }
                if let owner=sessionStore.userID {
                    Section {
                        NavigationLink { GuildFeedView(guild:guild,owner:owner) } label: {
                            Label { Text("Guild Feed") } icon: { SettingsRowIcon(systemImage:"text.bubble",tint:.blue) }
                        }
                        NavigationLink { GuildEventsView(guild:guild,owner:owner) } label: {
                            Label { Text("Guild Events") } icon: { SettingsRowIcon(systemImage:"calendar",tint:.orange) }
                        }
                        NavigationLink { GuildObservedDestination(store:store) { membersView } } label: {
                            Label { Text("Members") } icon: { SettingsRowIcon(systemImage:"person.2",tint:.purple) }
                        }
                            .accessibilityIdentifier("guild.members")
                    }
                }
            } else if store.busy { ProgressView("Loading Guild").frame(maxWidth:.infinity) }
            else { ContentUnavailableView("Guild Unavailable",systemImage:"shield",description:Text("This guild is no longer available. Return to Guilds to refresh.")) }
        }
        .navigationTitle("Guild")
        .navigationBarTitleDisplayMode(.inline)
        .overlay { successOverlay(visible:!edit && !manage) }
        .onDisappear { store.dismissNotice() }
        .refreshable { await store.refresh() }
        .toolbar {
            if let guild=store.detail?.guild {
                ToolbarItem(placement:.primaryAction) {
                    Menu {
                        if ["owner","admin"].contains(guild.role ?? "") {
                            Button("Edit Guild",systemImage:"pencil") {
                                store.beginSheet(); name=guild.name; description=guild.description
                                resetIdentityFields(guild); edit=true
                            }.accessibilityIdentifier("guild.detail.edit")
                        }
                        if store.detail?.primaryGuildId == guild.id {
                            Button("Remove as Primary Guild",systemImage:"checkmark.circle") {
                                updatePrimary(nil)
                            }.accessibilityIdentifier("guild.primary.clear")
                        } else {
                            Button("Set as Primary Guild",systemImage:"checkmark.circle") {
                                updatePrimary(guild.id)
                            }.accessibilityIdentifier("guild.primary.set")
                        }
                        Button("Manage Guild",systemImage:"gearshape") { store.beginSheet(); manage=true }
                            .accessibilityIdentifier("guild.manage.open")
                    } label: {
                        Image(systemName:"ellipsis")
                    }.accessibilityLabel("More").disabled(!canAct).accessibilityIdentifier("guild.detail.manage")
                }
            }
        }
        .sheet(isPresented:$edit, onDismiss:{ resetIdentityFields() }) { editor(isEditing:true).dynamicTypeSize(typeSize) }
        .sheet(isPresented:$manage) { manageSheet }
    }

    private var membersView: some View {
        List {
            status
            if let snapshot=store.detail, let guild=snapshot.guild {
                if ["owner","admin"].contains(guild.role ?? "") {
                    Button("Add Members",systemImage:"person.badge.plus") {
                        store.beginSheet(); memberManage=true
                    }.disabled(!canAct).accessibilityIdentifier("guild.members.add")
                }
                if snapshot.members?.isEmpty == true {
                    ContentUnavailableView("No Members",systemImage:"person.2")
                }
                ForEach(snapshot.members ?? []) { member in
                    NavigationLink { GuildObservedDestination(store:store) { memberDetail(member.id) } } label: {
                        HStack(spacing:12) {
                            PersonPortrait(name:member.username,url:member.photoURL)
                            VStack(alignment:.leading,spacing:3) {
                                Text(member.username).font(.body).foregroundStyle(.primary)
                                Text(member.role?.capitalized ?? "").font(.subheadline).foregroundStyle(.secondary)
                            }
                        }.padding(.vertical,3)
                    }.accessibilityIdentifier("guild.member.\(member.id)")
                }
                if snapshot.hasMoreMembers == true {
                    Button("Load More") { Task { await store.moreMembers() } }.disabled(!canAct)
                }
            } else if store.busy { ProgressView("Loading Members") }
            else { ContentUnavailableView("Members Unavailable",systemImage:"person.2") }
        }
        .navigationTitle("Members").navigationBarTitleDisplayMode(.inline)
        .overlay { successOverlay(visible:!memberManage) }
        .onDisappear { store.dismissNotice() }
        .refreshable { await store.refresh() }
        .sheet(isPresented:$memberManage) { memberInviteSheet }
    }

    private func memberDetail(_ id:String) -> some View {
        List {
            if let snapshot=store.detail,let guild=snapshot.guild,
               let member=snapshot.members?.first(where:{ $0.id == id }) {
                Section {
                    VStack(spacing:12) {
                        PersonPortrait(name:member.username,url:member.photoURL,size:96)
                        Text(member.username).font(.title2.weight(.semibold)).multilineTextAlignment(.center)
                        Text(member.role?.capitalized ?? "").font(.subheadline).foregroundStyle(.secondary)
                    }.frame(maxWidth:.infinity).padding(.vertical,20)
                }.listRowBackground(Color.clear).listRowSeparator(.hidden)
                status
                if let owner=sessionStore.userID,member.id.lowercased() != owner.lowercased() {
                    if ["owner","admin"].contains(guild.role ?? ""),member.role != "owner" {
                        Section {
                            if guild.role == "owner" {
                                Button(member.role == "admin" ? "Demote to Member" : "Promote to Admin") {
                                    issue(member.role == "admin" ? "demote":"promote",guild:guild.id,target:member.id)
                                }.disabled(!canAct)
                                Button("Transfer Ownership") { confirm("Transfer ownership to \(member.username)?","transfer",guild.id,member.id) }.disabled(!canAct)
                            }
                            if guild.role == "owner" || member.role != "admin" {
                                Button("Remove Member",role:.destructive) { confirm("Remove \(member.username)?","remove",guild.id,member.id) }.disabled(!canAct)
                            }
                        }
                    }
                    Section {
                        GuildReportButton(guildId:guild.id,kind:"member",targetId:member.id,owner:owner,targetLabel:member.username)
                        Button("Block \(member.username)",role:.destructive) {
                            confirm("Block \(member.username)? This removes any friendship and stops direct shared location. You can unblock in Friends.","block_member",guild.id,member.id)
                        }.disabled(!canAct)
                    }
                }
            } else { status; ContentUnavailableView("Member Unavailable",systemImage:"person.crop.circle.badge.questionmark") }
        }
        .navigationTitle("Member").navigationBarTitleDisplayMode(.inline)
        .overlay { successOverlay() }
        .onDisappear { store.dismissNotice() }
        .refreshable { await store.refresh() }
        .confirmationDialog(confirmTitle,isPresented:Binding(get:{confirmCommand != nil},set:{if !$0 { confirmCommand=nil }}),titleVisibility:.visible) {
            Button("Confirm",role:.destructive) { if let command=confirmCommand { Task { await store.mutate(command) } };confirmCommand=nil }
        }
    }

    private func inviteFriendsView(_ guild:GuildSummary) -> some View {
        List {
            status
            if store.friendError {
                Section {
                    Text("Couldn't load friends.").foregroundStyle(.secondary)
                    Button("Retry") { Task { await store.loadFriends() } }.disabled(store.busy)
                }
            } else if !store.friendsLoaded || store.busy {
                ProgressView("Loading Friends…").frame(maxWidth:.infinity)
            }
            if store.friendsLoaded {
                if store.friends.isEmpty {
                    ContentUnavailableView("No Friends Yet",systemImage:"person.2",description:Text("Add friends from Account before inviting them to a guild."))
                } else {
                    ForEach(store.friends) { friend in
                        let pending=store.detail?.pendingInvites?.contains(where:{$0.id==friend.id}) == true
                        let member=store.detail?.members?.contains(where:{$0.id==friend.id}) == true
                        Button {
                            inviteTarget=friend
                        } label: {
                            HStack {
                                FriendIdentityRow(person:friend)
                                if pending || member {
                                    Spacer()
                                    Text(member ? "Member" : "Invited").font(.subheadline).foregroundStyle(.secondary)
                                }
                            }.contentShape(Rectangle())
                        }.buttonStyle(.plain).disabled(!canAct || pending || member)
                            .accessibilityIdentifier("guild.invite.friend.\(friend.id)")
                    }
                }
            }
        }.navigationTitle("Invite Friends").navigationBarTitleDisplayMode(.inline)
            .overlay { successOverlay() }
            .onDisappear { store.dismissNotice() }
            .task { if !store.friendsLoaded && !store.busy { await store.loadFriends() } }
            .refreshable { await store.loadFriends() }
            .alert(inviteTarget.map { "Invite \($0.username) to \(guild.name)?" } ?? "Send Invitation",
                isPresented:Binding(get:{inviteTarget != nil},set:{if !$0 { inviteTarget=nil }})) {
                if let target=inviteTarget {
                    Button("Send Invitation") { issue("invite",guild:guild.id,target:target.id); inviteTarget=nil }
                }
                Button("Cancel",role:.cancel) { inviteTarget=nil }
            }
    }

    private func invitationSection(guild:GuildSummary,snapshot:GuildResponse) -> some View {
        Section {
            NavigationLink { GuildObservedDestination(store:store) { inviteFriendsView(guild) } } label: {
                Label("Invite Friends",systemImage:"person.badge.plus")
            }.accessibilityIdentifier("guild.manage.invite-friends")
            ForEach(snapshot.pendingInvites ?? []) { invite in
                HStack { Text(invite.username); Spacer(); Button("Cancel Invite",role:.destructive) { issue("cancel_invite",guild:guild.id,target:invite.id) }.disabled(!canAct) }
            }
            Button {
                issue("create_link",guild:guild.id,token:UUID().uuidString)
            } label: {
                Label { Text("Create Invitation Link").foregroundStyle(.primary) } icon: {
                    Image(systemName:"link").foregroundStyle(.tint)
                }.frame(maxWidth:.infinity,alignment:.leading).contentShape(Rectangle())
            }.buttonStyle(.plain).disabled(!canAct).accessibilityIdentifier("guild.manage.create-link")
            if let share=store.shareCode {
                if let url=URL(string:"https://web.renfo.app/#guild=\(share)") {
                    if let image=guildQRCode(url.absoluteString) {
                        Image(uiImage:image).interpolation(.none).resizable().scaledToFit().frame(maxWidth:180).accessibilityHidden(true)
                    }
                    ShareLink(item:url) { Label("Share Invitation",systemImage:"square.and.arrow.up") }
                }
                Button("Revoke Link",role:.destructive) { issue("revoke_link",guild:guild.id,token:share) }.disabled(!canAct)
            }
        } header: { Text("Invite Members") } footer: { Text("Each link expires after 24 hours or when one person joins.") }
    }


    private var memberInviteSheet: some View {
        NavigationStack {
            Form {
                status
                if let snapshot=store.detail,let guild=snapshot.guild,["owner","admin"].contains(guild.role ?? "") {
                    invitationSection(guild:guild,snapshot:snapshot)
                } else if store.busy { ProgressView("Loading Guild…") }
                else { ContentUnavailableView("Invitations Unavailable",systemImage:"person.badge.plus") }
            }
            .navigationTitle("Add Members").navigationBarTitleDisplayMode(.inline)
            .overlay { successOverlay() }
            .toolbar {
                ToolbarItem(placement:.cancellationAction) {
                    Button("Close",systemImage:"xmark") { memberManage=false; inviteTarget=nil; store.dismissNotice() }
                        .labelStyle(.iconOnly).disabled(store.busy).accessibilityIdentifier("guild.members.add.close")
                }
            }
        }.interactiveDismissDisabled(store.busy)
    }

    private var manageSheet: some View {
        NavigationStack {
            Form {
                status
                if let snapshot=store.detail,let guild=snapshot.guild {
                    if ["owner","admin"].contains(guild.role ?? "") {
                        invitationSection(guild:guild,snapshot:snapshot)
                    }
                    if guild.role != "owner",let owner=sessionStore.userID {
                        Section { GuildReportButton(guildId:guild.id,kind:"guild",targetId:guild.id,owner:owner) }
                    }
                Section {
                    if snapshot.canClaim == true { Button("Claim Ownership") { confirm("Claim ownership of this guild?","claim",guild.id,nil) }.disabled(!canAct) }
                    if guild.role != "owner" {
                        Button(role:.destructive) { confirm("Leave this guild?","leave",guild.id,nil) } label: {
                            Text("Leave Guild").frame(maxWidth:.infinity,alignment:.center)
                        }.disabled(!canAct)
                    } else {
                        Button(role:.destructive) { confirm("Leave and relinquish ownership? An empty guild will be deleted.","resign",guild.id,nil) } label: {
                            Text("Leave & Relinquish Ownership").frame(maxWidth:.infinity,alignment:.center)
                        }.disabled(!canAct)
                    }
                } footer: {
                    if guild.role == "owner" { Text("Transfer ownership in Members, or relinquish it when leaving. An eligible member can claim ownership.") }
                }
                }
            }.navigationTitle("Manage Guild").navigationBarTitleDisplayMode(.inline)
                .overlay { successOverlay() }
                .toolbar {
                    ToolbarItem(placement:.cancellationAction) {
                        Button("Close",systemImage:"xmark") { manage=false; memberManage=false; inviteTarget=nil; store.dismissNotice() }
                            .labelStyle(.iconOnly).disabled(store.busy).accessibilityIdentifier("guild.manage.close")
                    }
                }
                .confirmationDialog(confirmTitle,isPresented:Binding(get:{confirmCommand != nil},set:{if !$0 { confirmCommand=nil }}),titleVisibility:.visible) {
                    Button("Confirm",role:.destructive) { if let command=confirmCommand { Task { await store.mutate(command) } };confirmCommand=nil }
                }
        }.interactiveDismissDisabled(store.busy)
    }
    private func editor(isEditing: Bool) -> some View {
        NavigationStack {
            Form {
                sheetFeedback(isEditing:isEditing,showsTagErrors:!isEditing)
                if !isEditing {
                    Section {
                        nameField
                        tagField.disabled(sheetLocked)
                    } footer: { tagFooter(editing:false) }
                    Section {
                        descriptionField
                    } footer: {
                        Text("Guilds are private, and membership never shares location.")
                    }
                    Section("Emblem") {
                        emblemRows
                    }.disabled(sheetLocked)
                } else {
                    Section {
                        nameField
                        descriptionField
                    } footer: {
                        Text("Guilds are private, and membership never shares location.")
                    }
                }
                if isEditing, let guild=store.detail?.guild,guild.role == "owner" {
                    Section {
                        NavigationLink(isActive:$identity) { identityEditor } label: {
                            HStack {
                                Text("Tag & Emblem")
                                Spacer()
                                if let badge=guild.identityBadge { GuildBadgeView(badge:badge, showsTag:true) }
                            }
                        }.disabled(sheetLocked).accessibilityIdentifier("guild.identity.open")
                    }
                }
            }
            .task(id:tagTaskKey(editing:false)) {
                if !isEditing { await checkTagAvailability(editing:false) }
            }
            .scrollDismissesKeyboard(.interactively)
            .navigationTitle(isEditing ? "Edit Guild" : "Create Guild")
            .navigationBarTitleDisplayMode(.inline)
            .overlay { successOverlay(visible:isEditing && !identity) }
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel", systemImage: "xmark") { landingSheet = nil; edit = false }
                        .labelStyle(.iconOnly).disabled(sheetLocked).accessibilityIdentifier("guild.editor.close")
                }
                ToolbarItemGroup(placement: .keyboard) {
                    Spacer()
                    Button("Done") { finishGuildTextEntry() }.accessibilityIdentifier("guild.editor.keyboard-done")
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(isEditing ? "Save" : "Create") {
                        submitSheet(GuildCommand(op: isEditing ? "edit" : "create_with_emblem", guildId: isEditing ? selected : nil,
                            requestId: UUID(), name: name, description: description, tag: isEditing ? nil : canonicalTag,
                            crest: isEditing ? nil : emblem.crest,
                            emblemColor: isEditing ? nil : emblem.color, emblemShape: isEditing ? nil : emblem.shape), isEditing: isEditing)
                    }
                    .disabled(!canAct || (isEditing && name == store.detail?.guild?.name && description == store.detail?.guild?.description) || (!isEditing && (!validGuildTag(tag) || tagKnownUnavailable(editing:false))) || name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || name.count > 80 || description.count > 500 || name.contains(where: { $0.isNewline }) || description.contains(where: { $0.isNewline }))
                    .buttonStyle(.borderedProminent)
                    .accessibilityIdentifier("guild.editor.save")
                }
            }
        }
        .interactiveDismissDisabled(sheetLocked)
    }
    private func resetIdentityFields(_ guild: GuildSummary? = nil) {
        renameConfirmation=false
        clearTagCheck()
        tag=guild?.tag ?? ""; emblem=guild?.emblem ?? GuildEmblem(legacy:.oak)
    }
    private var tagError:String? {
        guard store.retry == nil,let message=store.error else { return nil }
        let normalized=message.lowercased()
        return normalized.contains("tag is unavailable") || normalized.contains("different tag") ||
            normalized.contains("tag can be changed") ? message : nil
    }
    private func finishGuildTextEntry() {
        editorFocus=nil
        // The editor is hosted in a separate native sheet scene. Clear its
        // UIKit responder as well using the app's existing keyboard helper.
        dismissKeyboard()
    }
    private var nameField: some View {
        LabeledInputRow("Name") {
            TextField("Required",text:$name)
                .focused($editorFocus,equals:.name)
                .accessibilityIdentifier("Guild Name")
        }.disabled(sheetLocked)
    }
    private var descriptionField: some View {
        TextField("Description", text: $description, axis: .vertical)
            .lineLimit(2...5).focused($editorFocus,equals:.description).disabled(sheetLocked).accessibilityIdentifier("guild.editor.description")
    }
    private var tagField: some View {
        LabeledInputRow("Tag") {
            TextField("Required",text:$tag)
                .textInputAutocapitalization(.characters)
                .autocorrectionDisabled().focused($editorFocus,equals:.tag).submitLabel(.done)
                .onSubmit { finishGuildTextEntry() }
                .accessibilityIdentifier("Guild Tag")
                .onChange(of:canonicalTag) { _,_ in
                    if tagCheckScope?.tag != canonicalTag { clearTagCheck() }
                    if tagError != nil { store.error=nil }
                }
        }
    }
    @ViewBuilder private var emblemRows: some View {
        GuildEmblemPreview(emblem:emblem)
        Picker("Symbol",selection:$emblem.crest) {
            ForEach(GuildCrest.allCases) { choice in
                if choice == .stag {
                    if let image=GuildPickerIcons.stag {
                        Label { Text(choice.title) } icon: { Image(uiImage:image).renderingMode(.template) }.tag(choice)
                    } else { Text(choice.title).tag(choice) }
                } else {
                    Label(choice.title,systemImage:choice.symbol).tag(choice)
                }
            }
        }.accessibilityIdentifier("guild.emblem.symbol")
            .onChange(of:emblem.crest) { _,_ in finishGuildTextEntry() }
        Picker("Color",selection:$emblem.color) {
            ForEach(GuildEmblemColor.allCases) { choice in
                if let image=GuildPickerIcons.swatch(choice) {
                    Label { Text(choice.title) } icon: { Image(uiImage:image).renderingMode(.original) }.tag(choice)
                } else { Text(choice.title).tag(choice) }
            }
        }.accessibilityIdentifier("guild.emblem.color")
            .onChange(of:emblem.color) { _,_ in finishGuildTextEntry() }
        Picker("Shape",selection:$emblem.shape) {
            ForEach(GuildEmblemShape.allCases) { choice in
                Label(choice.title,systemImage:choice.symbol).tag(choice)
            }
        }.accessibilityIdentifier("guild.emblem.shape")
            .onChange(of:emblem.shape) { _,_ in finishGuildTextEntry() }
    }
    private func clearTagCheck() {
        tagCheckScope = nil; tagCheckResult = nil
    }
    private func tagKey(editing: Bool) -> GuildTagCheckKey? {
        guard scenePhase == .active, currentOwner, store.list != nil, !store.authorizationDenied,
              !store.mutationLocked, !store.busy, tagError == nil else { return nil }
        if editing {
            guard edit, identity, let guild = store.detail?.guild, guild.role == "owner", selected == guild.id else { return nil }
            return GuildTagCheckKey.make(owner:sessionStore.userID,guildID:guild.id,input:tag,currentTag:guild.tag)
        }
        guard landingSheet == .create else { return nil }
        return GuildTagCheckKey.make(owner:sessionStore.userID,guildID:nil,input:tag,currentTag:nil)
    }
    private func tagTaskKey(editing: Bool) -> TagCheckTaskKey {
        TagCheckTaskKey(scope:tagKey(editing:editing),retry:tagCheckRetry)
    }
    private func tagKnownUnavailable(editing: Bool) -> Bool {
        guard let key = tagKey(editing:editing), tagCheckScope == key else { return false }
        return tagCheckResult == .unavailable
    }
    private func checkTagAvailability(editing: Bool) async {
        guard let key = tagKey(editing:editing), tagError == nil,
              !(tagCheckScope == key && tagCheckResult != nil) else { return }
        tagCheckScope = key; tagCheckResult = nil
        do {
            try await Task.sleep(for:.milliseconds(900))
            guard !Task.isCancelled, tagKey(editing:editing) == key, !store.busy, tagError == nil else { return }
            let available = try await store.checkTag(key)
            guard !Task.isCancelled, tagKey(editing:editing) == key, tagCheckScope == key, tagError == nil else { return }
            tagCheckResult = available ? .available : .unavailable
        } catch {
            guard !Task.isCancelled, tagKey(editing:editing) == key, tagCheckScope == key, tagError == nil else { return }
            let message: String
            switch error as? APIError {
            case .http(429, _): message = "Too many checks. Try again later."
            case .http(400, _): message = "Choose a different tag."
            default: message = "Couldn’t check availability."
            }
            tagCheckResult = .failed(message)
        }
    }
    @ViewBuilder private func tagFooter(editing: Bool) -> some View {
        VStack(alignment:.leading,spacing:4) {
            Text("3–6 letters or digits, starting with a letter.")
            if let tagError {
                Text(tagError).foregroundStyle(.red).accessibilityIdentifier("guild.tag.error")
            } else if !tag.isEmpty && !validGuildTag(tag) {
                Text("Enter a valid tag.").foregroundStyle(.secondary).accessibilityIdentifier("guild.tag.format")
            } else if editing, validGuildTag(tag), canonicalTag == store.detail?.guild?.tag {
                Text("Current tag").foregroundStyle(.secondary).accessibilityIdentifier("guild.tag.current")
            } else if let key=tagKey(editing:editing) {
                switch tagCheckScope == key ? tagCheckResult : nil {
                case .available:
                    Label("Tag available",systemImage:"checkmark.circle.fill").foregroundStyle(.green)
                        .accessibilityIdentifier("guild.tag.available")
                case .unavailable:
                    Label("Tag unavailable",systemImage:"xmark.circle.fill").foregroundStyle(.red)
                        .accessibilityIdentifier("guild.tag.unavailable")
                case .failed(let message):
                    Text(message).foregroundStyle(.secondary).accessibilityIdentifier("guild.tag.check-error")
                    Button("Retry availability") { clearTagCheck(); tagCheckRetry=UUID() }
                        .buttonStyle(.borderless).accessibilityIdentifier("guild.tag.check-retry")
                case nil:
                    HStack(spacing:6) { ProgressView().controlSize(.small); Text("Checking tag…") }
                        .accessibilityElement(children:.combine).accessibilityIdentifier("guild.tag.checking")
                }
            } else {
                Text("Tags are unique and separate from invitations.")
            }
        }
    }
    @ViewBuilder private var identitySection: some View {
        Section {
            tagField
        } footer: { tagFooter(editing:true) }
        .disabled(sheetLocked)
        Section("Emblem") {
            emblemRows
        }.disabled(sheetLocked)
    }
    private var identityEditor: some View {
        Form {
            sheetFeedback(showsTagErrors:true)
            identitySection
            Section { } footer: {
                Text("Only owners can edit identity. Tags can change once every 24 hours. Invitations and membership stay the same.")
            }
        }.task(id:tagTaskKey(editing:true)) { await checkTagAvailability(editing:true) }
            .scrollDismissesKeyboard(.interactively)
            .navigationTitle("Tag & Emblem").navigationBarTitleDisplayMode(.inline)
            .navigationBarBackButtonHidden(sheetLocked)
            .toolbar {
                ToolbarItemGroup(placement:.keyboard) {
                    Spacer()
                    Button("Done") { finishGuildTextEntry() }.accessibilityIdentifier("guild.editor.keyboard-done")
                }
                ToolbarItem(placement:.confirmationAction) {
                    Button("Save") {
                        if let old=store.detail?.guild?.tag,old != canonicalTag { renameConfirmation=true }
                        else { saveIdentity() }
                    }.disabled(!canAct || store.detail?.guild?.role != "owner" || !validGuildTag(tag) || tagKnownUnavailable(editing:true) || (canonicalTag==store.detail?.guild?.tag && emblem==store.detail?.guild?.emblem))
                        .buttonStyle(.borderedProminent)
                        .accessibilityIdentifier("guild.identity.save")
                }
            }
            .confirmationDialog("Change this guild tag? The old tag is released immediately. Invitations and membership stay the same.",isPresented:$renameConfirmation,titleVisibility:.visible) {
                Button("Change Tag",role:.destructive) { saveIdentity() }
            }
            .onAppear { if store.retry == nil { resetIdentityFields(store.detail?.guild) } }
    }
    private func saveIdentity() {
        guard let id=selected, let guild=store.detail?.guild, guild.id==id, guild.role=="owner", validGuildTag(tag) else{return}
        let command=GuildCommand(op:"set_identity_with_emblem",guildId:id,requestId:UUID(),tag:canonicalTag,
            crest:emblem.crest,expectedTag:guild.tag,emblemColor:emblem.color,emblemShape:emblem.shape)
        submitSheet(command)
    }
    private func updatePrimary(_ id:String?) {
        guard canAct, id != store.list?.primaryGuildId else { return }
        Task { await store.mutate(GuildCommand(op:"set_primary",guildId:id,requestId:UUID())) }
    }
    private func issue(_ op:String,guild:String,target:String?=nil,token:String?=nil) {
        let command=GuildCommand(op:op,guildId:guild,targetId:target,requestId:UUID(),token:token)
        Task { await store.mutate(command) }
    }
    private func confirm(_ title:String,_ op:String,_ guild:String,_ target:String?) {
        confirmTitle=title;confirmCommand=GuildCommand(op:op,guildId:guild,targetId:target,requestId:UUID())
    }
}


private func guildInviteToken(_ text:String) -> UUID? {
    let raw=text.trimmingCharacters(in:.whitespacesAndNewlines)
    func randomToken(_ value: String) -> UUID? {
        guard let token = UUID(uuidString:value) else { return nil }
        let parts = token.uuidString.lowercased().split(separator:"-")
        guard parts.count == 5, parts[2].first == "4", let variant = parts[3].first, "89ab".contains(variant) else { return nil }
        return token
    }
    if let token=randomToken(raw) { return token }
    guard let url=URLComponents(string:raw),url.scheme=="https",url.host=="web.renfo.app",
          url.user==nil,url.password==nil,url.port==nil,url.query==nil,url.path=="/" || url.path.isEmpty,
          let fragment=url.fragment,fragment.hasPrefix("guild=") else { return nil }
    return randomToken(String(fragment.dropFirst("guild=".count)))
}
private func guildQRCode(_ value:String) -> UIImage? {
    let filter=CIFilter.qrCodeGenerator();filter.message=Data(value.utf8)
    guard let output=filter.outputImage?.transformed(by:CGAffineTransform(scaleX:8,y:8)),
          let image=CIContext().createCGImage(output,from:output.extent) else { return nil }
    return UIImage(cgImage:image)
}
