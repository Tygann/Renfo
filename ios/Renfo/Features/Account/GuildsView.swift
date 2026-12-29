import SwiftUI
import Supabase
import UIKit
import CoreImage.CIFilterBuiltins

struct GuildSummary: Decodable, Identifiable, Sendable {
    let id: String
    let name: String
    let description: String
    var role: String?
    var expiresAt: String?
}
struct GuildMember: Decodable, Identifiable, Sendable {
    let id: String
    let username: String
    var role: String?
}
struct GuildCommand: Encodable, Sendable {
    let op: String
    var guildId: String? = nil
    var targetId: String? = nil
    var requestId: UUID? = nil
    var name: String? = nil
    var description: String? = nil
    var token: String? = nil
    var after: String? = nil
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
private final class GuildScreenStore: ObservableObject {
    @Published var list: GuildResponse?
    @Published var detail: GuildResponse?
    @Published var preview: GuildSummary?
    @Published private(set) var previewToken: UUID?
    @Published var friends: [FriendPerson] = []
    @Published var friendError = false
    @Published var busy = false
    @Published var error: String?
    @Published var notice: String?
    @Published var retry: GuildCommand?
    @Published var shareCode: String?
    private var owner: String?
    private var generation = UUID()
    private var activeMutation: GuildCommand?
    @Published private(set) var selectedID: String?
    func reset(_ next: String? = nil) {
        generation = UUID(); owner = next; list = nil; detail = nil; preview = nil; previewToken = nil; friends = []
        friendError = false; busy = false; error = nil; notice = nil; retry = nil
        shareCode = nil; selectedID = nil; activeMutation = nil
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
        clearPreview(); notice = nil
    }
    func invalidateOwner(_ next: String?) {
        if owner != next { reset(next) }
    }
    func load(_ next: String?) async {
        invalidateOwner(next)
        guard next != nil, !busy else { return }
        await refresh()
    }
    func refresh() async {
        guard let owner, !busy else { return }
        let current = generation
        busy = true
        if retry == nil { error = nil }
        defer { if current == generation { busy = false } }
        do {
            let response = try await GuildsService.execute(GuildCommand(op: "list"), owner: owner)
            guard current == generation, !Task.isCancelled else { return }
            list = response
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
                        list = nil; closeDetail(); preview = nil; previewToken = nil
                    case .missingAuthToken:
                        list = nil; closeDetail(); preview = nil; previewToken = nil
                    default: break
                    }
                }
                self.error = "Guilds couldn’t refresh. Try again."
            }
        }
    }
    func select(_ id: String) async {
        guard !busy, owner != nil else { return }
        selectedID = id; detail = nil; shareCode = nil; friends = []; friendError = false
        await refresh()
    }
    func closeDetail() {
        selectedID = nil; detail = nil; shareCode = nil; friends = []; friendError = false
    }
    func loadFriends() async {
        guard let owner, !busy else { return }
        let current = generation
        busy = true; friendError = false
        defer { if current == generation { busy = false } }
        do {
            let response = try await FriendsService.execute(FriendCommand(op: "list"), owner: owner)
            if current == generation, !Task.isCancelled { friends = (response.people ?? []).filter { $0.status == .friend } }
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
    @discardableResult
    func mutate(_ command: GuildCommand) async -> Bool {
        guard let owner, !busy, retry == nil || retry?.requestId == command.requestId else { return false }
        let current = generation
        let wasRetry = retry != nil
        busy = true; error = nil; notice = nil; activeMutation = command
        defer { if current == generation { busy = false; activeMutation = nil } }
        do {
            let response = try await GuildsService.execute(command, owner: owner)
            guard current == generation else { return false }
            guard !Task.isCancelled, response.ok == true else { throw APIError.invalidResponse }
            retry = nil; activeMutation = nil
            notice = command.op == "create" ? "Guild created." : command.op == "accept_link" ? "Guild joined." : "Guild updated."
            if command.op == "create_link" { shareCode = command.token }
            if command.op == "revoke_link" { shareCode = nil }
            if command.op == "accept_link" { clearPreview() }
            if command.op == "leave" || command.op == "resign" { closeDetail() }
            busy = false
            await refresh()
            return current == generation
        } catch {
            guard current == generation else { return false }
            switch error as? APIError {
            case .missingAuthToken:
                // No request was made; an already ambiguous earlier request must
                // retain its receipt key until the same owner can retry.
                retry = wasRetry ? command : nil
                list = nil; closeDetail(); preview = nil; previewToken = nil
            case .http(let status, _) where status == 401 || status == 403:
                retry = wasRetry ? command : nil
                list = nil; closeDetail(); preview = nil; previewToken = nil
            case .http(let status, _) where status < 500 && status != 408:
                retry = nil
                if status == 404 { closeDetail() }
                if command.op == "accept_link" { clearPreview() }
            default: retry = command
            }
            self.error = (error as? APIError)?.errorDescription ?? "The update couldn’t be confirmed. Retry the same request."
            return false
        }
    }
    func clearRetry() { retry = nil; error = nil }
}

struct GuildsView: View {
    @EnvironmentObject private var sessionStore: SessionStore
    @Environment(\.scenePhase) private var scenePhase
    @StateObject private var store = GuildScreenStore()
    @State private var name = ""
    @State private var description = ""
    @State private var code = ""
    @State private var landingSheet: LandingSheet?
    @State private var preserveLandingFeedback = false
    @State private var edit = false
    @State private var selected: String?
    @State private var confirmCommand: GuildCommand?
    @State private var confirmTitle = ""

    private enum LandingSheet: String, Identifiable {
        case join, create
        var id: String { rawValue }
    }
    private var canAct: Bool { sessionStore.userID != nil && store.list != nil && !store.busy && store.retry == nil }
    private var canOpen: Bool { sessionStore.userID != nil && store.list != nil && canAct }
    private var centeredEmpty: Bool {
        sessionStore.userID != nil && store.error == nil && store.retry == nil &&
            store.list?.guilds?.isEmpty == true && store.list?.invites?.isEmpty == true
    }
    private var sheetLocked: Bool { store.busy || store.retry != nil }

    var body: some View {
        VStack(spacing: 0) {
            if centeredEmpty {
                if landingSheet == nil, let notice = store.notice {
                    Label(notice, systemImage: "checkmark.circle")
                        .foregroundStyle(.secondary).padding()
                }
                CenteredAccountPlaceholder(identifier: "guild.empty.viewport") { emptyPlaceholder }
            } else {
                guildList
            }
        }
        .accessibilityHidden(landingSheet != nil || selected != nil)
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
            if sheet == .join { joinSheet }
            else { editor(isEditing: false) }
        }
        .navigationDestination(isPresented: Binding(get: { selected != nil }, set: { if !$0 { selected=nil; store.closeDetail() } })) { detailView }
        .refreshable { await store.refresh() }
        .task(id: "\(sessionStore.userID ?? ""):\(scenePhase)") {
            if scenePhase == .active { await store.load(sessionStore.userID) }
            else if scenePhase == .background { suspendPrivateScreen() }
        }
        // A sheet on unfolded Duo can outlive a task scheduled for the
        // background phase. Invalidate it synchronously before suspension,
        // while retaining only the same-owner mutation receipt for recovery.
        .onReceive(NotificationCenter.default.publisher(for: UIApplication.willResignActiveNotification)) { _ in
            if landingSheet != nil || edit { suspendPrivateScreen() }
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .background || (phase == .inactive && (landingSheet != nil || edit)) {
                suspendPrivateScreen()
            }
        }
        .onChange(of: sessionStore.userID) { _, next in
            selected = nil; landingSheet = nil; edit = false; clearLandingDraft(); store.invalidateOwner(next)
        }
        .onChange(of: code) { _, _ in if landingSheet == .join { store.clearPreview() } }
        .onChange(of: store.selectedID) { _, next in if next == nil { selected = nil } }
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
            } else if let snapshot = store.list {
                if let invitations = snapshot.invites, !invitations.isEmpty {
                    Section("Invitations") {
                        ForEach(invitations) { invite in
                            VStack(alignment: .leading, spacing: 8) {
                                Text(invite.name).font(.headline)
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
                            Button { selected = guild.id; Task { await store.select(guild.id) } } label: {
                                VStack(alignment: .leading) {
                                    Text(guild.name)
                                    Text(guild.role?.capitalized ?? "").font(.caption).foregroundStyle(.secondary)
                                }
                            }.disabled(!canAct).accessibilityIdentifier("guild.row.\(guild.id)")
                        }
                        if snapshot.hasMoreGuilds == true {
                            Button("Load More Guilds") { Task { await store.moreGuilds() } }.disabled(!canAct)
                        }
                    } header: {
                        if snapshot.invites?.isEmpty == false { Text("Your Guilds") }
                    }
                }
            } else if store.busy || store.error == nil {
                ProgressView("Loading Guilds…").frame(maxWidth: .infinity).listRowSeparator(.hidden)
                    .accessibilityIdentifier("guild.loading")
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
        preserveLandingFeedback = true
        selected = nil; landingSheet = nil; edit = false
        clearLandingDraft(); store.suspend()
    }

    private func open(_ sheet: LandingSheet) {
        guard canOpen else { return }
        preserveLandingFeedback = false; clearLandingDraft(); store.beginSheet(); landingSheet = sheet
    }
    private func clearLandingDraft() {
        name = ""; description = ""; code = ""; store.clearPreview(clearError: false)
    }
    private func landingDismissed() {
        clearLandingDraft()
        // A server-confirmed update may still have a failed list refresh. Keep
        // that actual recovery visible after success dismisses the sheet.
        if !preserveLandingFeedback { store.clearPreview() }
        preserveLandingFeedback = false
    }

    @ViewBuilder private var status: some View {
        if store.error != nil || store.retry != nil {
            Section {
                Text(store.error ?? "The update couldn’t be confirmed. Retry the same request.").foregroundStyle(.secondary)
                if let retry = store.retry {
                    Button("Retry Update") { Task { await store.mutate(retry) } }
                }
                if store.retry == nil || !["create", "accept_link"].contains(store.retry?.op ?? "") {
                    Button("Refresh") { store.clearRetry(); Task { await store.refresh() } }
                        .accessibilityIdentifier("guild.refresh")
                }
            }.disabled(store.busy)
        }
        if let notice=store.notice { Label(notice,systemImage:"checkmark.circle").foregroundStyle(.secondary) }
    }

    @ViewBuilder private func sheetFeedback(isEditing: Bool = false) -> some View {
        if store.busy { ProgressView("Working…").frame(maxWidth: .infinity).accessibilityIdentifier("guild.sheet.busy") }
        if store.error != nil || store.retry != nil {
            Section {
                Text(store.error ?? "The update couldn’t be confirmed. Retry the same request.")
                    .foregroundStyle(.secondary)
                    .accessibilityIdentifier("guild.sheet.error")
                if let retry = store.retry {
                    Button("Retry Update") { submitSheet(retry, isEditing: isEditing) }
                        .disabled(store.busy).accessibilityIdentifier("guild.sheet.retry")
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
                if isEditing { edit = false } else { preserveLandingFeedback = true; landingSheet = nil }
            }
        }
    }
    private var detailView: some View {
        List {
            if !edit { status }
            if let snapshot=store.detail,let guild=snapshot.guild {
                Section {
                    Text(guild.description.isEmpty ? "No description" : guild.description)
                    if guild.role != "owner", let owner = sessionStore.userID { GuildReportButton(guildId:guild.id,kind:"guild",targetId:guild.id,owner:owner) }
                }
                if let owner=sessionStore.userID {
                    Section {
                        NavigationLink { GuildFeedView(guild:guild,owner:owner) } label: { Label("Guild Feed",systemImage:"text.bubble") }
                        NavigationLink { GuildEventsView(guild:guild,owner:owner) } label: { Label("Guild Events",systemImage:"calendar") }
                    }
                }
                Section("Members") {
                    ForEach(snapshot.members ?? []) { member in
                        VStack(alignment:.leading) {
                        HStack {
                            VStack(alignment:.leading) { Text(member.username); Text(member.role?.capitalized ?? "").font(.caption).foregroundStyle(.secondary) }
                            Spacer()
                            if ["owner","admin"].contains(guild.role ?? ""), member.id.lowercased() != sessionStore.userID?.lowercased(), member.role != "owner" {
                                Menu {
                                    if guild.role == "owner" {
                                        Button(member.role == "admin" ? "Demote to Member" : "Promote to Admin") { issue(member.role == "admin" ? "demote":"promote",guild:guild.id,target:member.id) }
                                        Button("Transfer Ownership") { confirm("Transfer ownership to \(member.username)?", "transfer", guild.id,member.id) }
                                    }
                                    if guild.role == "owner" || member.role != "admin" {
                                        Button("Remove Member",role:.destructive) { confirm("Remove \(member.username)?","remove",guild.id,member.id) }
                                    }
                                } label: { Image(systemName:"ellipsis.circle") }.disabled(!canAct).accessibilityLabel("Manage \(member.username)")
                            }
                        }
                        if let owner = sessionStore.userID, member.id.lowercased() != owner.lowercased() {
                            HStack {
                                GuildReportButton(guildId:guild.id,kind:"member",targetId:member.id,owner:owner,targetLabel:member.username)
                                Button("Block \(member.username)",role:.destructive) {
                                    confirm("Block \(member.username)? This removes any friendship and stops direct shared location. You can unblock in Friends.","block_member",guild.id,member.id)
                                }.disabled(!canAct)
                            }.buttonStyle(.borderless).font(.caption)
                        }
                        }
                    }
                    if snapshot.hasMoreMembers == true { Button("Load More") { Task { await store.moreMembers() } }.disabled(!canAct) }
                }
                if ["owner","admin"].contains(guild.role ?? "") {
                    Section("Invite Members") {
                        Button("Load Friends") { Task { await store.loadFriends() } }.disabled(!canAct)
                        if store.friendError { Text("Friends unavailable. Try again."); }
                        ForEach(store.friends) { friend in
                            Button { issue("invite",guild:guild.id,target:friend.id) } label: { Label(friend.username,systemImage:"person.badge.plus") }.disabled(!canAct)
                        }
                        ForEach(snapshot.pendingInvites ?? []) { invite in
                            HStack { Text(invite.username); Spacer(); Button("Cancel Invite",role:.destructive) { issue("cancel_invite",guild:guild.id,target:invite.id) }.disabled(!canAct) }
                        }
                        Button("Create One-Time Invitation") { issue("create_link",guild:guild.id,token:UUID().uuidString) }.disabled(!canAct)
                        if let share=store.shareCode {
                            if let url=URL(string:"https://web.renfo.app/#guild=\(share)") {
                                if let image=guildQRCode(url.absoluteString) {
                                    Image(uiImage:image).interpolation(.none).resizable().scaledToFit().frame(maxWidth:180).accessibilityHidden(true)
                                }
                                ShareLink(item:url) { Label("Share Invitation",systemImage:"square.and.arrow.up") }
                            }
                            Text("Expires in 24 hours or after one person joins.").font(.caption)
                            Button("Revoke Code",role:.destructive) { issue("revoke_link",guild:guild.id,token:share) }.disabled(!canAct)
                        }
                    }
                    Section { Button("Edit Guild") { store.beginSheet(); name=guild.name; description=guild.description; edit=true }.disabled(!canAct) }
                }
                Section {
                    if snapshot.canClaim == true { Button("Claim Ownership") { confirm("Claim ownership of this guild?","claim",guild.id,nil) }.disabled(!canAct) }
                    if guild.role != "owner" { Button("Leave Guild",role:.destructive) { confirm("Leave this guild?","leave",guild.id,nil) }.disabled(!canAct) }
                    else {
                        Text("Transfer ownership to another member, or relinquish ownership when leaving. An eligible member may claim it.").font(.caption).foregroundStyle(.secondary)
                        Button("Leave & Relinquish Ownership",role:.destructive) { confirm("Leave and relinquish ownership? An empty guild will be deleted.","resign",guild.id,nil) }.disabled(!canAct)
                    }
                }
            } else if store.busy { ProgressView("Loading Guild") } else { ContentUnavailableView("Guild Unavailable", systemImage: "shield", description: Text("This guild is no longer available. Return to Guilds to refresh.")) }
        }
        .navigationTitle(store.detail?.guild?.name ?? "Guild")
        .refreshable { await store.refresh() }
        .sheet(isPresented:$edit) { editor(isEditing:true) }
        .confirmationDialog(confirmTitle,isPresented:Binding(get:{confirmCommand != nil},set:{if !$0 { confirmCommand=nil }}),titleVisibility:.visible) {
            Button("Confirm",role:.destructive) { if let command=confirmCommand { Task { await store.mutate(command) } };confirmCommand=nil }
        }
    }
    private func editor(isEditing: Bool) -> some View {
        NavigationStack {
            Form {
                sheetFeedback(isEditing: isEditing)
                Section {
                    TextField("Guild Name", text: $name).disabled(sheetLocked)
                    TextField("Description", text: $description, axis: .vertical).lineLimit(2...5).disabled(sheetLocked)
                } footer: {
                    Text("Guilds are private, and membership never shares location.")
                }
            }
            .navigationTitle(isEditing ? "Edit Guild" : "Create Guild")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel", systemImage: "xmark") { landingSheet = nil; edit = false }
                        .labelStyle(.iconOnly).disabled(sheetLocked).accessibilityIdentifier("guild.editor.close")
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button("Save") {
                        submitSheet(GuildCommand(op: isEditing ? "edit" : "create", guildId: isEditing ? selected : nil,
                            requestId: UUID(), name: name, description: description), isEditing: isEditing)
                    }
                    .disabled(!canAct || name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || name.count > 80 || description.count > 500 || name.contains(where: { $0.isNewline }) || description.contains(where: { $0.isNewline }))
                    .accessibilityIdentifier("guild.editor.save")
                }
            }
        }
        .interactiveDismissDisabled(sheetLocked)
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
