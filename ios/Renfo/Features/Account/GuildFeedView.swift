import SwiftUI

struct GuildContentCommand: Encodable, Sendable {
    let op: String
    let guildId: String
    var itemId: String? = nil
    var postId: String? = nil
    var requestId: UUID? = nil
    var body: String? = nil
    var revision: Int? = nil
    var pinned: Bool? = nil
    var beforeId: String? = nil
    var beforeAt: String? = nil
    var beforePinned: Bool? = nil
}
struct GuildFeedItem: Decodable, Identifiable, Sendable {
    let id: String
    let authorId: String
    let username: String
    let body: String
    let createdAt: String
    let revision: Int
    let canEdit: Bool
    let canDelete: Bool
    var kind: String?
    var pinned: Bool?
    var canPin: Bool?
    var displayedTime: String {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        var date = formatter.date(from: createdAt)
        if date == nil {
            formatter.formatOptions = [.withInternetDateTime]
            date = formatter.date(from: createdAt)
        }
        return date?.formatted() ?? "Date unavailable"
    }
}
struct GuildContentResponse: Decodable, Sendable {
    var items: [GuildFeedItem]?
    var ok: Bool?
    var id: String?
}
enum GuildContentService {
    static func execute<Command: Encodable, Result: Decodable>(
        _ command: Command, endpoint: String = "feed", owner: String, as type: Result.Type
    ) async throws -> Result {
        guard let session = await AuthService.shared.currentSession(), !session.isExpired,
              session.user.id.uuidString.caseInsensitiveCompare(owner) == .orderedSame else {
            throw APIError.missingAuthToken
        }
        let response = try await APIClient.shared.request(
            url: RenfoAPIConfig.apiBaseURL.appending(path: "api/guild-\(endpoint)"), method: "POST",
            headers: ["Authorization": "Bearer \(session.accessToken)", "Cache-Control": "no-store"],
            body: JSONEncoder().encode(command), timeoutInterval: 10, cachePolicy: .reloadIgnoringLocalCacheData)
        try Task.checkCancellation()
        return try APIClient.shared.decode(type, from: response)
    }
    static func restricted(_ error: Error) -> Bool {
        guard let api = error as? APIError else { return false }
        switch api {
        case .missingAuthToken: return true
        case .http(let code, _): return [401, 403, 404].contains(code)
        default: return false
        }
    }
    static func retryable(_ error: Error) -> Bool {
        guard let api = error as? APIError else { return true }
        if case .http(let code, _) = api { return code >= 500 }
        return !restricted(error)
    }
}

