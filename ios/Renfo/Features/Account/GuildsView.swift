import SwiftUI
import Supabase
import UIKit
import CoreImage.CIFilterBuiltins

struct GuildMember: Decodable, Identifiable, Sendable {
    let id: String
    let username: String
    var role: String?
    var title: String?
    var avatarURL:String?
    enum CodingKeys:String,CodingKey { case id,username,role,title; case avatarURL="avatar_url" }
    var displayPill: String? { title ?? (["owner","admin"].contains(role ?? "") ? role?.capitalized : nil) }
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
    // Shared with the Account-owned store so an interrupted directory receipt
    // survives closing a sheet or leaving/re-entering Guilds for the same owner.
    let directoryActions=GuildDirectoryActions()
    let activityDraft=GuildActivityDraftJournal()
    // Scoped activity stores retain settled content on an ordinary child pop.
    // They are purged with detail authorization, owner, guild, or suspension.
    let feedActivity=GuildFeedStore()
    let eventActivity=GuildEventsStore()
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
    @Published private(set) var titleConflict = false
    @Published var shareCode: String?
    @Published private(set) var authorizationDenied = false
    @Published private(set) var detailUnavailable = false
    @Published private(set) var activityAccessNeedsRevalidation=false
    private(set) var owner: String?
    private var landingWork: Task<Void, Never>?
    private var landingEntered = false
    private var generation = UUID()
    private var activeMutation: GuildCommand?
    var mutationLocked:Bool { activeMutation != nil || retry != nil }
    @Published private(set) var selectedID: String?

    init() {
        feedActivity.onAccessDenied={ [weak self] owner,guild in self?.suspendActivityAccess(owner:owner,guild:guild,denied:.feed) }
        eventActivity.onAccessDenied={ [weak self] owner,guild in self?.suspendActivityAccess(owner:owner,guild:guild,denied:.events) }
    }
    /// An activity endpoint's definitive denial is not a transient refresh
    /// error. Keep the denied section's honest error but discard all other
    /// fetched private data before another segment can render it.
    private func suspendActivityAccess(owner:String,guild:String,denied:GuildHubTab) {
        guard self.owner == owner,selectedID == guild,var identity=detail?.guild,identity.id == guild else{return}
        activityAccessNeedsRevalidation=true
        Task{await GuildEventReminder.cancelGuild(owner:owner,guild:guild)}
        if denied == .feed {eventActivity.invalidate()} else {feedActivity.invalidate()}
        identity.role=nil
        detail=GuildResponse(guild:identity)
        shareCode=nil;friends=[];friendError=false;friendsLoaded=false;dismissNotice()
        activityDraft.clear()
    }
    /// Only a fresh authorization-bearing detail response for this exact
    /// owner and guild can reopen another segment. No command is replayed.
    @discardableResult func revalidateActivityMembership(_ guild:String,owner:String) async -> Bool {
        guard activityAccessNeedsRevalidation,self.owner == owner,selectedID == guild,!busy,!mutationLocked else{return false}
        let token=generation
        busy=true;error=nil
        defer{if generation == token {busy=false}}
        do {
            let fresh=try await GuildsService.execute(GuildCommand(op:"detail",guildId:guild),owner:owner)
            guard token == generation,self.owner == owner,selectedID == guild,activityAccessNeedsRevalidation,!Task.isCancelled else{return false}
            guard fresh.guild?.id == guild,["owner","admin","member"].contains(fresh.guild?.role ?? ""),fresh.members != nil else {throw APIError.invalidResponse}
            feedActivity.invalidate();eventActivity.invalidate()
            detail=fresh;detailUnavailable=false;activityAccessNeedsRevalidation=false
            return true
        } catch {
            guard token == generation,self.owner == owner,selectedID == guild,!Task.isCancelled else{return false}
            if GuildContentService.restricted(error) {
                Task{await GuildEventReminder.cancelGuild(owner:owner,guild:guild)}
                closeDetail();detailUnavailable=true
                if case .missingAuthToken? = error as? APIError {authorizationDenied=true;list=nil}
                if case .http(401,_)? = error as? APIError {authorizationDenied=true;list=nil}
                self.error="That guild is no longer available."
            } else {
                self.error="Guild membership couldn’t be confirmed. Try again."
            }
            return false
        }
    }
    func reset(_ next: String? = nil) {
        feedActivity.invalidate(); eventActivity.invalidate()
        if owner != next { directoryActions.reset(next); activityDraft.clear() }
        generation = UUID(); landingWork?.cancel(); landingWork = nil; landingEntered = false
        owner = next; list = nil; detail = nil; preview = nil; previewToken = nil; friends = []
        friendError = false; friendsLoaded=false; busy = false; error = nil; dismissNotice(); retry = nil
        shareCode = nil; selectedID = nil; activeMutation = nil; titleConflict=false; authorizationDenied = false; detailUnavailable = false;activityAccessNeedsRevalidation=false
    }
    // Hide private content when backgrounded, but keep a same-owner interrupted
    // mutation journal in memory so recovery cannot accidentally make a new guild.
    func suspend() {
        let pending = retry ?? activeMutation
        let currentOwner = owner
        if activityDraft.owner == currentOwner,activityDraft.route != nil, currentOwner != nil {
            activityDraft.suspended=true
        } else { activityDraft.clear() }
        directoryActions.suspend(currentOwner)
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
        #if DEBUG && targetEnvironment(simulator)
        // Model an interrupted earlier edit entering landing recovery, without
        // issuing a real mutation or bypassing the actual recovery controls.
        if !alreadyEntered, UITestFixtures.enabled, UITestFixtures.scenario == "guild-unified-landing-recovery", next == UITestFixtures.userID {
            retry = GuildCommand(op:"edit_guild_details",guildId:"33333333-3333-4333-8333-333333333333",requestId:UUID(uuidString:"55555555-5555-4555-8555-555555555555"),name:"Recovered Guild",description:"Recovered notes",expectedName:"Fixture Guild",expectedDescription:"" )
            error = "The update couldn’t be confirmed. Retry the same request."
        }
        #endif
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
    func cancelAccountEntryRead() {
        guard activeMutation == nil,retry == nil else{return}
        generation=UUID();landingWork?.cancel();landingWork=nil;busy=false
        closeDetail()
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
            // A confirmed different primary ends the previous visibility
            // scope. Never replay its ambiguous receipt against a new guild.
            if let pending=retry,pending.op == "set_badge_visibility",pending.guildId != response.primaryGuildId {
                retry=nil;error=nil
            }
            authorizationDenied = false
            if let id = selectedID {
                do {
                    let next = try await GuildsService.execute(GuildCommand(op: "detail", guildId: id), owner: owner)
                    guard current == generation, !Task.isCancelled, selectedID == id else { return }
                    if !activityAccessNeedsRevalidation {detail = next; detailUnavailable = false}
                } catch APIError.http(let status, _) where status == 401 || status == 403 || status == 404 {
                    guard current == generation else { return }
                    Task{await GuildEventReminder.cancelGuild(owner:owner,guild:id)}
                    closeDetail(); detailUnavailable = true
                    if status == 401 { authorizationDenied = true; list = nil }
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
        if selectedID != id { feedActivity.invalidate(); eventActivity.invalidate() }
        selectedID = id; detail = nil; detailUnavailable = false; shareCode = nil; friends = []; friendError = false; friendsLoaded=false; dismissNotice()
        await refresh()
    }
    struct SwitchCandidate {
        fileprivate let owner:String
        fileprivate let id:String
        fileprivate let generation:UUID
        fileprivate let response:GuildResponse
    }
    // Fresh authorization without clearing the currently displayed guild.
    // The caller commits only while its picker and owner are still current.
    func prepareSwitch(_ id:String, resolvingAccountEntry:Bool=false) async -> SwitchCandidate? {
        guard let owner,!busy,retry == nil,!authorizationDenied,list != nil else{return nil}
        let token=generation
        if resolvingAccountEntry {detailUnavailable=false}
        busy=true;error=nil
        defer{if generation == token {busy=false}}
        do {
            let response=try await GuildsService.execute(GuildCommand(op:"detail",guildId:id),owner:owner)
            guard generation == token,self.owner == owner,!Task.isCancelled else{return nil}
            guard response.guild?.id == id else{throw APIError.invalidResponse}
            return SwitchCandidate(owner:owner,id:id,generation:token,response:response)
        } catch {
            guard generation == token,self.owner == owner,!Task.isCancelled else{return nil}
            switch error as? APIError {
            case .missingAuthToken,.http(401,_):
                authorizationDenied=true;list=nil;closeDetail();detailUnavailable=true
            case .http(403,_),.http(404,_):
                if resolvingAccountEntry {closeDetail();detailUnavailable=true}
                self.error="That guild is no longer available."
            default:self.error="Guild details couldn’t refresh. Try again."
            }
            return nil
        }
    }
    @discardableResult func commitSwitch(_ candidate:SwitchCandidate)->Bool {
        guard owner == candidate.owner,generation == candidate.generation,!authorizationDenied,
              !busy,retry == nil,candidate.response.guild?.id == candidate.id else{return false}
        if selectedID != candidate.id {feedActivity.invalidate();eventActivity.invalidate()}
        selectedID=candidate.id;detail=candidate.response;detailUnavailable=false;activityAccessNeedsRevalidation=false
        shareCode=nil;friends=[];friendError=false;friendsLoaded=false;dismissNotice();error=nil
        return true
    }
    // An open same-owner draft survives suspension, while all fetched private
    // content is purged. Reauthorize the editor from a fresh scoped detail read.
    @discardableResult
    func revalidateEdit(_ id: String) async -> Bool {
        // Account may already be warming the same landing snapshot as the
        // presented editor resumes. Await that exact scoped task rather than
        // silently returning while its private reads are still in flight.
        if let pending = landingWork { await pending.value }
        guard !Task.isCancelled, let owner, !authorizationDenied else { return false }
        if list == nil { await refresh() }
        guard !Task.isCancelled, owner == self.owner, list != nil, !busy, !authorizationDenied else { return false }
        let current = generation
        busy = true; detail = nil; detailUnavailable = false
        defer { if current == generation { busy = false } }
        do {
            let response = try await GuildsService.execute(GuildCommand(op:"detail",guildId:id),owner:owner)
            guard current == generation, owner == self.owner, !Task.isCancelled else { return false }
            guard response.guild?.id == id else { throw APIError.invalidResponse }
            if selectedID != id { feedActivity.invalidate(); eventActivity.invalidate() }
            selectedID=id; detail=response
            if retry == nil { error=nil }
            return true
        } catch {
            guard current == generation, owner == self.owner, !Task.isCancelled else { return false }
            switch error as? APIError {
            case .missingAuthToken, .http(401, _):
                authorizationDenied=true;list=nil;closeDetail();detailUnavailable=true
            case .http(403, _), .http(404, _):
                closeDetail();detailUnavailable=true
            default: break
            }
            if retry == nil { self.error="Guild details couldn’t refresh. Try again." }
            return false
        }
    }
    func closeDetail() {
        feedActivity.invalidate(); eventActivity.invalidate()
        selectedID = nil; detail = nil; activityAccessNeedsRevalidation=false; shareCode = nil; friends = []; friendError = false; friendsLoaded=false; dismissNotice()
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
            guard current == generation, selectedID == id, !activityAccessNeedsRevalidation,!Task.isCancelled else { return }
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
        guard !activityAccessNeedsRevalidation,let owner, !busy, retry == nil || retry?.requestId == command.requestId else { return false }
        if command.op == "set_badge_visibility",list?.primaryGuildId != command.guildId {return false}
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
            case "set_badge_visibility":
                message=command.visible == true ? "Guild badge shared." : "Guild badge hidden."
                // Only the successful, current receipt may change the scoped
                // store. A local Toggle intent never authorizes sharing.
                if let id=command.guildId,let visible=command.visible,list?.primaryGuildId == id {
                    list?.badgeVisible=visible
                }
            case "set_identity", "set_identity_with_emblem": message="Guild identity updated."
            case "set_member_title":
                message="Title updated."; titleConflict=false
                // Only reflect a confirmed receipt, never an optimistic role/title edit.
                if detail?.guild?.id == command.guildId,
                   let index=detail?.members?.firstIndex(where:{$0.id == command.targetId}) {
                    detail?.members?[index].title=command.title
                }
                if activityDraft.route == .members { activityDraft.clear() }
            case "invite": message="Invitation sent."
            case "create_link": message="Invitation link created."
            default: message="Guild updated."
            }
            if command.op == "create_link" { shareCode = command.token }
            if command.op == "revoke_link" { shareCode = nil }
            if command.op == "accept_link" { clearPreview() }
            if command.op == "leave" || command.op == "resign" {
                if let guildID=command.guildId {Task{await GuildEventReminder.cancelGuild(owner:owner,guild:guildID)}}
                closeDetail()
            }
            busy = false
            await refresh()
            guard current == generation else { return false }
            // A fresh snapshot may revoke the old primary or independently
            // change its visibility; do not announce the stale action as the
            // current privacy setting. A verified receipt remains successful.
            if command.op == "set_badge_visibility",
               (list?.primaryGuildId != command.guildId || list?.badgeVisible != command.visible) {return true}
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
                if status == 404 { closeDetail(); detailUnavailable = true }
                if command.op == "accept_link" { clearPreview() }
            default: retry = command
            }
            if command.op == "set_member_title" {
                if retry == nil { activityDraft.memberTitle?.receipt=nil }
                if case .http(409, _) = error as? APIError { titleConflict=true }
                if authorizationDenied || detailUnavailable {
                    // A revoked owner or membership cannot recover this private
                    // command. Only the current authorized actor can retry.
                    retry=nil; activityDraft.clear()
                }
                if case .http(400, let message) = error as? APIError, message == "Invalid Guilds request." {
                    self.error="Member titles aren’t available yet. Your changes are still here; try again later."
                } else {
                    self.error=(error as? APIError)?.errorDescription ?? "The update couldn’t be confirmed. Retry the same request."
                }
            } else if (command.updatesEmblem || command.op == "edit_guild_details"), let apiError = error as? APIError, case .http(400, let message) = apiError,
               message == "Invalid Guilds request." {
                // A pre-emblem service rejects the explicit alias without a
                // mutation. Never silently retry a legacy write.
                self.error = command.op == "edit_guild_details" ? "Unified guild editing isn’t available yet. Your changes are still here; try again later." : "Guild emblem customization isn’t available yet. Your changes are still here; try again later."
            } else {
                self.error = (error as? APIError)?.errorDescription ?? "The update couldn’t be confirmed. Retry the same request."
            }
            return false
        }
    }
    func clearRetry() { retry = nil; error = nil; titleConflict=false }
    func refreshAfterDiscardableFailure() async {
        guard retry?.requiresExactReceiptRecovery != true else { return }
        clearRetry()
        await refresh()
    }
}

