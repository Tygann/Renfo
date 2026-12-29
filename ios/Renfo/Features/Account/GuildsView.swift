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
    @Published var friends: [FriendPerson] = []
    @Published var friendError = false
    @Published var busy = false
    @Published var error: String?
    @Published var notice: String?
    @Published var retry: GuildCommand?
    @Published var shareCode: String?
    @Published var lastCreated: UUID?
    private var owner: String?
    private var generation = UUID()
    @Published private(set) var selectedID: String?
    func reset(_ next: String? = nil) {
        generation = UUID(); owner = next; list = nil; detail = nil; preview = nil; friends = []
        friendError = false; busy = false; error = nil; notice = nil; retry = nil
        shareCode = nil; selectedID = nil; lastCreated = nil
    }
    func load(_ next: String?) async {
        if owner != next { reset(next) }
        guard next != nil, !busy else { return }
        await refresh()
    }
    func refresh() async {
        guard let owner, !busy else { return }
        let current = generation
        busy = true; error = nil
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
                        list = nil; closeDetail(); preview = nil; retry = nil
                    case .missingAuthToken:
                        list = nil; closeDetail(); preview = nil; retry = nil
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
        guard let owner, !busy, let token = guildInviteToken(code) else { return }
        let current = generation
        preview = nil; error = nil; busy = true
        defer { if current == generation { busy = false } }
        do {
            let response = try await GuildsService.execute(GuildCommand(op: "preview_link", token: token.uuidString), owner: owner)
            if current == generation, !Task.isCancelled { preview = response.invite }
        } catch { if current == generation && !Task.isCancelled { self.error = "That invitation is unavailable. Check the code or ask for a new invitation." } }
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
    func mutate(_ command: GuildCommand) async {
        guard let owner, !busy, retry == nil || retry?.requestId == command.requestId else { return }
        let current = generation
        busy = true; error = nil; notice = nil
        do {
            let response = try await GuildsService.execute(command, owner: owner)
            guard current == generation, !Task.isCancelled else { return }
            guard response.ok == true else { throw APIError.missingAuthToken }
            retry = nil
            notice = "Guild updated."
            if command.op == "create" { lastCreated = command.requestId }
            if command.op == "create_link" { shareCode = command.token }
            if command.op == "revoke_link" { shareCode = nil }
            if command.op == "accept_link" { preview = nil }
            if command.op == "leave" || command.op == "resign" { closeDetail() }
            busy = false
            await refresh()
        } catch {
            guard current == generation, !Task.isCancelled else { return }
            busy = false
            if let apiError = error as? APIError, case .http(let status, _) = apiError, status < 500 && status != 408 {
                retry = nil
                if status == 401 || status == 404 { closeDetail() }
            } else { retry = command }
            self.error = (error as? APIError)?.errorDescription ?? "The update couldn’t be confirmed. Retry the same request or refresh."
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
    @State private var create = false
    @State private var edit = false
    @State private var selected: String?
    @State private var confirmCommand: GuildCommand?
    @State private var confirmTitle = ""
    private var canAct: Bool { !store.busy && store.retry == nil }
    var body: some View {
        List {
            status
            if sessionStore.userID == nil {
                ContentUnavailableView("Sign In to Use Guilds", systemImage: "shield")
            } else if let snapshot = store.list {
                Section("Your Guilds") {
                    if snapshot.guilds?.isEmpty == true {
                        ContentUnavailableView("No Guilds Yet", systemImage: "shield", description: Text("Create a guild or accept an invitation. Guild membership does not share your location."))
                    }
                    ForEach(snapshot.guilds ?? []) { guild in
                        Button { selected = guild.id; Task { await store.select(guild.id) } } label: {
                            VStack(alignment: .leading) { Text(guild.name); Text(guild.role?.capitalized ?? "").font(.caption).foregroundStyle(.secondary) }
                        }.disabled(!canAct).accessibilityIdentifier("guild.row.\(guild.id)")
                    }
                }
                if snapshot.hasMoreGuilds == true { Button("Load More Guilds") { Task { await store.moreGuilds() } }.disabled(!canAct) }
                Section("Invitations") {
                    ForEach(snapshot.invites ?? []) { invite in
                        VStack(alignment: .leading) {
                            Text(invite.name).font(.headline); Text(invite.description).foregroundStyle(.secondary)
                            HStack {
                                Button("Accept") { issue("accept",guild: invite.id) }.buttonStyle(.borderedProminent)
                                Button("Decline",role: .destructive) { issue("decline",guild: invite.id) }.buttonStyle(.bordered)
                            }.disabled(!canAct)
                        }
                    }
                    if snapshot.invites?.isEmpty == true { Text("No pending invitations").foregroundStyle(.secondary) }
                }
                Section("Join with an Invitation Code") {
                    TextField("Invitation code", text: $code).textInputAutocapitalization(.never).autocorrectionDisabled().disabled(store.busy)
                    Button("Preview Invitation") { Task { await store.lookup(code) } }
                        .disabled(!canAct || guildInviteToken(code) == nil)
                    if let invite = store.preview {
                        Text(invite.name).font(.headline); Text(invite.description)
                        Button("Join Guild") { issue("accept_link",guild: invite.id,token: guildInviteToken(code)?.uuidString) }
                            .disabled(!canAct)
                    }
                }
            } else if store.busy { ProgressView("Loading Guilds") }
        }
        .navigationTitle("Guilds")
        .toolbar { ToolbarItem(placement: .primaryAction) { Button("Create Guild",systemImage:"plus") { create=true }.disabled(!canAct || store.list == nil) } }
        .sheet(isPresented: $create) { editor(isEditing: false) }
        .navigationDestination(isPresented: Binding(get: { selected != nil }, set: { if !$0 { selected=nil; store.closeDetail() } })) { detailView }
        .refreshable { await store.refresh() }
        .task(id: "\(sessionStore.userID ?? ""):\(scenePhase == .background)") {
            if scenePhase == .background { selected=nil; create=false; edit=false; store.reset() }
            else { await store.load(sessionStore.userID) }
        }
        .onChange(of: sessionStore.userID) { _, _ in selected=nil; create=false; edit=false; code="" }
        .onChange(of: code) { _, _ in store.preview=nil }
        .onChange(of: store.selectedID) { _, next in if next == nil { selected = nil } }
        .onChange(of: store.lastCreated) { _, next in if next != nil { name = ""; description = "" } }
    }
    @ViewBuilder private var status: some View {
        if let error = store.error {
            Section {
                Text(error).foregroundStyle(.secondary)
                if let retry=store.retry { Button("Retry Update") { Task { await store.mutate(retry) } } }
                Button("Refresh") { store.clearRetry(); Task { await store.refresh() } }
            }.disabled(store.busy)
        }
        if let notice=store.notice { Label(notice,systemImage:"checkmark.circle").foregroundStyle(.secondary) }
    }
    private var detailView: some View {
        List {
            status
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
                    Section { Button("Edit Guild") { name=guild.name; description=guild.description; edit=true }.disabled(!canAct) }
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
                TextField("Guild Name",text:$name)
                TextField("Description",text:$description,axis:.vertical).lineLimit(2...5)
                Text("Guilds are private, and membership never shares location.").foregroundStyle(.secondary)
            }.navigationTitle(isEditing ? "Edit Guild":"Create Guild")
            .toolbar {
                ToolbarItem(placement:.cancellationAction) { Button("Cancel") { create=false;edit=false } }
                ToolbarItem(placement:.confirmationAction) {
                    Button("Save") {
                        let command=GuildCommand(op:isEditing ? "edit":"create",guildId:isEditing ? selected:nil,requestId:UUID(),name:name,description:description)
                        create=false;edit=false; Task { await store.mutate(command) }
                    }.disabled(!canAct || name.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty || name.count>80 || description.count>500 || name.contains(where:{$0.isNewline}) || description.contains(where:{$0.isNewline}))
                }
            }
        }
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