@MainActor
private final class GuildFeedStore: ObservableObject {
    @Published var posts: [GuildFeedItem]?
    @Published var comments: [GuildFeedItem]?
    @Published var selected: String?
    @Published var busy = false
    @Published var error: String?
    @Published var notice: String?
    @Published var retry: GuildContentCommand?
    @Published var morePosts = false
    @Published var moreComments = false
    private var generation = UUID()
    func reset() {
        generation = UUID(); posts = nil; comments = nil; selected = nil
        busy = false; error = nil; notice = nil; retry = nil; morePosts = false; moreComments = false
    }
    private func fail(_ err: Error) {
        if GuildContentService.restricted(err) {
            posts = nil; comments = nil; selected = nil; retry = nil
        }
        error = (err as? APIError)?.errorDescription ?? "Unable to load activity. Try again."
    }
    private func page(_ command: GuildContentCommand, owner: String) async throws -> [GuildFeedItem] {
        let res = try await GuildContentService.execute(command, owner: owner, as: GuildContentResponse.self)
        guard let items = res.items, items.count <= 20 else { throw APIError.invalidResponse }
        return items
    }
    private func list(_ guild: String, owner: String, token: UUID) async throws {
        let items = try await page(GuildContentCommand(op: "list", guildId: guild), owner: owner)
        guard generation == token, !Task.isCancelled else { return }
        posts = items; morePosts = items.count == 20
        if let selected, items.contains(where: { $0.id == selected }) {
            let replies = try await page(GuildContentCommand(op: "comments", guildId: guild, postId: selected), owner: owner)
            guard generation == token, !Task.isCancelled else { return }
            comments = replies; moreComments = replies.count == 20
        } else {
            selected = nil; comments = nil; moreComments = false
        }
    }
    func refresh(_ guild: String, owner: String) async {
        guard !busy, retry == nil else { return }
        let token = generation
        busy = true; error = nil
        defer { if token == generation { busy = false } }
        do { try await list(guild, owner: owner, token: token) }
        catch { if token == generation, !Task.isCancelled { fail(error) } }
    }
    func choose(_ post: String, guild: String, owner: String) async {
        guard !busy, retry == nil else { return }
        if selected == post { selected = nil; comments = nil; return }
        selected = post; comments = nil; moreComments = false
        let token = generation
        busy = true; error = nil
        defer { if token == generation { busy = false } }
        do {
            let items = try await page(GuildContentCommand(op: "comments", guildId: guild, postId: post), owner: owner)
            guard token == generation, !Task.isCancelled else { return }
            comments = items; moreComments = items.count == 20
        } catch { if token == generation, !Task.isCancelled { fail(error) } }
    }
    func next(_ guild: String, owner: String, replies: Bool) async {
        guard !busy, retry == nil, let last = (replies ? comments : posts)?.last else { return }
        if replies && selected == nil { return }
        let token = generation
        let command = GuildContentCommand(op: replies ? "comments" : "list", guildId: guild,
                                          postId: replies ? selected : nil, beforeId: last.id, beforeAt: last.createdAt,
                                          beforePinned: replies ? nil : (last.pinned ?? false))
        busy = true; error = nil
        defer { if token == generation { busy = false } }
        do {
            let items = try await page(command, owner: owner)
            guard token == generation, !Task.isCancelled else { return }
            if replies {
                let old = comments ?? []; comments = old + items.filter { next in !old.contains(where: { $0.id == next.id }) }
                moreComments = items.count == 20
            } else {
                let old = posts ?? []; posts = old + items.filter { next in !old.contains(where: { $0.id == next.id }) }
                morePosts = items.count == 20
            }
        } catch { if token == generation, !Task.isCancelled { fail(error) } }
    }
    func mutate(_ command: GuildContentCommand, owner: String) async -> Bool {
        guard !busy, retry == nil || retry?.requestId == command.requestId else { return false }
        let token = generation
        busy = true; error = nil; notice = nil
        defer { if token == generation { busy = false } }
        do {
            let result = try await GuildContentService.execute(command, owner: owner, as: GuildContentResponse.self)
            guard token == generation, !Task.isCancelled else { return false }
            guard result.ok == true, result.id?.lowercased() == command.itemId?.lowercased() else { throw APIError.invalidResponse }
        } catch {
            guard token == generation, !Task.isCancelled else { return false }
            retry = GuildContentService.retryable(error) ? command : nil; fail(error)
            return false
        }
        retry = nil; notice = "Updated."
        do { try await list(command.guildId, owner: owner, token: token) }
        catch { if token == generation, !Task.isCancelled { fail(error) } }
        return token == generation && !Task.isCancelled
    }
}