// Navigation destinations subscribe directly to the shared private screen
// store. They must not depend on the off-screen list re-rendering after a write.
private struct GuildObservedDestination<Content:View>:View {
    @ObservedObject var store:GuildScreenStore
    @ViewBuilder var content:() -> Content
    var body: some View { content() }
}

// The inline title editor and live preview must observe the draft directly,
// even while the underlying hub is hidden behind the native member push.
private struct GuildObservedMemberDestination<Content:View>:View {
    @ObservedObject var store:GuildScreenStore
    @ObservedObject var journal:GuildActivityDraftJournal
    @ViewBuilder var content:() -> Content
    var body: some View { content() }
}

// Read scene phase from the actual sheet, not the presenter behind the
// navigation destination. UIKit notifications cover app-switch transitions
// even when SwiftUI defers an environment update to an obscured view.
private struct GuildEditorLifecycle: ViewModifier {
    @Environment(\.scenePhase) private var phase
    let becameActive: () -> Void
    let suspended: () -> Void
    func body(content: Content) -> some View {
        content
            .onChange(of:phase,initial:true) { _,next in
                if next == .active { becameActive() }
                else { suspended() }
            }
            .onReceive(NotificationCenter.default.publisher(for:UIApplication.didBecomeActiveNotification)) { _ in becameActive() }
            .onReceive(NotificationCenter.default.publisher(for:UIApplication.willResignActiveNotification)) { _ in suspended() }
    }
}

// Ephemeral navigation/draft journal. No fetched guild, posts, events, or
// member objects survive suspend. The scope is validated before restoration.
@MainActor
final class GuildActivityDraftJournal: ObservableObject {
    enum Route: String, Hashable, Identifiable { case feed, events, members; var id: String { rawValue } }
    struct Feed {
        var body: String
        var itemID: String?
        var revision: Int?
        var receipt: GuildContentCommand?
        var photoData: Data? = nil
        var photoID: String? = nil
        var photoUploaded = false
        var photoAttempted = false
    }
    struct Event {
        var title: String
        var festival: Int?
        var starts: Date
        var ends: Date
        var zone: String
        var spot: String
        var itemID: String?
        var revision: Int?
        var receipt: GuildEventCommand?
        var meetingPoint: GuildMeetingPoint? = nil
    }
    struct MemberTitle {
        let memberID: String
        var expected: String?
        var input: String
        var receipt: GuildCommand? = nil
    }
    @Published var memberTitle: MemberTitle?
    @Published private(set) var owner: String?
    @Published private(set) var guildID: String?
    @Published private(set) var route: Route?
    var feed: Feed?
    var event: Event?
    @Published var suspended = false
    var presentationID = UUID()
    @Published var automaticRestore = true
    var hasReceipt: Bool { feed?.receipt != nil || event?.receipt != nil || memberTitle?.receipt != nil }
    func userLeftRoute() {
        if hasReceipt { suspended=true;automaticRestore=false }
        else { clear() }
    }
    func matches(_ owner: String?, _ guild: String, _ route: Route) -> Bool {
        owner != nil && self.owner == owner && guildID == guild && self.route == route
    }
    func begin(_ owner: String, _ guild: String, _ route: Route) {
        clear()
        self.owner = owner; guildID = guild; self.route = route
    }
    func clear() {
        presentationID=UUID();owner=nil; guildID=nil; route=nil; feed=nil; event=nil; memberTitle=nil; suspended=false;automaticRestore=true
    }
}

// One activity selector is shared by the three inline activities.
enum GuildHubTab: String, CaseIterable, Identifiable, Hashable {
    case feed = "Feed", events = "Events", members = "Members"
    var id: String { rawValue }
}

/// Keep one native glass surface and one persistent selection capsule.
/// Only the capsule's offset animates. The selection binding changes
/// immediately, without animating the activity's rows or rebuilding glass.
private struct GuildGlassActivityPicker: View {
    @Binding var selection: GuildHubTab
    @Environment(\.colorScheme) private var colorScheme
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize

    var body: some View {
        if #available(iOS 26.0, *), !dynamicTypeSize.isAccessibilitySize {
            HStack(spacing:0) {
                ForEach(GuildHubTab.allCases) { tab in
                    Button {
                        selection=tab
                    } label: {
                        Text(tab.rawValue)
                            .font(.subheadline.weight(.semibold))
                            .multilineTextAlignment(.center)
                            .fixedSize(horizontal:false,vertical:true)
                            .padding(.horizontal,4)
                            .padding(.vertical,4)
                            .frame(maxWidth:.infinity,minHeight:44)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.plain)
                    .accessibilityAddTraits(selection == tab ? .isSelected : [])
                }
            }
            .padding(.horizontal,3)
            .background {
                ZStack(alignment:.topLeading) {
                    // The glass is visually 40 points at normal text size;
                    // the actual accessible buttons remain at least 44.
                    Color.clear
                        .glassEffect(.regular,in:.capsule)
                        .padding(.vertical,2)
                    GeometryReader { proxy in
                        let width=max(0,(proxy.size.width-6)/CGFloat(GuildHubTab.allCases.count))
                        let index=GuildHubTab.allCases.firstIndex(of:selection) ?? 0
                        Capsule()
                            .fill(Color.primary.opacity(colorScheme == .dark ? 0.20 : 0.10))
                            .frame(width:width,height:max(0,proxy.size.height-10))
                            .offset(x:3+CGFloat(index)*width,y:5)
                            .animation(reduceMotion ? nil : .easeOut(duration:0.16),value:selection)
                    }
                }
                .allowsHitTesting(false)
                .accessibilityHidden(true)
            }
            .accessibilityElement(children:.contain)
            .accessibilityLabel("Guild Activity")
            .accessibilityIdentifier("guild.hub.segments")
        } else {
            Picker("Guild Activity",selection:$selection) {
                ForEach(GuildHubTab.allCases) { tab in Text(tab.rawValue).tag(tab) }
            }
            .pickerStyle(.segmented)
            .accessibilityIdentifier("guild.hub.segments")
        }
    }
}

@MainActor
struct GuildHubContext {
    let guild: GuildSummary
    let selection: Binding<GuildHubTab>
    let compactTitle: Binding<Bool>
    let store: GuildScreenStore
    let showsFeedback: Bool
}

private struct GuildHubScrollMetrics: Equatable {
    let visibleHeight: CGFloat
    let contentHeight: CGFloat
    let atRestingTop: Bool
}
// Only geometric data is shared across sections. The List is scoped to
// one owner/guild, and a different size, safe area or identity invalidates it.
private struct GuildHubPlaceholderLayout: Equatable {
    let width:CGFloat
    let bottom:CGFloat
    let visibleHeight:CGFloat
    let headerHeight:CGFloat
    let pickerHeight:CGFloat
    let pickerBottom:CGFloat
}
private struct GuildHubPlaceholderCalibration: Equatable {
    let layout:GuildHubPlaceholderLayout
    let height:CGFloat
    let writer:UUID
}
private struct GuildHubActivityViewport {
    var bottom: CGFloat?
    var visibleHeight: CGFloat
    var contentHeight: CGFloat
    var canMeasureRestingRow: Bool
    var canMeasureIdleSize: Bool
    var placeholderLayout:GuildHubPlaceholderLayout? = nil
    var placeholderCalibration:Binding<GuildHubPlaceholderCalibration?>? = nil
}
private struct GuildHubActivityViewportKey: EnvironmentKey {
    static let defaultValue = GuildHubActivityViewport(bottom:nil,visibleHeight:0,contentHeight:0,canMeasureRestingRow:true,canMeasureIdleSize:true)
}
private extension EnvironmentValues {
    var guildHubActivityViewport: GuildHubActivityViewport {
        get { self[GuildHubActivityViewportKey.self] }
        set { self[GuildHubActivityViewportKey.self] = newValue }
    }
}

/// Keep the identity and activity in a single native List so the segment
/// header pins naturally as the identity scrolls, rather than nesting scroll
/// views or inserting another navigation destination.
@MainActor
struct GuildHubList<Rows: View>: View {
    let hub: GuildHubContext
    let switchLocked: Bool
    let rows: (CGFloat) -> Rows
    @State private var headerHeight: CGFloat = 180
    @Environment(\.dynamicTypeSize) private var dynamicTypeSize
    @State private var measuredPickerHeight: CGFloat?
    private var pickerHeight: CGFloat {
        if let measuredPickerHeight { return measuredPickerHeight }
        // Reserve the 44-point tap targets and existing 5-point header
        // insets up front; the visual glass sits inside those targets.
        if #available(iOS 26.0, *), !dynamicTypeSize.isAccessibilitySize { return 54 }
        return 44
    }
    @State private var pickerBottom: CGFloat?
    @State private var placeholderCalibration:GuildHubPlaceholderCalibration?
    @State private var metrics=GuildHubScrollMetrics(visibleHeight:0,contentHeight:0,atRestingTop:true)
    @State private var scrollPhase: ScrollPhase = .idle
    @State private var restorePinned: Bool
    @State private var compactTitle: Bool
    // Grouped Lists intentionally do not pin section headers. Preserve the
    // native grouped rows and reserve the picker’s intrinsic header height,
    // while one selector follows the real scroll displacement.
    @State private var groupedHeaderAnchor: CGRect?
    @State private var groupedScrollDisplacement: CGFloat = 0

    init(hub: GuildHubContext, switchLocked: Bool = false,
         @ViewBuilder rows: @escaping (CGFloat) -> Rows) {
        self.hub=hub; self.switchLocked=switchLocked; self.rows=rows
        _restorePinned=State(initialValue:hub.compactTitle.wrappedValue)
        _compactTitle=State(initialValue:false)
    }

    private var canMeasureRestingRows: Bool {
        // Negative top overscroll is rubber-band motion, not the resting
        // top. No moving global position may resize a List row mid-gesture.
        metrics.atRestingTop && scrollPhase == .idle
    }
    private func activityViewport(_ viewport:GeometryProxy)->GuildHubActivityViewport {
        // The first grouped identity row is below an intrinsic native List
        // inset. Its top is NOT the viewport origin. Use the actual outer
        // safe-area pane, then calibrate the native content's trailing gap
        // from ScrollGeometry rather than granting the inset twice.
        let bottom=viewport.frame(in:.global).maxY
        let hasFeedback=hub.showsFeedback && (hub.store.error != nil || hub.store.retry != nil)
        // All loading/error/empty activity rows without separate feedback
        // occupy the same native measured slot. Reuse only that geometry.
        let layout:GuildHubPlaceholderLayout?
        if !hasFeedback,let pickerBottom,metrics.visibleHeight>0 {
            func snap(_ v:CGFloat)->CGFloat {(v*2).rounded()/2}
            layout=GuildHubPlaceholderLayout(width:snap(viewport.size.width),bottom:snap(bottom),
                visibleHeight:snap(metrics.visibleHeight),headerHeight:snap(headerHeight),
                pickerHeight:snap(pickerHeight),pickerBottom:snap(pickerBottom))
        } else {layout=nil}
        return GuildHubActivityViewport(bottom:bottom,
            visibleHeight:metrics.visibleHeight,contentHeight:metrics.contentHeight,
            canMeasureRestingRow:canMeasureRestingRows,canMeasureIdleSize:scrollPhase == .idle,
            placeholderLayout:layout,placeholderCalibration:layout == nil ? nil : $placeholderCalibration)
    }
    private func estimatedActivityHeight(_ viewport:GeometryProxy)->CGFloat {
        if let bottom=activityViewport(viewport).bottom,let pickerBottom {
            return max(200,bottom-pickerBottom)
        }
        let height=metrics.visibleHeight>0 ? metrics.visibleHeight : viewport.size.height
        return max(200,height-headerHeight-pickerHeight)
    }
    var body: some View {
        GeometryReader { viewport in
            ScrollViewReader { scroll in
                List {
                    identityHeader
                    Section {
                        if hub.showsFeedback, hub.store.error != nil || hub.store.retry != nil {
                            Text(hub.store.error ?? "The update couldn’t be confirmed. Retry the same request.")
                                .foregroundStyle(.secondary)
                            if let retry=hub.store.retry {
                                Button("Retry Update") { Task { await hub.store.mutate(retry) } }
                                    .disabled(hub.store.busy).accessibilityIdentifier("guild.retry")
                            }
                            if !hub.store.activityAccessNeedsRevalidation,hub.store.retry?.requiresExactReceiptRecovery != true {
                                Button("Refresh") { Task { await hub.store.refreshAfterDiscardableFailure() } }
                                    .disabled(hub.store.busy).accessibilityIdentifier("guild.refresh")
                            }
                        }
                        rows(estimatedActivityHeight(viewport))
                    } header: {
                        Color.clear
                            .frame(height:pickerHeight)
                            .accessibilityHidden(true)
                            .onGeometryChange(for: CGRect.self) { proxy in
                                proxy.frame(in:.global)
                            } action: { frame in
                                // The same content-space anchor remains mounted
                                // across all three sections and survives lazy
                                // header removal while the native List scrolls.
                                if groupedHeaderAnchor == nil || canMeasureRestingRows ||
                                    abs(frame.width-(groupedHeaderAnchor?.width ?? 0))>0.5 {
                                    var anchor=frame
                                    anchor.origin.y += groupedScrollDisplacement
                                    groupedHeaderAnchor=anchor
                                }
                            }
                            .onGeometryChange(for: CGFloat?.self) { [canMeasureRestingRows] proxy in
                                canMeasureRestingRows ? proxy.frame(in:.global).maxY : nil
                            } action: { bottom in
                                if let bottom,canMeasureRestingRows {pickerBottom=bottom}
                            }
                            .id("guild.hub.pinned-segments")
                    }
                }
                .listStyle(.insetGrouped)
                // Keep native scrolling and pull to refresh when meaningful;
                // a short activity should not bounce merely because it is a List.
                .scrollBounceBehavior(.basedOnSize,axes:.vertical)
                .accessibilityIdentifier("guild.hub.list")
                .environment(\.guildHubActivityViewport,activityViewport(viewport))
                .onScrollGeometryChange(for: GuildHubScrollMetrics.self) { geometry in
                    GuildHubScrollMetrics(
                        visibleHeight:max(0,geometry.containerSize.height-geometry.contentInsets.top-geometry.contentInsets.bottom),
                        contentHeight:geometry.contentSize.height,
                        atRestingTop:abs(geometry.contentOffset.y+geometry.contentInsets.top)<=0.5)
                } action: { _, value in metrics=value }
                .onScrollPhaseChange { _, phase in scrollPhase=phase }
                .onScrollGeometryChange(for: CGFloat.self) { geometry in
                    geometry.contentOffset.y+geometry.contentInsets.top
                } action: { _, displacement in
                    groupedScrollDisplacement=displacement
                }
                .overlay(alignment:.topLeading) {
                    GeometryReader { overlay in
                        if let anchor=groupedHeaderAnchor {
                            // A List row and overlay can have different safe-area
                            // origins, particularly after rotation. Measure both
                            // in global coordinates; convert only once here.
                            let origin=overlay.frame(in:.global).origin
                            let naturalY=anchor.minY-groupedScrollDisplacement-origin.y
                            ZStack(alignment:.topLeading) {
                                Rectangle().fill(.bar)
                                    .frame(width:overlay.size.width,height:pickerHeight)
                                    .opacity(naturalY<0 ? 1:0)
                                    .allowsHitTesting(false)
                                    .accessibilityHidden(true)
                                activityPicker
                                    .frame(width:anchor.width)
                                    // Rebuild the accessibility container only when its native
                                    // header width changes. SwiftUI can retain a portrait-sized
                                    // group frame after rotation even though its buttons resize.
                                    .id(anchor.width)
                                    .offset(x:anchor.minX-origin.x)
                            }
                            .offset(y:max(0,naturalY))
                        }
                    }
                }
                .task {
                    if restorePinned {
                        // A switch made with the identity already scrolled
                        // away retains the pinned selector at the top.
                        await Task.yield()
                        scroll.scrollTo("guild.hub.pinned-segments",anchor:.top)
                        restorePinned=false
                    }
                }
            }
        }
        .navigationTitle(compactTitle ? hub.guild.name : "")
        .navigationBarTitleDisplayMode(.inline)
    }

    private var activityPicker: some View {
        GuildGlassActivityPicker(selection:hub.selection)
        .disabled(switchLocked || hub.store.mutationLocked)
        .padding(.vertical,5)
        .textCase(nil)
        .onGeometryChange(for:CGFloat.self) {$0.size.height} action: {measuredPickerHeight=$0}
    }

    private var identityHeader: some View {
        VStack(spacing:8) {
            // The native shield glyph intentionally occupies less than the
            // square mark slot. Describe the complete emblem as one element,
            // with the 72-point slot (not an individual symbol’s ink bounds).
            Color.clear.frame(width:72,height:72)
                .overlay { GuildCrestMark(emblem:hub.guild.emblem,size:72) }
                .contentShape(Rectangle())
                .accessibilityElement(children:.ignore)
                .accessibilityLabel(hub.guild.emblem?.accessibilityDescription ?? "")
                .accessibilityHidden(hub.guild.emblem == nil)
                .accessibilityIdentifier("guild.hub.emblem")
            VStack(spacing:2) {
                Text(hub.guild.name)
                    .font(.title2.weight(.semibold)).multilineTextAlignment(.center)
                    .accessibilityIdentifier("guild.hub.name")
                    .onScrollVisibilityChange(threshold:0.01) { visible in
                        compactTitle = !visible
                        hub.compactTitle.wrappedValue = !visible
                    }
                if let tag=hub.guild.tag {
                    Text(tag).font(.caption).foregroundStyle(.secondary)
                }
            }
            if !hub.store.activityAccessNeedsRevalidation,!hub.guild.description.isEmpty {
                Text(hub.guild.description).font(.footnote).foregroundStyle(.secondary)
                    .multilineTextAlignment(.center)
            }
        }
        .frame(maxWidth:.infinity).padding(.horizontal,20)
        .padding(.top,16).padding(.bottom,8)
        .onGeometryChange(for: CGFloat.self) { $0.size.height } action: { headerHeight=$0 }
        .listRowInsets(EdgeInsets())
        .listRowBackground(Color.clear).listRowSeparator(.hidden)
    }
}

/// A single native list and two installed presentation states survive all
/// segment changes. The selected rows alone change; modal/refresh modifiers
/// stay attached to the screen, not to lazily materialized rows.
@MainActor
struct GuildHubToolbarAction {
    let title:String
    let identifier:String
    let enabled:Bool
    let perform:()->Void
}

@MainActor
private struct GuildHubActivityHost<Members:View,Manage:View>: View {
    let hub:GuildHubContext
    private var feed:GuildFeedPresentation
    private var events:GuildEventsPresentation
    @StateObject private var portraits=GuildMemberPortraitMemory()
    @Environment(\.scenePhase) private var phase
    let members:(CGFloat,GuildMemberPortraitMemory)->Members
    let memberAction:()->GuildHubToolbarAction?
    let manage:()->Manage

    init(guild:GuildSummary,owner:String,journal:GuildActivityDraftJournal,hub:GuildHubContext,
         memberAction:@escaping ()->GuildHubToolbarAction?,
         @ViewBuilder manage:@escaping ()->Manage,
         @ViewBuilder members:@escaping (CGFloat,GuildMemberPortraitMemory)->Members) {
        self.hub=hub;self.members=members;self.memberAction=memberAction;self.manage=manage
        feed=GuildFeedPresentation(guild:guild,owner:owner,journal:journal,store:hub.store.feedActivity,hub:hub)
        events=GuildEventsPresentation(guild:guild,owner:owner,journal:journal,store:hub.store.eventActivity,hub:hub)
    }
    private var selection:GuildHubTab {hub.selection.wrappedValue}
    private var primaryAction:GuildHubToolbarAction? {
        switch selection {
        case .feed:feed.contextualToolbarAction
        case .events:events.contextualToolbarAction
        case .members:memberAction()
        }
    }
    var body:some View {
        feed.decorate(events.decorate(
            GuildHubList(hub:hub,switchLocked:feed.switchLocked || events.switchLocked || (hub.store.activityAccessNeedsRevalidation && hub.store.busy)) { height in
                switch selection {
                case .feed:feed.rows(height)
                case .events:events.hubRows(height)
                case .members:members(height,portraits)
                }
            }
        ))
        .toolbar {
            // One system group owns both controls. Keep the contextual action
            // first and the less frequently used management menu second.
            ToolbarItemGroup(placement:.primaryAction) {
                // Keep a single native plus button identity as sections
                // change. Its label, enabled state and action update in place.
                if let action=primaryAction {
                    Button(action.title,systemImage:"plus",action:action.perform)
                        .labelStyle(.iconOnly).tint(.primary).disabled(!action.enabled)
                        .accessibilityIdentifier(action.identifier)
                }
                manage()
            }
        }
        .onChange(of:phase) { _,value in if value == .background {portraits.clear()} }
        .onChange(of:hub.store.activityAccessNeedsRevalidation) { _,denied in if denied {portraits.clear()} }
        .refreshable {
            switch selection {
            case .feed:await feed.refresh()
            case .events:await events.refresh()
            case .members:await hub.store.refresh()
            }
            portraits.clear()
        }
    }
}

/// Private portrait images are reused only in this authorized hub. The
/// validated public avatar endpoint is fetched through the normal APIClient
/// transport; no new disk cache, credential, or endpoint is introduced.
/// Changing owner/guild recreates the host; revalidation/background clears it.
@MainActor
private final class GuildMemberPortraitMemory:ObservableObject {
    private final class Box:NSObject {
        let image:Image
        init(_ image:Image) {self.image=image}
    }
    private let cache=NSCache<NSURL,Box>()
    @Published private(set) var generation=UUID()
    init() {cache.countLimit=64}
    func image(for url:URL)->Image? {cache.object(forKey:url as NSURL)?.image}
    func retain(_ image:Image,for url:URL,generation:UUID) {
        guard generation == self.generation else{return}
        cache.setObject(Box(image),forKey:url as NSURL)
    }
    func clear() {cache.removeAllObjects();generation=UUID()}
}

@MainActor
private struct GuildMemberPortrait:View {
    let name:String
    let url:URL?
    let size:CGFloat
    let memory:GuildMemberPortraitMemory

    private struct LoadKey:Hashable {
        let url:URL?
        let generation:UUID
    }
    @State private var resolved:Image?
    @State private var resolvedKey:LoadKey?
    private var key:LoadKey {LoadKey(url:url,generation:memory.generation)}

    var body:some View {
        Group {
            if let url,let image=memory.image(for:url) ?? (resolvedKey == key ? resolved : nil) {
                image.resizable().scaledToFill()
            } else {fallback}
        }
        .frame(width:size,height:size).clipShape(Circle()).accessibilityHidden(true)
        .task(id:key) {
            let request=key
            guard let url=request.url,memory.image(for:url) == nil else{return}
            do {
                // Same validated avatar URL as PersonPortrait, but using the
                // app's isolated testable transport instead of AsyncImage's
                // internal URLSession. Backend returns bounded 256px artwork.
                let result=try await APIClient.shared.request(url:url,headers:["Cache-Control":"no-store"],
                    timeoutInterval:10,cachePolicy:.reloadIgnoringLocalCacheData)
                guard !Task.isCancelled,request.generation == memory.generation,request.url == self.url,
                      let decoded=UIImage(data:result.data) else{return}
                let image=Image(uiImage:decoded)
                memory.retain(image,for:url,generation:request.generation)
                resolved=image;resolvedKey=request
            } catch {
                // Native initial fallback remains available on image absence,
                // offline or cancellation. Never retain failed private data.
            }
        }
    }
    private var fallback:some View {
        ZStack {
            Circle().fill(Color.accentColor.opacity(0.16))
            Text(String(name.prefix(1)).uppercased())
                .font(.system(size:size * 0.42,weight:.semibold)).foregroundStyle(.tint)
        }
    }
}