struct GuildFeedView: View {
    let guild: GuildSummary
    let owner: String
    @EnvironmentObject private var sessionStore: SessionStore
    @Environment(\.scenePhase) private var scenePhase
    @StateObject private var store = GuildFeedStore()
    @State private var draft = ""
    @State private var reply = ""
    @State private var editing: GuildFeedItem?
    @State private var editingReply: GuildFeedItem?
    @State private var confirm: GuildContentCommand?
    private var canAct: Bool { !store.busy && store.retry == nil && sessionStore.userID == owner }
    var body: some View {
        List {
            if sessionStore.userID == owner && scenePhase != .background {
                Section {
                    if store.busy { ProgressView("Loading Guild Activity") }
                    if let error = store.error { Text(error).foregroundStyle(.red).accessibilityIdentifier("guild.feed.error") }
                    if let notice = store.notice { Text(notice).foregroundStyle(.secondary) }
                    if let retry = store.retry {
                        Button("Retry Same Update") { submit(retry) }.disabled(store.busy)
                    } else {
                        Button("Refresh") { Task { await store.refresh(guild.id, owner: owner) } }.disabled(store.busy)
                    }
                }
                if let posts = store.posts {
                    Section(editing == nil ? "New Post" : "Edit Post") {
                        TextField("Write a post", text: $draft, axis: .vertical).lineLimit(3...8).disabled(!canAct)
                            .accessibilityIdentifier("guild.feed.draft")
                        Button(editing == nil ? "Post" : "Save Edits") {
                            submit(command(editing == nil ? "create" : "edit", id: editing?.id ?? UUID().uuidString, body: draft, rev: editing?.revision))
                        }.disabled(!canAct || !valid(draft, 4000))
                        if editing != nil { Button("Cancel Edit") { editing = nil; draft = "" }.disabled(!canAct) }
                    }
                    if posts.isEmpty {
                        ContentUnavailableView("No Guild Activity Yet", systemImage: "text.bubble", description: Text("Share the first post with your guild."))
                    }
                    ForEach(posts) { item in postSection(item) }
                    if store.morePosts {
                        Button("Older Posts") { Task { await store.next(guild.id, owner: owner, replies: false) } }.disabled(!canAct)
                    }
                }
            } else { ContentUnavailableView("Guild Unavailable", systemImage: "shield") }
        }
        .navigationTitle("Guild Feed")
        .task(id: "\(sessionStore.userID ?? ""):\(scenePhase == .background)") {
            store.reset(); draft = ""; reply = ""; editing = nil; editingReply = nil; confirm = nil
            if sessionStore.userID == owner && scenePhase != .background { await store.refresh(guild.id, owner: owner) }
        }
        .refreshable { await store.refresh(guild.id, owner: owner) }
        .confirmationDialog("Delete this item?", isPresented: Binding(get: { confirm != nil }, set: { if !$0 { confirm = nil } })) {
            Button("Delete", role: .destructive) { if let confirm { submit(confirm) } }
            Button("Cancel", role: .cancel) { confirm = nil }
        }
    }
    private func valid(_ text: String, _ max: Int) -> Bool { !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && text.count <= max }
    private func command(_ op: String, id: String, postId: String? = nil, body: String? = nil, rev: Int? = nil, pinned: Bool? = nil) -> GuildContentCommand {
        GuildContentCommand(op: op, guildId: guild.id, itemId: id, postId: postId, requestId: UUID(), body: body, revision: rev, pinned: pinned)
    }
    private func submit(_ command: GuildContentCommand) {
        Task { if await store.mutate(command, owner: owner) { draft = ""; reply = ""; editing = nil; editingReply = nil; confirm = nil } }
    }
    @ViewBuilder private func postSection(_ item: GuildFeedItem) -> some View {
        Section {
            VStack(alignment: .leading, spacing: 8) {
                HStack { Text(item.username).font(.headline); if item.pinned == true { Label("Pinned", systemImage: "pin.fill").font(.caption) } }
                Text(item.body)
                Text(item.displayedTime).font(.caption).foregroundStyle(.secondary)
            }
            Button(store.selected == item.id ? "Hide Comments" : "Comments") {
                reply = ""; editingReply = nil
                Task { await store.choose(item.id, guild: guild.id, owner: owner) }
            }.disabled(!canAct)
            if item.kind == "event" { NavigationLink("View Event") { GuildEventsView(guild:guild,owner:owner,initialID:item.id) } }
            if !item.canEdit { GuildReportButton(guildId: guild.id, kind: item.kind == "event" ? "event" : "post", targetId: item.id, owner: owner, targetLabel: "\(item.kind == "event" ? "Event" : "Post") by \(item.username)") }
            if item.kind == "post" {
                if item.canEdit { Button("Edit Post") { draft = item.body; editing = item }.disabled(!canAct) }
                if item.canPin == true { Button(item.pinned == true ? "Unpin" : "Pin") { submit(command("pin", id: item.id, pinned: item.pinned != true)) }.disabled(!canAct) }
                if item.canDelete { Button("Delete Post", role: .destructive) { confirm = command("delete", id: item.id) }.disabled(!canAct) }
            }
            if store.selected == item.id {
                if let comments = store.comments {
                    if comments.isEmpty { Text("No comments yet.").foregroundStyle(.secondary) }
                    ForEach(comments) { c in
                        VStack(alignment: .leading) {
                            Text(c.username).font(.headline); Text(c.body)
                            if !c.canEdit { GuildReportButton(guildId: guild.id, kind: "comment", targetId: c.id, owner: owner, targetLabel: "Comment by \(c.username)").buttonStyle(.borderless) }
                            if c.canEdit { Button("Edit Comment") { reply = c.body; editingReply = c }.buttonStyle(.borderless).disabled(!canAct) }
                            if c.canDelete { Button("Delete Comment", role: .destructive) { confirm = command("delete_comment", id: c.id) }.buttonStyle(.borderless).disabled(!canAct) }
                        }
                    }
                    if store.moreComments { Button("Older Comments") { Task { await store.next(guild.id, owner: owner, replies: true) } }.disabled(!canAct) }
                    TextField("Write a comment", text: $reply, axis: .vertical).lineLimit(2...5).disabled(!canAct)
                    Button(editingReply == nil ? "Comment" : "Save Comment") {
                        submit(command(editingReply == nil ? "comment" : "edit_comment", id: editingReply?.id ?? UUID().uuidString, postId: item.id, body: reply, rev: editingReply?.revision))
                    }.disabled(!canAct || !valid(reply, 2000))
                    if editingReply != nil { Button("Cancel Comment Edit") { reply = ""; editingReply = nil }.disabled(!canAct) }
                } else if store.busy { ProgressView("Loading Comments") }
            }
        }
    }
}