/// A loading/error/empty state is the remaining activity viewport beneath
/// the identity + selector, not a small inline status card. Large content
/// can grow the row naturally and remain reachable by native scrolling.
struct GuildHubPlaceholder<Content: View>: View {
    let height: CGFloat
    let identifier: String
    @ViewBuilder var content: Content
    @Environment(\.guildHubActivityViewport) private var viewport
    @State private var restingRowTop: CGFloat?
    @State private var measuredRowHeight:CGFloat?
    @State private var calibratedHeight:CGFloat?
    @State private var calibrationWriter=UUID()
    private struct NativeHeightSample:Equatable {
        let row:CGFloat
        let content:CGFloat
        let visible:CGFloat
        let layout:GuildHubPlaceholderLayout?
    }
    private var nativeHeightSample:NativeHeightSample? {
        guard viewport.canMeasureIdleSize,let row=measuredRowHeight,row>0,
              viewport.visibleHeight>0,viewport.contentHeight>=row else{return nil}
        return NativeHeightSample(row:row,content:viewport.contentHeight,visible:viewport.visibleHeight,layout:viewport.placeholderLayout)
    }
    private var minimumHeight: CGFloat {
        if let layout=viewport.placeholderLayout,let cached=viewport.placeholderCalibration?.wrappedValue,cached.layout==layout {
            return cached.height
        }
        // Outside the shared hub (or with extra feedback rows), retain the
        // original per-row calibration instead of reusing another layout.
        if viewport.placeholderLayout == nil,let calibratedHeight {return calibratedHeight}
        if let bottom=viewport.bottom,let top=restingRowTop {return max(200,bottom-top)}
        return height
    }
    var body: some View {
        VStack(spacing:0) { content }
            .frame(maxWidth:.infinity)
            .frame(minHeight:minimumHeight)
            .onGeometryChange(for: CGFloat?.self) { [canMeasure=viewport.canMeasureRestingRow] proxy in
                canMeasure ? proxy.frame(in:.global).minY : nil
            } action: { top in
                if let top,viewport.canMeasureRestingRow {restingRowTop=top}
            }
            // Size, unlike global position, is valid after scrolling settles.
            // Reconcile a short row that gained a few points of scroll range
            // while the selector was first being measured. Never resize mid-drag.
            .onGeometryChange(for:CGFloat?.self) { [canMeasure=viewport.canMeasureIdleSize] proxy in
                canMeasure ? proxy.size.height : nil
            } action: { size in
                if let size,viewport.canMeasureIdleSize {measuredRowHeight=size}
            }
            .task(id:nativeHeightSample) {
                guard let sample=nativeHeightSample else{return}
                // Let matching List content and row geometry settle in the
                // same layout update. Never recalibrate while dragging.
                await Task.yield()
                guard !Task.isCancelled,viewport.canMeasureIdleSize else{return}
                let nonPlaceholder=max(0,sample.content-sample.row)
                let available=max(200,floor(sample.visible-nonPlaceholder))
                if let layout=sample.layout,layout==viewport.placeholderLayout,let shared=viewport.placeholderCalibration {
                    let previous=shared.wrappedValue
                    // A new section starts with the settled measurement.
                    // Do not replace it with a transient contentSize still
                    // belonging to the outgoing List rows.
                    if let previous,previous.layout==layout,previous.writer != calibrationWriter {return}
                    if previous?.layout != layout || abs((previous?.height ?? 0)-available)>0.5 {
                        shared.wrappedValue=GuildHubPlaceholderCalibration(layout:layout,height:available,writer:calibrationWriter)
                    }
                } else if abs(available-minimumHeight)>0.5 {calibratedHeight=available}
            }
            .accessibilityElement(children:.contain)
            .accessibilityIdentifier(identifier)
            .listRowInsets(EdgeInsets())
            .listRowBackground(Color.clear)
            .listRowSeparator(.hidden)
    }
}

struct GuildsView: View {
    @EnvironmentObject private var sessionStore: SessionStore
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.dynamicTypeSize) private var typeSize
    @StateObject private var store: GuildScreenStore
    @ObservedObject private var directoryActions:GuildDirectoryActions
    @State private var directoryInviteActive=false
    @Environment(\.accountNavigationPath) private var accountNavigationPath
    // This is the active direct detail ID, not necessarily the primary after
    // an explicit switch. Only the entry decision reads primary identity.
    @State private var rootGuildID: String?
    @State private var myGuilds=false
    @State private var pickerLandingAction:LandingSheet?
    @State private var reopenPickerAfterLanding=false
    @State private var switchWork:Task<Void,Never>?
    @State private var switchGeneration=UUID()
    @State private var rootNeedsRevalidation=false
    @State private var rootRevalidationWork:Task<Void,Never>?
    @State private var rootRevalidationGeneration=UUID()
    // Resolve inside the one already-pushed destination. Never render the
    // landing list until primary eligibility is known, or publish stale detail.
    private enum AccountEntryState:Equatable { case resolving, failed, settled }
    @State private var accountEntryState:AccountEntryState
    @State private var accountEntryRetry=UUID()
    @State private var accountEntryRetryRequested=false
    private let entryDepth: Int?
    private let entryOwner:String?
    @State private var primaryShortcut: String?
    @ObservedObject private var activityDraft:GuildActivityDraftJournal
    @State private var activityRoute: GuildActivityDraftJournal.Route?
    @State private var messageTarget: MessageTarget?
    @State private var hubTab: GuildHubTab = .feed
    @State private var hubGuildID: String?
    @State private var hubCompactTitle = false
    @State private var restoringActivity = false
    @State private var activityRestoreGeneration = UUID()
    init(store: GuildScreenStore? = nil, entry:AccountGuildListRoute? = nil) {
        let owned=store ?? GuildScreenStore()
        _store = StateObject(wrappedValue: owned)
        _directoryActions = ObservedObject(wrappedValue: owned.directoryActions)
        _activityDraft = ObservedObject(wrappedValue: owned.activityDraft)
        // Existing owner-scoped no-primary snapshots can immediately use
        // the native landing list. Unknown or primary entries stay in the
        // destination shell until a fresh authoritative detail is available.
        let knownNoPrimary=entry != nil && owned.owner == entry?.owner && owned.list != nil && owned.list?.primaryGuildId == nil
        _accountEntryState=State(initialValue:entry == nil || knownNoPrimary ? .settled : .resolving)
        entryDepth=entry?.depth;entryOwner=entry?.owner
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
    @State private var editSnapshot: GuildEditSnapshot?
    @State private var editNeedsRevalidation = false
    @State private var editRevalidationToken = UUID()
    @State private var editRevalidating = false
    @State private var editorSceneActive = false
    @State private var editorSuspended = false
    @State private var editResumeWork: Task<Void,Never>?
    @State private var editConflict = false
    @State private var reloadEditConfirmation = false
    @State private var renameConfirmation = false
    @State private var code = ""
    @State private var landingSheet: LandingSheet?
    @State private var preserveLandingFeedback = false
    @State private var edit = false
    @State private var manage = false
    @State private var announcementSettings: GuildAnnouncementScope?
    @State private var memberManage = false
    @State private var resumedTitleMember: String?
    @State private var inviteTarget:FriendPerson?
    @State private var selected: String?
    @State private var confirmCommand: GuildCommand?
    @State private var confirmTitle = ""

    private enum LandingSheet: String, Identifiable {
        case join, create
        var id: String { rawValue }
    }
    private var currentOwner: Bool { sessionStore.userID != nil && store.owner == sessionStore.userID }
    private var canAct: Bool { currentOwner && !store.activityAccessNeedsRevalidation && store.list != nil && !store.busy && store.retry == nil && !directoryActions.busy }
    private var canOpen: Bool { sessionStore.userID != nil && store.list != nil && canAct && !activityDraft.suspended }
    private var centeredEmpty: Bool {
        currentOwner && store.list?.guilds?.isEmpty == true && store.list?.invites?.isEmpty == true
    }
    private var initialLoading: Bool {
        sessionStore.userID != nil && (!currentOwner || (store.list == nil && store.error == nil && store.retry == nil))
    }
    private var sheetLocked: Bool { store.busy || store.retry != nil }
    private var editAuthorized: Bool {
        guard edit,!store.activityAccessNeedsRevalidation,!editNeedsRevalidation,currentOwner, editorSceneActive, UIApplication.shared.applicationState == .active, !store.authorizationDenied,
              let snapshot=editSnapshot, let guild=store.detail?.guild else { return false }
        return snapshot.permits(guild)
    }
    private var editStale: Bool {
        guard store.retry == nil, let snapshot=editSnapshot, let guild=store.detail?.guild else { return false }
        return editConflict || !snapshot.matches(guild)
    }
    private var ownerEditor: Bool { editSnapshot?.role == "owner" }
    private var editCanSave: Bool { editSnapshot?.canSave(name:name,description:description,tag:tag,emblem:emblem) == true }

    var body: some View { lifecycleContent }

    @ViewBuilder private var rootContent: some View {
        if accountEntryState != .settled { accountEntryContent }
        else if rootGuildID != nil { detailView }
        else { landingContent }
    }

    private var accountEntryPrimary:GuildSummary? {
        // Only a confirmed list for this exact signed-in owner can supply the
        // non-operational identity while fresh detail authorization resolves.
        // No previously fetched role, member, Feed or Event data is shown.
        guard accountEntryState != .settled,scenePhase != .background,currentOwner,
              entryOwner == sessionStore.userID,!store.authorizationDenied,!store.detailUnavailable,
              store.retry == nil,!activityDraft.suspended,
              let id=store.list?.primaryGuildId,
              var identity=store.list?.guilds?.first(where:{$0.id == id}) else{return nil}
        identity.role=nil
        return identity
    }

    @ViewBuilder private var accountEntryPlaceholder:some View {
        if accountEntryState == .failed {
            ContentUnavailableView {
                Label("Guilds Unavailable",systemImage:"shield")
            } description: {
                Text(store.error ?? "Guilds couldn’t refresh. Try again.")
            } actions: {
                Button("Retry") {accountEntryState = .resolving;accountEntryRetryRequested=true;accountEntryRetry=UUID()}
                    .accessibilityIdentifier("guild.refresh")
            }
        } else {
            ProgressView("Loading Guilds…").accessibilityIdentifier("guild.entry.loading")
        }
    }

    @ViewBuilder private var accountEntryContent:some View {
        if let identity=accountEntryPrimary {
            // Mount the same native hub identity and selector immediately,
            // rather than a temporary Guilds title that changes the top inset.
            // Disabled chrome is visual only until the authoritative detail
            // response commits. This must not start an activity request.
            let hub=GuildHubContext(guild:identity,selection:.constant(.feed),
                compactTitle:$hubCompactTitle,store:store,showsFeedback:false)
            GuildHubList(hub:hub,switchLocked:true) { height in
                GuildHubPlaceholder(height:height,identifier:"guild.entry.primary.viewport") {
                    accountEntryPlaceholder
                }
            }
            .toolbar {
                ToolbarItemGroup(placement:.primaryAction) {
                    Button("New Post",systemImage:"plus",action:{})
                        .labelStyle(.iconOnly).tint(.primary).disabled(true).accessibilityIdentifier("guild.entry.new-post")
                    Button("More",systemImage:"ellipsis",action:{})
                        .labelStyle(.iconOnly).tint(.primary).disabled(true).accessibilityIdentifier("guild.entry.more")
                }
            }
        } else {
            // An unknown primary or a later-page summary cannot be inferred.
            // Native Back is available immediately, with no temporary title
            // to alter the content's top inset on a direct hub transition.
            CenteredAccountPlaceholder(identifier:"guild.entry.viewport") {
                accountEntryPlaceholder
            }
            .navigationTitle("").navigationBarTitleDisplayMode(.inline)
        }
    }

    private var landingContent: some View {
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
                guildList()
            }
        }
        .accessibilityHidden(landingSheet != nil || edit || selected != nil)
        .overlay { successOverlay(visible:landingSheet == nil && selected == nil) }
        .navigationTitle("Guilds")
        .navigationBarTitleDisplayMode(.large)
        // Retain the existing explicit resume route for suspended drafts.
        .navigationDestination(item: $primaryShortcut) { _ in
            GuildObservedDestination(store:store) { detailView }
        }
        .onChange(of: primaryShortcut) { previous, next in
            if next == nil, selected == previous {
                if scenePhase == .active && UIApplication.shared.applicationState == .active { activityDraft.userLeftRoute() }
                activityRoute=nil
                selected = nil
                if !edit { store.closeDetail() }
            }
        }
    }

    private var presentationContent: some View {
        rootContent
        .toolbar {
            if accountEntryState == .settled && rootGuildID == nil { ToolbarItem(placement: .primaryAction) {
                Menu {
                    Button("Join Guild", systemImage: "person.badge.plus") { open(.join) }
                        .accessibilityIdentifier("guild.menu.join")
                    Button("Create Guild", systemImage: "shield") { open(.create) }
                        .accessibilityIdentifier("guild.menu.create")
                } label: { Label("Guild Actions", systemImage: "plus").labelStyle(.iconOnly) }
                .tint(.primary).disabled(!canOpen)
                .accessibilityIdentifier("guild.add")
            } }
        }
        .sheet(isPresented:$myGuilds,onDismiss:pickerDismissed) { myGuildsSheet.dynamicTypeSize(typeSize) }
        .sheet(item: $landingSheet, onDismiss: landingDismissed) { sheet in
            if sheet == .join {
                if let owner=sessionStore.userID {
                    GuildDirectoryBrowseView(actions:directoryActions,owner:owner,invitationActive:$directoryInviteActive,
                        close:{ landingSheet=nil }) { joinForm.dynamicTypeSize(typeSize) }
                        .dynamicTypeSize(typeSize).interactiveDismissDisabled(sheetLocked || directoryActions.busy)
                } else { ContentUnavailableView("Sign In to Use Guilds",systemImage:"shield") }
            } else { editor(isEditing: false).dynamicTypeSize(typeSize) }
        }
        .sheet(isPresented:$edit,onDismiss:clearEditDraft) {
            editor(isEditing:true).dynamicTypeSize(typeSize)
                .modifier(GuildEditorLifecycle(becameActive:resumePresentedEditor,suspended:suspendPresentedEditor))
        }
                .refreshable {
            guard accountEntryState == .settled else{return}
            await store.refresh()
            if let id=rootGuildID { await revalidateRootGuild(id) }
            else if activityDraft.suspended && activityDraft.automaticRestore { await restoreActivityDraft() }
        }
        .task(id: "\(sessionStore.userID ?? ""):\(scenePhase):\(accountEntryRetry)") {
            if scenePhase == .active {
                // An editor has its own visible sheet lifecycle; avoid
                // competing with it from the obscured navigation root.
                if !edit {
                    if accountEntryState != .settled {
                        // Only an explicit Retry or a genuinely pending entry
                        // starts a fresh read; do not silently clear a failure.
                        guard accountEntryState == .resolving else{return}
                        await resolveAccountEntry()
                    } else { await store.load(sessionStore.userID) }
                    if !Task.isCancelled && !store.authorizationDenied && accountEntryState == .settled {
                        directoryActions.resume(sessionStore.userID)
                        if let id=rootGuildID {
                            if rootNeedsRevalidation || store.detail?.guild?.id != id { await revalidateRootGuild(id) }
                        } else if activityDraft.suspended && activityDraft.automaticRestore { await restoreActivityDraft() }
                    }
                }
            }
            else if scenePhase == .background && !edit { suspendPrivateScreen() }
        }
    }

    private var lifecycleContent: some View {
        presentationContent
        // A sheet on unfolded Duo can outlive a task scheduled for the
        // background phase. Invalidate it synchronously before suspension,
        // while retaining only the same-owner mutation receipt for recovery.
        .onReceive(NotificationCenter.default.publisher(for: UIApplication.willResignActiveNotification)) { _ in
            if !edit && (landingSheet != nil || manage || memberManage || myGuilds) { suspendPrivateScreen() }
        }
        .onReceive(NotificationCenter.default.publisher(for:UIApplication.didBecomeActiveNotification)) { _ in
            if !edit,let id=rootGuildID,rootNeedsRevalidation {
                resumeRootGuild(id)
            } else if !edit,activityDraft.suspended,activityDraft.automaticRestore {
                Task { await store.load(sessionStore.userID); await restoreActivityDraft() }
            }
        }
        .onChange(of: scenePhase) { _, phase in
            if !edit && (phase == .background || (phase == .inactive && (landingSheet != nil || manage || memberManage || myGuilds))) {
                suspendPrivateScreen()
            }
        }
        .onChange(of: sessionStore.userID) { _, next in
            activityRestoreGeneration=UUID(); activityDraft.clear(); activityRoute=nil
            invalidateRootGuild();primaryShortcut = nil
            selected = nil; landingSheet = nil; edit = false; manage = false; memberManage = false; inviteTarget=nil; directoryInviteActive=false; directoryActions.reset(next); clearEditDraft(); clearLandingDraft(); store.invalidateOwner(next)
        }
        .onChange(of: store.authorizationDenied) { _, denied in
            if denied { invalidateRootGuild();activityDraft.clear(); activityRoute=nil; directoryActions.suspend(sessionStore.userID); if landingSheet == .join { landingSheet=nil; directoryInviteActive=false; clearLandingDraft() } }
            if denied && edit { revokeEditor() }
            if denied && landingSheet == .create {
                preserveLandingFeedback = true
                landingSheet = nil; clearLandingDraft()
            }
        }
        .onChange(of: store.detailUnavailable) { _, denied in
            if denied { invalidateRootGuild();activityDraft.clear(); activityRoute=nil; if edit { revokeEditor() } }
        }
        .onChange(of: store.detail?.guild?.role) { _, _ in
            if edit, let snapshot=editSnapshot, let guild=store.detail?.guild, !snapshot.permits(guild) { revokeEditor() }
            if let guild=store.detail?.guild, guild.role != "owner",
               activityDraft.matches(sessionStore.userID,guild.id,.members) {
                if store.retry?.op == "set_member_title" {store.clearRetry()}
                activityDraft.clear();resumedTitleMember=nil
            }
        }
        .onChange(of: code) { _, _ in if landingSheet == .join { store.clearPreview() } }
        .onChange(of:directoryInviteActive) { _,active in
            if active { store.beginSheet() }
            else { code="";store.clearPreview(clearError:false) }
        }
        .onChange(of: store.selectedID) { _, next in
            if next == nil {
                resumedTitleMember=nil
                // Suspension intentionally retains the active ID, not a private
                // snapshot. A later authoritative denial or leave falls back.
                if rootGuildID != nil {
                    if scenePhase == .active && UIApplication.shared.applicationState == .active && !rootNeedsRevalidation && !edit { invalidateRootGuild() }
                } else { selected=nil;primaryShortcut=nil }
                activityRoute=nil
            }
        }
        .onDisappear {
            // Ordinary child pushes keep the same account path depth. A real
            // Back/swipe to Account leaves this sole guild-area destination.
            if let entryDepth,let depth=accountNavigationPath?.wrappedValue.count {
                if depth >= entryDepth {return}
                cancelGuildSwitch();cancelRootRevalidation()
                if accountEntryState != .settled {store.cancelAccountEntryRead()}
                if scenePhase == .active {activityDraft.userLeftRoute()}
                store.leaveLanding()
            } else if selected == nil && landingSheet == nil && !edit && !store.mutationLocked {
                if scenePhase == .active && !activityDraft.suspended { activityDraft.clear() }
                store.leaveLanding()
            }
        }
    }

    private func isCurrentAccountEntry(_ owner:String)->Bool {
        !Task.isCancelled && entryOwner == owner && sessionStore.userID == owner &&
            store.owner == owner && scenePhase == .active &&
            (entryDepth == nil || (accountNavigationPath?.wrappedValue.count ?? 0) == entryDepth)
    }
    private func resolveAccountEntry() async {
        guard let owner=entryOwner,sessionStore.userID == owner else{return}
        let retry=accountEntryRetryRequested;accountEntryRetryRequested=false
        if retry {
            store.invalidateOwner(owner)
            await store.refresh()
        } else { await store.load(owner) }
        guard isCurrentAccountEntry(owner) else{return}
        // Preserve interrupted mutation recovery and genuine authorization
        // denial in the existing landing state. An offline or failed read
        // has not established whether the owner has a primary.
        if store.authorizationDenied || store.retry != nil { accountEntryState = .settled;return }
        guard let list=store.list,store.error == nil else{accountEntryState = .failed;return}
        guard let id=list.primaryGuildId,UUID(uuidString:id) != nil,
              list.guilds?.contains(where:{$0.id == id}) == true || list.hasMoreGuilds == true,
              !store.activityDraft.suspended else {accountEntryState = .settled;return}
        // Already have the authoritative list. Read the detail once (no
        // duplicate list request) and publish it only after owner and route
        // guards pass. The list cannot flash while this read is in flight.
        let candidate=await store.prepareSwitch(id,resolvingAccountEntry:true)
        guard isCurrentAccountEntry(owner) else{return}
        if store.authorizationDenied || store.detailUnavailable {
            if !store.authorizationDenied {store.error="That guild is no longer available."}
            accountEntryState = .settled;return
        }
        guard let candidate,store.list?.primaryGuildId == id,store.commitSwitch(candidate) else {
            accountEntryState = .failed;return
        }
        if accountEntryPrimary?.id == id {hubGuildID=id}
        else {hubGuildID=nil;hubCompactTitle=false}
        rootGuildID=id;selected=id;rootNeedsRevalidation=false;accountEntryState = .settled
    }

    private func restoreActivityDraft() async {
        guard !restoringActivity,activityDraft.suspended,selected == nil,primaryShortcut == nil,
              activityRoute == nil,currentOwner,scenePhase == .active,
              let id=activityDraft.guildID, let route=activityDraft.route,
              activityDraft.matches(sessionStore.userID,id,route) else { return }
        let token=UUID(); activityRestoreGeneration=token; restoringActivity=true
        defer { if activityRestoreGeneration == token { restoringActivity=false } }
        let verified=await store.revalidateEdit(id)
        guard activityRestoreGeneration == token, scenePhase == .active, currentOwner,!Task.isCancelled,
              activityDraft.matches(sessionStore.userID,id,route) else { return }
        guard verified,store.detail?.guild?.id == id,!store.authorizationDenied else {
            if store.authorizationDenied || store.detailUnavailable { activityDraft.clear() }
            // A transient failure leaves the draft hidden and allows explicit retry.
            return
        }
        selected=id; primaryShortcut=id
    }

    private func cancelRootRevalidation() {
        rootRevalidationGeneration=UUID();rootRevalidationWork?.cancel();rootRevalidationWork=nil
    }
    private func invalidateRootGuild() {
        cancelRootRevalidation();cancelGuildSwitch()
        rootGuildID=nil;rootNeedsRevalidation=false;selected=nil;activityRoute=nil
        hubGuildID=nil;hubTab = .feed;hubCompactTitle=false
        pickerLandingAction=nil;reopenPickerAfterLanding=false;myGuilds=false
    }
    private func resumeRootGuild(_ id:String) {
        guard rootRevalidationWork == nil else{return}
        let token=UUID();rootRevalidationGeneration=token
        rootRevalidationWork=Task {
            await store.load(sessionStore.userID)
            if !Task.isCancelled {await revalidateRootGuild(id)}
            if rootRevalidationGeneration == token {rootRevalidationWork=nil}
        }
    }
    private func revalidateRootGuild(_ id:String) async {
        guard rootGuildID == id,currentOwner,scenePhase == .active,!store.authorizationDenied else{return}
        if store.detail?.guild?.id == id,!rootNeedsRevalidation {return}
        let verified=await store.revalidateEdit(id)
        guard !Task.isCancelled,rootGuildID == id,currentOwner,scenePhase == .active else{return}
        if verified,store.detail?.guild?.id == id {
            selected=id;rootNeedsRevalidation=false
        } else if store.detailUnavailable || store.authorizationDenied {
            invalidateRootGuild()
        }
    }
    private func cancelGuildSwitch() {
        switchGeneration=UUID();switchWork?.cancel();switchWork=nil
    }
    private func switchGuild(_ id:String) {
        guard myGuilds,canAct,!activityDraft.suspended,!activityDraft.hasReceipt,
              store.feedActivity.retry == nil,store.eventActivity.retry == nil,
              !(store.feedActivity.busy && store.feedActivity.posts != nil),
              !(store.eventActivity.busy && store.eventActivity.events != nil),switchWork == nil,
              let owner=sessionStore.userID,currentOwner,scenePhase == .active else{return}
        if rootGuildID == id {myGuilds=false;return}
        let token=UUID();switchGeneration=token
        switchWork=Task {
            defer{if switchGeneration == token {switchWork=nil}}
            guard let candidate=await store.prepareSwitch(id),!Task.isCancelled,
                  switchGeneration == token,myGuilds,sessionStore.userID == owner,
                  scenePhase == .active,store.commitSwitch(candidate) else{return}
            // This is a view selection only, never a primary/visibility mutation.
            activityDraft.clear();activityRoute=nil;hubGuildID=nil;hubTab = .feed;hubCompactTitle=false;rootGuildID=id;selected=id;rootNeedsRevalidation=false
            myGuilds=false
        }
    }
    private func pickerDismissed() {
        cancelGuildSwitch()
        guard let action=pickerLandingAction else{return}
        pickerLandingAction=nil
        guard rootGuildID != nil,currentOwner,scenePhase == .active,canOpen else{return}
        reopenPickerAfterLanding=true
        open(action)
    }
    private var myGuildsSheet: some View {
        NavigationStack {
            guildList(switching:true)
                .navigationTitle("My Guilds").navigationBarTitleDisplayMode(.inline)
                .overlay { successOverlay(visible:true) }
                .toolbar {
                    ToolbarItem(placement:.cancellationAction) {
                        Button("Close",systemImage:"xmark") {cancelGuildSwitch();myGuilds=false}
                            .labelStyle(.iconOnly).tint(.primary).disabled(store.mutationLocked)
                            .accessibilityIdentifier("guild.my-guilds.close")
                    }
                    ToolbarItem(placement:.primaryAction) {
                        Menu {
                            Button("Join Guild",systemImage:"person.badge.plus") {pickerLandingAction = .join;myGuilds=false}
                                .accessibilityIdentifier("guild.menu.join")
                            Button("Create Guild",systemImage:"shield") {pickerLandingAction = .create;myGuilds=false}
                                .accessibilityIdentifier("guild.menu.create")
                        } label: {Label("Guild Actions",systemImage:"plus").labelStyle(.iconOnly)}
                        .tint(.primary).disabled(!canOpen).accessibilityIdentifier("guild.add")
                    }
                }
                .refreshable {await store.refresh()}
        }
        .interactiveDismissDisabled(store.mutationLocked)
    }

    private var emptyPlaceholder: some View {
        ContentUnavailableView {
            Label("No Guilds Yet", systemImage: "shield")
        } description: {
            Text("Find a guild, join with an invitation, or create your own. Guild membership doesn’t share your location.")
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

    private func guildList(switching:Bool=false) -> some View {
        List {
            if switching || (landingSheet == nil && selected == nil) {
                status
                if !switching && activityDraft.suspended && !restoringActivity {
                    Section {
                        Button("Resume Draft") { Task { await restoreActivityDraft() } }.disabled(!canAct)
                        Button("Discard Draft",role:.destructive) { activityDraft.clear() }.disabled(activityDraft.hasReceipt)
                    }
                }
            }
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
                            Group {
                                if switching {
                                    Button {switchGuild(guild.id)} label: {
                                        GuildIdentityRow(guild:guild,isPrimary:snapshot.primaryGuildId == guild.id,isCurrent:rootGuildID == guild.id)
                                    }.buttonStyle(.plain).disabled(!canAct || activityDraft.suspended)
                                } else {
                                    NavigationLink(isActive: Binding(get:{ selected == guild.id && primaryShortcut == nil },set:{ active in
                                        guard primaryShortcut == nil else{return}
                                        if active {
                                            guard selected != guild.id || store.detail?.guild?.id != guild.id else{return}
                                            guard !activityDraft.suspended else{return}
                                            selected=guild.id;Task {await store.select(guild.id)}
                                        } else if selected == guild.id {
                                            if scenePhase == .active && UIApplication.shared.applicationState == .active {activityDraft.userLeftRoute()}
                                            selected=nil;hubGuildID=nil;hubTab = .feed;hubCompactTitle=false
                                            if !edit {store.closeDetail()}
                                        }
                                    })) {GuildObservedDestination(store:store) {detailView}} label: {
                                        GuildIdentityRow(guild:guild,isPrimary:snapshot.primaryGuildId == guild.id)
                                    }.disabled((!canAct || activityDraft.suspended) && selected != guild.id)
                                }
                            }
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

    private func suspendPresentedEditor() {
        guard edit,!editorSuspended else { return }
        editorSuspended=true;editorSceneActive=false
        editResumeWork?.cancel();editResumeWork=nil
        suspendPrivateScreen()
    }
    private func resumePresentedEditor() {
        guard edit,UIApplication.shared.applicationState == .active else { return }
        editorSceneActive=true;editorSuspended=false
        guard editNeedsRevalidation,editResumeWork == nil else { return }
        let owner=sessionStore.userID
        editResumeWork=Task {
            await refreshOpenEditor()
            // A newer suspend/owner transition owns its own work handle.
            if !Task.isCancelled,sessionStore.userID == owner,editorSceneActive { editResumeWork=nil }
        }
    }
    private func suspendPrivateScreen() {
        clearTagCheck()
        directoryActions.suspend(sessionStore.userID)
        // An unsent create form contains only the owner's ordinary draft.
        // Keep it in place across app switches; discard remote/private
        // context and invitation secrets, and revalidate before submission.
        let keepCreate = landingSheet == .create && currentOwner && !store.mutationLocked
        let keepEdit = edit && editSnapshot != nil && currentOwner && !store.authorizationDenied
        let keepDirectory=landingSheet == .join && !directoryInviteActive && currentOwner && !store.authorizationDenied
        preserveLandingFeedback = !keepCreate && !keepDirectory
        activityRestoreGeneration=UUID(); restoringActivity=false
        if currentOwner, !store.authorizationDenied, activityDraft.owner == sessionStore.userID,
           activityDraft.route != nil, activityDraft.guildID != nil {
            if selected == activityDraft.guildID { activityDraft.automaticRestore=true }
            activityDraft.suspended=true
        } else { activityDraft.clear() }
        cancelGuildSwitch();cancelRootRevalidation();pickerLandingAction=nil;myGuilds=false
        if rootGuildID != nil,currentOwner,!store.authorizationDenied {
            rootNeedsRevalidation=true;selected=rootGuildID
        } else {rootGuildID=nil;rootNeedsRevalidation=false;selected=nil}
        activityRoute=nil;primaryShortcut=nil;manage=false;memberManage=false;resumedTitleMember=nil;inviteTarget=nil
        if keepEdit {
            editNeedsRevalidation=true; editRevalidationToken=UUID(); editRevalidating=false
            renameConfirmation=false; reloadEditConfirmation=false
            code=""
        } else { edit=false; clearEditDraft() }
        if keepCreate || keepDirectory {
            code = ""
            store.clearPreview(clearError: false)
        } else {
            landingSheet = nil;directoryInviteActive=false
            if !keepEdit { clearLandingDraft() }
        }
        store.suspend()
    }

    private func beginEdit(_ guild: GuildSummary) {
        guard let snapshot=GuildEditSnapshot(guild),currentOwner else { return }
        store.beginSheet(); editSnapshot=snapshot; editNeedsRevalidation=false; editConflict=false
        editRevalidationToken=UUID(); editRevalidating=false
        editorSceneActive=UIApplication.shared.applicationState == .active;editorSuspended=false
        name=guild.name; description=guild.description; resetIdentityFields(guild); edit=true
    }
    private func clearEditDraft() {
        guard editSnapshot != nil else { return }
        editSnapshot=nil;editNeedsRevalidation=false;editConflict=false;reloadEditConfirmation=false
        editRevalidationToken=UUID();editRevalidating=false
        editResumeWork?.cancel();editResumeWork=nil;editorSceneActive=false;editorSuspended=false
        editorFocus=nil;name="";description="";resetIdentityFields()
    }
    private func revokeEditor() {
        guard edit else { return }
        if store.retry?.op == "edit_guild_details",store.retry?.guildId == editSnapshot?.id { store.clearRetry() }
        edit=false;clearEditDraft()
        store.error="You no longer have permission to edit this guild."
    }
    private func refreshOpenEditor() async {
        guard edit,let snapshot=editSnapshot,currentOwner,editorSceneActive,UIApplication.shared.applicationState == .active,!editRevalidating else { return }
        let token=UUID()
        editRevalidationToken=token;editRevalidating=true;editNeedsRevalidation=true
        defer { if editRevalidationToken == token { editRevalidating=false } }
        guard await store.revalidateEdit(snapshot.id), !Task.isCancelled,
              editRevalidationToken == token,edit,editSnapshot == snapshot,currentOwner,editorSceneActive,UIApplication.shared.applicationState == .active,
              let guild=store.detail?.guild else { return }
        guard snapshot.permits(guild) else { revokeEditor();return }
        editNeedsRevalidation=false
        // Restore ordinary navigation if its row is still in the loaded list.
        if rootGuildID == snapshot.id {selected=snapshot.id;rootNeedsRevalidation=false}
        else if store.list?.guilds?.contains(where:{$0.id==snapshot.id}) == true { selected=snapshot.id }
    }
    private func reloadEditor() {
        Task {
            await refreshOpenEditor()
            guard editAuthorized,let guild=store.detail?.guild else { return }
            beginEdit(guild)
        }
    }
    private func open(_ sheet: LandingSheet) {
        guard canOpen else { return }
        preserveLandingFeedback = false; clearLandingDraft(); store.beginSheet();directoryInviteActive=false
        if sheet == .join { directoryActions.resume(sessionStore.userID) }
        landingSheet = sheet
    }
    private func clearLandingDraft() {
        editorFocus=nil
        name = ""; description = ""; code = ""; resetIdentityFields(); store.clearPreview(clearError: false)
    }
    private func landingDismissed() {
        directoryInviteActive=false; clearLandingDraft()
        // A server-confirmed update may still have a failed list refresh. Keep
        // that actual recovery visible after success dismisses the sheet.
        if !preserveLandingFeedback { store.clearPreview() }
        preserveLandingFeedback = false
        if reopenPickerAfterLanding {
            reopenPickerAfterLanding=false
            if rootGuildID != nil,currentOwner,scenePhase == .active {myGuilds=true}
        }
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
        if store.retry?.requiresExactReceiptRecovery != true {
            Button("Refresh") { Task { await store.refreshAfterDiscardableFailure() } }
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
        if (store.error != nil || store.retry != nil) && !(showsTagErrors && tagError != nil && store.retry == nil) &&
            !(isEditing && editStale && store.error == "Refresh Guilds before trying again.") {
            Section {
                Text(store.error ?? "The update couldn’t be confirmed. Retry the same request.")
                    .foregroundStyle(.secondary)
                    .accessibilityIdentifier("guild.sheet.error")
                if let retry = store.retry {
                    Button("Retry Update") { submitSheet(retry, isEditing: isEditing) }
                        .disabled(store.busy || (isEditing && !editAuthorized)).accessibilityIdentifier("guild.sheet.retry")
                }
                if (store.retry == nil && store.list == nil) || (isEditing && editNeedsRevalidation) {
                    Button("Refresh Guilds") { Task { if isEditing { await refreshOpenEditor() } else { await store.refresh() } } }
                        .disabled(store.busy).accessibilityIdentifier("guild.sheet.refresh")
                }
            }
        }
    }
    private var joinForm: some View {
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
            .navigationTitle("Invitation Code")
            .navigationBarTitleDisplayMode(.inline)
            .navigationBarBackButtonHidden(sheetLocked)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Close", systemImage: "xmark") { landingSheet = nil }
                        .labelStyle(.iconOnly).tint(.primary).disabled(sheetLocked).accessibilityIdentifier("guild.join.close")
                }
            }
        .interactiveDismissDisabled(sheetLocked)
    }

    private func submitSheet(_ command: GuildCommand, isEditing: Bool = false) {
        Task {
            if isEditing && !editAuthorized { return }
            if await store.mutate(command) {
                if isEditing { edit = false }
                else { preserveLandingFeedback = true; landingSheet = nil }
            } else if isEditing && store.retry == nil && store.error == "Refresh Guilds before trying again." {
                editConflict=true
            }
        }
    }
    private func selectedHubTab(for guild:GuildSummary)->GuildHubTab {
        if activityDraft.suspended,
           activityDraft.matches(sessionStore.userID,guild.id,.members) {return .members}
        if activityDraft.suspended,
           activityDraft.matches(sessionStore.userID,guild.id,.events) {return .events}
        if activityDraft.suspended,
           activityDraft.matches(sessionStore.userID,guild.id,.feed) {return .feed}
        return hubGuildID == guild.id ? hubTab : .feed
    }
    private func selectHubTab(_ tab:GuildHubTab, guild:GuildSummary) {
        let previous=selectedHubTab(for:guild)
        guard previous != tab,currentOwner,scenePhase == .active,!store.mutationLocked,
              !activityDraft.hasReceipt,store.feedActivity.retry == nil,store.eventActivity.retry == nil else{return}
        if store.activityAccessNeedsRevalidation {
            guard !store.busy,let owner=sessionStore.userID else{return}
            Task {
                guard await store.revalidateActivityMembership(guild.id,owner:owner),
                      currentOwner,sessionStore.userID == owner,scenePhase == .active,
                      let fresh=store.detail?.guild,fresh.id == guild.id,selectedHubTab(for:fresh) == previous,!Task.isCancelled else{return}
                selectHubTab(tab,guild:fresh)
            }
            return
        }
        // An in-flight write or a retained ambiguous result must not be
        // discarded by switching sections; an initial read can be cancelled.
        if previous == .feed {
            guard !store.feedActivity.writing else{return}
            store.feedActivity.leaveScreen()
        } else if previous == .events {
            guard !store.eventActivity.writing else{return}
            store.eventActivity.leaveScreen()
        }
        if !activityDraft.suspended {activityDraft.clear()}
        hubGuildID=guild.id;hubTab=tab
        activityRoute=tab == .feed ? .feed : tab == .events ? .events : nil
    }
    private func hubContext(_ guild:GuildSummary)->GuildHubContext {
        GuildHubContext(guild:guild,
            selection:Binding(get:{selectedHubTab(for:guild)},set:{selectHubTab($0,guild:guild)}),
            compactTitle:Binding(get:{hubGuildID == guild.id && hubCompactTitle},set:{if hubGuildID == guild.id {hubCompactTitle=$0}}),
            store:store,showsFeedback:!edit && !manage && !memberManage)
    }
    @ViewBuilder private var hubDetailContent: some View {
        if currentOwner,scenePhase != .background,let snapshot=store.detail,let guild=snapshot.guild,
           rootGuildID == nil || rootGuildID == guild.id,let owner=sessionStore.userID {
            let hub=hubContext(guild)
            GuildHubActivityHost(guild:guild,owner:owner,journal:activityDraft,hub:hub,
                memberAction:{guildMemberToolbarAction(guild)},
                manage:{guildManageMenu(guild)}) { height,portraits in
                membersRows(height,portraits:portraits)
            }
            .id("\(owner):\(guild.id)")
        } else if store.busy || (rootGuildID != nil && store.error == nil && !store.authorizationDenied) {
            CenteredAccountPlaceholder(identifier:"guild.hub.loading") { ProgressView("Loading Guild") }
                .navigationTitle("").navigationBarTitleDisplayMode(.inline)
        } else if let id=rootGuildID,!store.authorizationDenied {
            CenteredAccountPlaceholder(identifier:"guild.hub.error") {
                ContentUnavailableView {
                    Label("Guild Unavailable",systemImage:"shield")
                } description: {Text(store.error ?? "Try again to load this guild.")} actions: {
                    Button("Retry") {resumeRootGuild(id)}.disabled(store.busy)
                    Button("My Guilds") {invalidateRootGuild();store.closeDetail()}
                }
            }.navigationTitle("").navigationBarTitleDisplayMode(.inline)
        } else {
            CenteredAccountPlaceholder(identifier:"guild.hub.error") {
                ContentUnavailableView("Guild Unavailable",systemImage:"shield",description:Text("This guild is no longer available. Return to Guilds to refresh."))
            }.navigationTitle("").navigationBarTitleDisplayMode(.inline)
        }
    }
    private var detailView: some View {
        memberPresentation(hubDetailContent)
        .task(id:store.detail?.guild?.id) {
            guard let guild=store.detail?.guild,currentOwner else{return}
            let target=selectedHubTab(for:guild)
            if hubGuildID != guild.id {hubCompactTitle=false}
            hubGuildID=guild.id;hubTab=target
            if activityDraft.suspended,activityDraft.matches(sessionStore.userID,guild.id,target == .members ? .members : target == .events ? .events : .feed) {
                activityRoute=activityDraft.route
            }
        }
        .overlay { successOverlay(visible:!edit && !manage && !memberManage) }
        .onDisappear { store.dismissNotice() }
        .sheet(isPresented:$manage) { manageSheet.dynamicTypeSize(typeSize) }
        .sheet(item:$announcementSettings) { scope in GuildAnnouncementSettingsView(scope:scope).dynamicTypeSize(typeSize) }
        .navigationDestination(item:$messageTarget) { target in
            if let owner=sessionStore.userID {MessageConversationView(owner:owner,target:target)}
        }
        .onChange(of:sessionStore.userID) {_,_ in messageTarget=nil}
    }

    private func guildManageMenu(_ guild:GuildSummary)->some View {
        Menu {
            if guild.role != nil {
                Button("Guild Messages",systemImage:"message") {messageTarget = .init(kind:.guild,targetId:guild.id,title:guild.name)}
                    .accessibilityIdentifier("messages.guild.open")
            }
            if rootGuildID != nil {
                Button("My Guilds",systemImage:"shield") {myGuilds=true}
                    .disabled(activityDraft.suspended).accessibilityIdentifier("guild.detail.my-guilds")
            }
            if ["owner","admin"].contains(guild.role ?? "") {
                Button("Edit Guild",systemImage:"pencil") {
                    beginEdit(guild)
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
            if let owner=sessionStore.userID {
                Button("Announcement Notifications",systemImage:"bell") {
                    announcementSettings=GuildAnnouncementScope(guildID:guild.id,guildName:guild.name,owner:owner)
                }.accessibilityIdentifier("guild.announcements.open")
            }
            Button("Manage Guild",systemImage:"gearshape") { store.beginSheet(); directoryActions.resume(sessionStore.userID); manage=true }
                .accessibilityIdentifier("guild.manage.open")
        } label: {
            Image(systemName:"ellipsis")
        }.tint(.primary).accessibilityLabel("More").disabled(!canAct).accessibilityIdentifier("guild.detail.manage")
    }

    private func guildMemberToolbarAction(_ guild:GuildSummary)->GuildHubToolbarAction? {
        guard currentOwner,scenePhase != .background,selectedHubTab(for:guild) == .members,
              ["owner","admin"].contains(guild.role ?? "") else{return nil}
        return GuildHubToolbarAction(title:"Add Members",identifier:"guild.members.add.toolbar",enabled:canAct) {
            openMemberInvitation(guildID:guild.id)
        }
    }

    // Native Label/List owns all row spacing and touch geometry. Only the
    // common artwork slot establishes optical alignment between action and member.
    private static let memberPortraitSize:CGFloat=34

    private func openMemberInvitation(guildID:String) {
        guard currentOwner,scenePhase == .active,canAct,!memberManage,
              let guild=store.detail?.guild,guild.id == guildID,
              ["owner","admin"].contains(guild.role ?? "") else{return}
        store.beginSheet();memberManage=true
    }

    @ViewBuilder private func membersRows(_ height:CGFloat,portraits:GuildMemberPortraitMemory) -> some View {
            if let snapshot=store.detail, let guild=snapshot.guild {
                if ["owner","admin"].contains(guild.role ?? "") {
                    Button {
                        openMemberInvitation(guildID:guild.id)
                    } label: {
                        Label {
                            Text("Add Members")
                        } icon: {
                            // The badge extends asymmetrically: use a smaller native body-size glyph,
                            // centered by the same artwork slot as the portrait.
                            Image(systemName:"person.badge.plus").font(.system(size:17))
                                .frame(width:Self.memberPortraitSize,height:Self.memberPortraitSize)
                                .accessibilityHidden(true)
                        }
                    }
                    .disabled(!canAct).accessibilityIdentifier("guild.members.add")
                }
                if snapshot.members?.isEmpty == true {
                    GuildHubPlaceholder(height:height,identifier:"guild.members.empty.viewport") {
                        ContentUnavailableView("No Members",systemImage:"person.2")
                    }
                }
                ForEach(snapshot.members ?? []) { member in
                    NavigationLink { GuildObservedMemberDestination(store:store,journal:activityDraft) { memberDetail(member.id) } } label: {
                        Label {
                            ViewThatFits(in:.horizontal) {
                                HStack {
                                    Text(member.username).foregroundStyle(.primary)
                                    Spacer()
                                    if let pill=member.displayPill { memberTitlePill(pill, custom:member.title != nil) }
                                }
                                VStack(alignment:.leading) {
                                    Text(member.username).foregroundStyle(.primary)
                                    if let pill=member.displayPill { memberTitlePill(pill, custom:member.title != nil) }
                                }
                            }
                        } icon: {
                            GuildMemberPortrait(name:member.username,url:member.photoURL,size:Self.memberPortraitSize,memory:portraits)
                                .frame(width:Self.memberPortraitSize,height:Self.memberPortraitSize)
                                .accessibilityHidden(true)
                        }
                    }
                    .accessibilityIdentifier("guild.member.\(member.id)")
                }
                if activityDraft.matches(sessionStore.userID,guild.id,.members), activityDraft.suspended,
                   let draft=activityDraft.memberTitle, guild.role == "owner" {
                    if snapshot.members?.contains(where:{$0.id == draft.memberID}) == true {
                        Button("Resume Title Draft") { resumedTitleMember=draft.memberID }
                            .disabled(store.busy).accessibilityIdentifier("guild.member.title.resume")
                    } else if snapshot.hasMoreMembers == true {
                        Text("Load more members to resume your title draft.").foregroundStyle(.secondary)
                    }
                    Button("Discard Title Draft",role:.destructive) {activityDraft.clear();store.clearRetry()}
                        .disabled(store.mutationLocked || activityDraft.hasReceipt)
                        .accessibilityIdentifier("guild.member.title.discard")
                }
                if snapshot.hasMoreMembers == true {
                    Button("Load More") { Task { await store.moreMembers() } }.disabled(!canAct && store.retry?.op != "set_member_title")
                }
            } else if store.busy { ProgressView("Loading Members") }
            else { ContentUnavailableView("Members Unavailable",systemImage:"person.2") }
    }

    private func memberPresentation<Content:View>(_ content:Content)->some View {
        content
        .sheet(isPresented:$memberManage) { memberInviteSheet }
        .navigationDestination(item:$resumedTitleMember) { id in
            GuildObservedMemberDestination(store:store,journal:activityDraft) { memberDetail(id) }
        }
        .task(id:(store.detail?.guild).map { "\($0.id):\(selectedHubTab(for:$0).rawValue)" }) {
            guard let guild=store.detail?.guild,selectedHubTab(for:guild) == .members,activityDraft.matches(sessionStore.userID,guild.id,.members),
                  activityDraft.suspended,let draft=activityDraft.memberTitle else{return}
            guard guild.role == "owner" else {
                activityDraft.clear();return
            }
            guard store.detail?.members?.contains(where:{$0.id == draft.memberID}) == true else {
                // A later-page member has not yet been reauthorized. Keep only
                // the local draft; never expose it as fetched member data.
                if store.detail?.hasMoreMembers != true && !activityDraft.hasReceipt {activityDraft.clear()}
                return
            }
            if activityDraft.automaticRestore { resumedTitleMember=draft.memberID }
        }
    }

    private func memberTitlePill(_ value:String, custom:Bool) -> some View {
        Text(value).font(.caption.weight(.semibold))
            .foregroundStyle(Color.accentColor)
            .padding(.horizontal,8).padding(.vertical,4)
            .background(Color.accentColor.opacity(0.12),in:Capsule())
            .accessibilityLabel(custom ? "Title: \(value)" : value)
            .accessibilityIdentifier("guild.member.pill")
    }

    private func memberTitleDraft(_ guild:GuildSummary,_ member:GuildMember) -> GuildActivityDraftJournal.MemberTitle? {
        guard activityDraft.matches(sessionStore.userID,guild.id,.members),
              activityDraft.memberTitle?.memberID == member.id else{return nil}
        return activityDraft.memberTitle
    }

    @ViewBuilder private func memberTitleEditor(_ guild:GuildSummary,_ member:GuildMember) -> some View {
        let draft=memberTitleDraft(guild,member)
        let input=draft?.input ?? member.title ?? ""
        let normalized=GuildMemberTitle.normalized(input)
        let valid=GuildMemberTitle.valid(input)
        let stale=draft.map{$0.expected != member.title} ?? false
        Section {
            LabeledContent("Role",value:member.role?.capitalized ?? "Member")
                .accessibilityIdentifier("guild.member.role")
            if guild.role == "owner", currentOwner {
                LabeledContent("Title") {
                    TextField("Optional",text:Binding(get:{
                        memberTitleDraft(guild,member)?.input ?? member.title ?? ""
                    },set:{ value in
                        guard canAct,let owner=sessionStore.userID,store.detail?.guild?.role == "owner" else{return}
                        if memberTitleDraft(guild,member) == nil {
                            activityDraft.begin(owner,guild.id,.members)
                            activityDraft.memberTitle = .init(memberID:member.id,expected:member.title,input:value)
                        } else {activityDraft.memberTitle?.input=value}
                    })).multilineTextAlignment(.trailing)
                    .accessibilityIdentifier("guild.member.title.field")
                    .disabled(!canAct || (activityDraft.memberTitle != nil && draft == nil))
                }
                if let preview=normalized ?? (["owner","admin"].contains(member.role ?? "") ? member.role?.capitalized : nil) {
                    LabeledContent("Preview") {memberTitlePill(preview,custom:normalized != nil)}
                        .accessibilityIdentifier("guild.member.title.preview")
                }
                if !valid {Text("Use up to 24 characters without control or formatting characters.").foregroundStyle(.secondary)}
                if stale || store.titleConflict {
                    Text("The title changed. Reload its current value before saving.").foregroundStyle(.secondary)
                    Button("Reload Title") {
                        Task {
                            await store.refresh()
                            guard currentOwner,let owner=sessionStore.userID,store.detail?.guild?.id == guild.id,
                                  store.detail?.guild?.role == "owner",store.error == nil,
                                  let fresh=store.detail?.members?.first(where:{$0.id == member.id}) else{return}
                            store.clearRetry();activityDraft.begin(owner,guild.id,.members)
                            activityDraft.memberTitle = .init(memberID:member.id,expected:fresh.title,input:fresh.title ?? "")
                        }
                    }.disabled(!canAct)
                    .accessibilityIdentifier("guild.member.title.reload")
                }
                if draft != nil {
                    Button("Cancel Title Edit",role:.cancel) {activityDraft.clear();store.clearRetry()}
                        .disabled(!canAct).accessibilityIdentifier("guild.member.title.cancel")
                }
            } else if let title=member.title {
                LabeledContent("Title",value:title).accessibilityIdentifier("guild.member.title.read")
            }
        } footer: {
            if guild.role == "owner" { Text("Titles are cosmetic and don’t change member permissions.") }
        }
    }

    private func memberDetail(_ id:String) -> some View {
        List {
            if let snapshot=store.detail,let guild=snapshot.guild,
               let member=snapshot.members?.first(where:{ $0.id == id }) {
                Section {
                    VStack(spacing:12) {
                        PersonPortrait(name:member.username,url:member.photoURL,size:96)
                        Text(member.username).font(.title2.weight(.semibold)).multilineTextAlignment(.center)
                    }.frame(maxWidth:.infinity).padding(.vertical,20)
                }.listRowBackground(Color.clear).listRowSeparator(.hidden)
                status
                memberTitleEditor(guild,member)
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
        .toolbar {
            if let guild=store.detail?.guild,guild.role == "owner",
               let member=store.detail?.members?.first(where:{$0.id == id}) {
                let draft=memberTitleDraft(guild,member)
                ToolbarItem(placement:.confirmationAction) {
                    Button("Save") {
                        guard let draft, canAct, scenePhase == .active, activityDraft.memberTitle?.receipt == nil,
                              draft.expected == member.title,
                              GuildMemberTitle.valid(draft.input),!store.titleConflict,
                              GuildMemberTitle.normalized(draft.input) != draft.expected else{return}
                        let command=GuildCommand(op:"set_member_title",guildId:guild.id,targetId:member.id,requestId:UUID(),
                            title:GuildMemberTitle.normalized(draft.input),expectedTitle:draft.expected)
                        activityDraft.memberTitle?.receipt=command
                        Task {
                            let confirmed=await store.mutate(command)
                            if !confirmed,store.retry == nil,activityDraft.memberTitle?.receipt?.requestId == command.requestId {
                                activityDraft.memberTitle?.receipt=nil
                            }
                        }
                    }.disabled(!canAct || store.titleConflict || (draft.map {
                        $0.receipt != nil ||
                        $0.expected != member.title || !GuildMemberTitle.valid($0.input) ||
                        GuildMemberTitle.normalized($0.input) == $0.expected
                    } ?? true))
                    .buttonStyle(.borderedProminent)
                    .accessibilityIdentifier("guild.member.title.save")
                }
            }
        }
        .onAppear {
            if activityDraft.memberTitle?.memberID == id {activityDraft.suspended=false}
        }
        .onDisappear {
            if activityDraft.memberTitle?.memberID == id,scenePhase == .active,
               UIApplication.shared.applicationState == .active {
                // Deliberate Back keeps an unsaved draft available explicitly.
                activityDraft.suspended=true;activityDraft.automaticRestore=false
            }
        }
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
                        .labelStyle(.iconOnly).tint(.primary).disabled(store.busy).accessibilityIdentifier("guild.members.add.close")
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
                        if let owner=sessionStore.userID {
                            GuildDirectoryManageSection(guild:guild,owner:owner,actions:directoryActions,enabled:!store.busy && store.retry==nil) {
                                Task { await store.refresh() }
                            }
                        }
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
                .overlay {
                    successOverlay()
                    if let notice=directoryActions.notice { TransientSuccessHUD(message:notice,accessibilityID:"guild.directory.notice") }
                }
                .toolbar {
                    ToolbarItem(placement:.cancellationAction) {
                        Button("Close",systemImage:"xmark") { manage=false; memberManage=false; inviteTarget=nil; store.dismissNotice() }
                            .labelStyle(.iconOnly).tint(.primary).disabled(store.busy || directoryActions.busy).accessibilityIdentifier("guild.manage.close")
                    }
                }
                .confirmationDialog(confirmTitle,isPresented:Binding(get:{confirmCommand != nil},set:{if !$0 { confirmCommand=nil }}),titleVisibility:.visible) {
                    Button("Confirm",role:.destructive) { if let command=confirmCommand { Task { await store.mutate(command) } };confirmCommand=nil }
                }
        }.interactiveDismissDisabled(store.busy || directoryActions.busy)
    }
    private func editor(isEditing: Bool) -> some View {
        let showsIdentity = !isEditing || ownerEditor
        return NavigationStack {
            Form {
                sheetFeedback(isEditing:isEditing,showsTagErrors:showsIdentity)
                if isEditing && editNeedsRevalidation && store.error == nil && store.retry == nil {
                    Section {
                        if editRevalidating || store.busy {
                            ProgressView("Rechecking editing access…").accessibilityIdentifier("guild.editor.revalidating")
                        } else {
                            Text("Refresh Guilds to confirm editing access.").foregroundStyle(.secondary)
                            Button("Refresh Guilds") { Task { await refreshOpenEditor() } }
                                .accessibilityIdentifier("guild.sheet.refresh")
                        }
                    }
                }
                if isEditing && editStale {
                    Section {
                        Text("Guild details changed since you opened this editor. Reload the latest details before saving.")
                            .foregroundStyle(.secondary).accessibilityIdentifier("guild.editor.conflict")
                        Button("Reload Guild Details") { reloadEditConfirmation=true }
                            .accessibilityIdentifier("guild.editor.reload")
                    }
                }
                Section {
                    nameField
                    if showsIdentity { tagField(editing:isEditing).disabled(sheetLocked) }
                } footer: {
                    if showsIdentity { tagFooter(editing:isEditing) }
                }
                Section { descriptionField } footer: {
                    Text("Guilds are private, and membership never shares location.")
                }
                if showsIdentity {
                    // Like the dashboard editor, the preview belongs directly
                    // to the Form canvas, not inside the grouped picker card.
                    Section("Emblem") {
                        GuildEmblemPreview(emblem:emblem)
                            .listRowInsets(EdgeInsets())
                            .listRowBackground(Color.clear)
                            .listRowSeparator(.hidden)
                    }
                    Section { emblemRows }.disabled(sheetLocked)
                }
            }
            #if DEBUG && targetEnvironment(simulator)
            .overlay(alignment:.bottomLeading) {
                if isEditing,UITestFixtures.enabled,UITestFixtures.scenario.hasPrefix("guild-unified-") {
                    Text("Fixture editor status")
                        .font(.caption2).padding(2)
                        .accessibilityIdentifier("ui.guild-editor.state")
                        .accessibilityValue("active=\(editorSceneActive);suspended=\(editorSuspended);needs=\(editNeedsRevalidation);revalidating=\(editRevalidating);list=\(store.list != nil);detail=\(store.detail != nil);busy=\(store.busy);owner=\(currentOwner);snapshot=\(editSnapshot != nil);draft=\(editCanSave);auth=\(editAuthorized);reads=\(UITestFixtures.unifiedEditorDetailReads)")
                        .allowsHitTesting(false)
                }
            }
            #endif
            .task(id:tagTaskKey(editing:isEditing)) { await checkTagAvailability(editing:isEditing) }
            .scrollDismissesKeyboard(.interactively)
            .navigationTitle(isEditing ? "Edit Guild" : "Create Guild")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel", systemImage: "xmark") { landingSheet = nil; edit = false }
                        .labelStyle(.iconOnly).tint(.primary).disabled(sheetLocked).accessibilityIdentifier("guild.editor.close")
                }
                ToolbarItemGroup(placement: .keyboard) {
                    Spacer()
                    Button("Done") { finishGuildTextEntry() }.accessibilityIdentifier("guild.editor.keyboard-done")
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(isEditing ? "Save" : "Create") {
                        if isEditing {
                            if let old=editSnapshot?.tag,old != canonicalTag,ownerEditor { renameConfirmation=true }
                            else { saveUnifiedEditor() }
                        } else {
                            submitSheet(GuildCommand(op:"create_with_emblem",requestId:UUID(),name:name,description:description,
                                tag:canonicalTag,crest:emblem.crest,emblemColor:emblem.color,emblemShape:emblem.shape))
                        }
                    }
                    .disabled(isEditing ? (!canAct || !editAuthorized || editStale || !editCanSave || tagKnownUnavailable(editing:true)) :
                        (!canAct || !validGuildTag(tag) || tagKnownUnavailable(editing:false) || name.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty || name.count > 80 || description.count > 500 || name.contains(where:{$0.isNewline}) || description.contains(where:{$0.isNewline})))
                    .buttonStyle(.borderedProminent).accessibilityIdentifier("guild.editor.save")
                }
            }
            .confirmationDialog("Change this guild tag? The old tag is released immediately. Invitations and membership stay the same.",isPresented:$renameConfirmation,titleVisibility:.visible) {
                Button("Change Tag",role:.destructive) { saveUnifiedEditor() }
            }
            .alert("Reload Guild Details?",isPresented:$reloadEditConfirmation) {
                Button("Reload",role:.destructive) { reloadEditor() }
                Button("Keep Draft",role:.cancel) { }
            } message: { Text("Reloading replaces your unsaved changes with the latest guild details.") }
        }
        .interactiveDismissDisabled(sheetLocked)
    }
    private func saveUnifiedEditor() {
        guard editAuthorized,canAct,!editStale,!tagKnownUnavailable(editing:true),let snapshot=editSnapshot,
              let command=snapshot.command(name:name,description:description,tag:tag,emblem:emblem,requestID:UUID()) else { return }
        submitSheet(command,isEditing:true)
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
    private func tagField(editing: Bool) -> some View {
        LabeledInputRow("Tag") {
            HStack(spacing:6) {
                TextField(editing && editSnapshot?.tag == nil ? "Optional" : "Required",text:$tag)
                .textInputAutocapitalization(.characters)
                .autocorrectionDisabled().focused($editorFocus,equals:.tag).submitLabel(.done)
                .onSubmit { finishGuildTextEntry() }
                .accessibilityLabel("Tag").accessibilityIdentifier("Guild Tag")
                .onChange(of:canonicalTag) { _,_ in
                    if tagCheckScope?.tag != canonicalTag { clearTagCheck() }
                    if tagError != nil { store.error=nil }
                }
                if let key=tagKey(editing:editing),tagCheckScope == key,tagCheckResult == .available {
                    Image(systemName:"checkmark.circle.fill").foregroundStyle(.green)
                        .accessibilityLabel("Tag available").accessibilityIdentifier("guild.tag.available")
                }
            }
        }
    }
    @ViewBuilder private var emblemRows: some View {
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
        guard (editing ? editorSceneActive : scenePhase == .active), currentOwner, store.list != nil, !store.authorizationDenied,
              !store.mutationLocked, !store.busy, tagError == nil else { return nil }
        if editing {
            guard editAuthorized, ownerEditor, !editStale, let snapshot=editSnapshot else { return nil }
            return GuildTagCheckKey.make(owner:sessionStore.userID,guildID:snapshot.id,input:tag,currentTag:snapshot.tag)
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
            if UIAccessibility.isVoiceOverRunning {
                UIAccessibility.post(notification:.announcement,argument:available ? "Tag available" : "Tag unavailable")
            }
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
            } else if editing, validGuildTag(tag), canonicalTag == editSnapshot?.tag {
                Text("Current tag").foregroundStyle(.secondary).accessibilityIdentifier("guild.tag.current")
            } else if let key=tagKey(editing:editing) {
                switch tagCheckScope == key ? tagCheckResult : nil {
                case .available:
                    EmptyView()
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
            } else if editing && editSnapshot?.tag == nil && tag.isEmpty {
                Text("A tag is optional unless you change the emblem.")
            } else {
                Text("Tags are unique and separate from invitations.")
            }
            if editing, editSnapshot?.tag != nil { Text("Tags can change once every 24 hours.") }
        }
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
