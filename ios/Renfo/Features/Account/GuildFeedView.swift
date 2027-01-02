import SwiftUI
import PhotosUI
import UIKit

struct GuildContentCommand: Encodable, Sendable {
    let op: String
    let guildId: String
    var itemId: String? = nil
    var postId: String? = nil
    var requestId: UUID? = nil
    var body: String? = nil
    var revision: Int? = nil
    var pinned: Bool? = nil
    var reaction: String? = nil
    var photoId: String? = nil
    var beforeId: String? = nil
    var beforeAt: String? = nil
    var beforePinned: Bool? = nil
}
enum GuildPostReaction: String, CaseIterable, Decodable, Sendable {
    case like, love, cheer
    var title: String {
        switch self { case .like: "Like"; case .love: "Love"; case .cheer: "Cheer" }
    }
    var symbol: String {
        switch self { case .like: "hand.thumbsup"; case .love: "heart"; case .cheer: "hands.clap" }
    }
}
struct GuildPostReactions: Decodable, Sendable {
    let like: Int
    let love: Int
    let cheer: Int
    let mine: GuildPostReaction?
    func count(_ reaction: GuildPostReaction) -> Int {
        switch reaction { case .like: like; case .love: love; case .cheer: cheer }
    }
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
    var reactions: GuildPostReactions?
    var photoId: String?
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
final class GuildFeedStore: ObservableObject {
    @Published var posts: [GuildFeedItem]?
    @Published var comments: [GuildFeedItem]?
    @Published var selected: String?
    @Published var busy = false
    @Published private(set) var writing = false
    @Published var error: String?
    @Published var notice: String?
    @Published var retry: GuildContentCommand?
    @Published private(set) var authorizationDenied = false
    var onAccessDenied:((String,String)->Void)?
    @Published private(set) var verifiedForEntry = false
    @Published var morePosts = false
    @Published var moreComments = false
    private var generation = UUID()
    private var scopedOwner: String?
    private var scopedGuild: String?
    func matches(owner: String, guild: String) -> Bool {
        scopedOwner == owner && scopedGuild == guild
    }
    func prepare(owner: String, guild: String) {
        guard !matches(owner: owner, guild: guild) else { return }
        reset(); scopedOwner = owner; scopedGuild = guild
    }
    func invalidate() {
        reset(); scopedOwner = nil; scopedGuild = nil
    }
    // Returning to this guild's Feed can reuse its last authorized list,
    // without retaining a selected comment thread or displaying an old toast.
    func leaveScreen() {
        generation=UUID(); busy=false; writing=false; verifiedForEntry=false
        selected = nil; comments = nil; moreComments = false; notice = nil
    }
    func reset() {
        generation = UUID(); posts = nil; comments = nil; selected = nil
        busy = false; writing=false; error = nil; notice = nil; retry = nil; morePosts = false; moreComments = false; authorizationDenied = false; verifiedForEntry=false
    }
    // Drop private server content when backgrounding without destroying a local
    // draft or an ambiguous mutation receipt that must be retried by ID.
    func suspendPrivateContent() {
        posts = nil; comments = nil; selected = nil; verifiedForEntry=false
        morePosts = false; moreComments = false; notice = nil
    }
    private func fail(_ err: Error) {
        if GuildContentService.restricted(err) {
            posts = nil; comments = nil; selected = nil; retry = nil; authorizationDenied = true; verifiedForEntry=false
        }
        error = (err as? APIError)?.errorDescription ?? "Unable to load activity. Try again."
        if GuildContentService.restricted(err),let scopedOwner,let scopedGuild {onAccessDenied?(scopedOwner,scopedGuild)}
    }
    private func page(_ command: GuildContentCommand, owner: String) async throws -> [GuildFeedItem] {
        let res = try await GuildContentService.execute(command, owner: owner, as: GuildContentResponse.self)
        guard let items = res.items, items.count <= 20 else { throw APIError.invalidResponse }
        return items
    }
    private func list(_ guild: String, owner: String, token: UUID) async throws {
        let items = try await page(GuildContentCommand(op: "list", guildId: guild), owner: owner)
        guard generation == token, !Task.isCancelled else { return }
        authorizationDenied = false; verifiedForEntry=true; posts = items; morePosts = items.count == 20
        if let selected, items.contains(where: { $0.id == selected }) {
            let replies = try await page(GuildContentCommand(op: "comments", guildId: guild, postId: selected), owner: owner)
            guard generation == token, !Task.isCancelled else { return }
            comments = replies; moreComments = replies.count == 20
        } else {
            selected = nil; comments = nil; moreComments = false
        }
    }
    func refresh(_ guild: String, owner: String) async {
        guard matches(owner: owner, guild: guild), !busy, retry == nil else { return }
        let token = generation
        busy = true; error = nil; verifiedForEntry=false
        defer { if token == generation { busy = false } }
        do { try await list(guild, owner: owner, token: token) }
        catch { if token == generation, !Task.isCancelled { fail(error) } }
    }
    func choose(_ post: String, guild: String, owner: String) async {
        guard matches(owner: owner, guild: guild), !busy, retry == nil else { return }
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
        guard matches(owner: owner, guild: guild), !busy, retry == nil, let last = (replies ? comments : posts)?.last else { return }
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
        guard matches(owner: owner, guild: command.guildId), !busy, retry == nil || retry?.requestId == command.requestId else { return false }
        let token = generation
        busy = true; writing=true; error = nil; notice = nil
        defer { if token == generation { busy = false; writing=false } }
        do {
            let result = try await GuildContentService.execute(command, owner: owner, as: GuildContentResponse.self)
            guard token == generation, !Task.isCancelled else { return false }
            guard result.ok == true, result.id?.lowercased() == command.itemId?.lowercased() else { throw APIError.invalidResponse }
        } catch {
            guard token == generation, !Task.isCancelled else { return false }
            retry = GuildContentService.retryable(error) ? command : nil; fail(error)
            return false
        }
        retry = nil; notice = command.op == "create" ? "Posted." : "Updated."
        do { try await list(command.guildId, owner: owner, token: token) }
        catch { if token == generation, !Task.isCancelled { fail(error) } }
        return token == generation && !Task.isCancelled
    }
}

@MainActor
struct GuildFeedPresentation: DynamicProperty {
    let guild: GuildSummary
    let owner: String
    var journal: GuildActivityDraftJournal? = nil
    let hub: GuildHubContext
    @EnvironmentObject private var sessionStore: SessionStore
    @Environment(\.scenePhase) private var scenePhase
    @StateObject private var store: GuildFeedStore
    @State private var draft = ""
    @State private var composing = false
    @State private var presentationID = UUID()
    @State private var reply = ""
    @State private var editing: GuildFeedItem?
    @State private var editingReply: GuildFeedItem?
    @State private var confirm: GuildContentCommand?
    @FocusState private var composerCaptionFocused: Bool
    @State private var photoSelection: PhotosPickerItem?
    @State private var photoData: Data?
    @State private var photoID: String?
    @State private var photoUploaded=false
    @State private var photoAttempted=false
    @State private var photoBusy=false
    @State private var photoError: String?
    init(guild: GuildSummary, owner: String, journal: GuildActivityDraftJournal? = nil,
         store: GuildFeedStore? = nil, hub: GuildHubContext) {
        self.guild = guild; self.owner = owner; self.journal = journal; self.hub=hub
        _store = StateObject(wrappedValue: store ?? GuildFeedStore())
    }

    private var currentScope: Bool {
        sessionStore.userID == owner && store.matches(owner: owner, guild: guild.id)
    }
    private var canAct: Bool {
        !hub.store.activityAccessNeedsRevalidation && currentScope && store.verifiedForEntry && !store.busy && store.retry == nil && scenePhase == .active
            && store.posts != nil && !store.authorizationDenied
    }
    private var initialLoading: Bool {
        sessionStore.userID == owner && (!currentScope || (!store.authorizationDenied
            && store.posts == nil && store.error == nil && store.retry == nil))
    }

    var switchLocked: Bool { composing || confirm != nil || store.retry != nil || store.writing || photoBusy }
    private var active: Bool { hub.selection.wrappedValue == .feed }
    @ViewBuilder func rows(_ height: CGFloat) -> some View {
            if sessionStore.userID != owner || scenePhase == .background {
                GuildHubPlaceholder(height:height,identifier:"guild.feed.unavailable.viewport") {
                    ContentUnavailableView("Guild Unavailable", systemImage: "shield")
                }
            } else if initialLoading {
                GuildHubPlaceholder(height:height,identifier:"guild.feed.loading.viewport") {
                    ProgressView("Loading Guild Activity…")
                        .accessibilityIdentifier("guild.feed.loading")
                }
            } else if store.posts == nil {
                GuildHubPlaceholder(height:height,identifier:"guild.feed.error.viewport") {
                    ContentUnavailableView {
                        Label(store.authorizationDenied ? "Guild Unavailable" : "Guild Feed Unavailable",systemImage:"exclamationmark.triangle")
                    } description: {
                        Text("Try again to load guild activity.")
                    } actions: {
                        if !composing {statusContent}
                    }
                }
            } else if store.posts?.isEmpty == true {
                GuildHubPlaceholder(height:height,identifier:"guild.feed.empty.viewport") {
                    ContentUnavailableView {
                        Label("No Guild Activity Yet",systemImage:"text.bubble")
                    } description: {
                        Text("Share the first post with your guild.")
                    } actions: {
                        if !composing && (store.error != nil || store.retry != nil) {statusContent}
                    }
                }
            } else {
                if !composing && (store.error != nil || store.retry != nil) { statusContent }
                ForEach(store.posts ?? []) { item in postSection(item) }
                if store.morePosts {
                    Button("Older Posts") { Task { await store.next(guild.id, owner: owner, replies: false) } }.disabled(!canAct)
                }
            }
    }
    var contextualToolbarAction:GuildHubToolbarAction? {
        guard active else{return nil}
        return GuildHubToolbarAction(title:"New Post",identifier:"guild.feed.new-post",
            enabled:canAct && store.posts != nil && scenePhase == .active) {beginComposer(nil)}
    }
    func decorate<Content: View>(_ content: Content) -> some View {
        content
        .overlay(alignment: .bottom) {
            if active, !composing, currentScope, scenePhase != .background, let notice = store.notice {
                TransientSuccessHUD(message: notice, accessibilityID: "guild.feed.notice")
                    .task(id: notice) {
                        try? await Task.sleep(for: .seconds(2))
                        if !Task.isCancelled && store.notice == notice { store.notice = nil }
                    }
            }
        }
        .accessibilityHidden(active && composing)
        .sheet(isPresented: $composing, onDismiss: {
            if journal?.suspended != true,journal?.presentationID == presentationID { journal?.clear() }
            draft = ""; editing = nil; clearLocalPhoto()
        }) { composer }
        .onChange(of:draft) { _, value in
            if journal?.matches(owner,guild.id,.feed) == true, journal?.suspended != true {
                journal?.feed?.body=value
            }
        }
        .onReceive(NotificationCenter.default.publisher(for:UIApplication.willResignActiveNotification)) { _ in
            if journal?.matches(owner,guild.id,.feed) == true { journal?.suspended=true }
        }
        .task(id: "\(sessionStore.userID ?? ""):\(scenePhase == .active):\(active)") {
            guard active else{return}
            guard sessionStore.userID == owner else {
                journal?.clear(); store.invalidate(); draft = ""; reply = ""; editing = nil; editingReply = nil; confirm = nil; composing = false; clearLocalPhoto()
                return
            }
            if scenePhase == .active,!hub.store.activityAccessNeedsRevalidation {
                store.prepare(owner: owner, guild: guild.id)
                if journal?.matches(owner,guild.id,.feed) == true,journal?.suspended == true { store.reset() }
                await store.refresh(guild.id, owner: owner)
                restoreDraftIfAuthorized()
            }
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .background {
                if journal?.matches(owner,guild.id,.feed) == true { journal?.suspended=true }
                if journal?.matches(owner,guild.id,.feed) == true { store.reset() }
                else { store.suspendPrivateContent() }
                editing=nil; editingReply=nil; reply=""; confirm=nil
            }
        }
        .onChange(of: store.authorizationDenied) { _, denied in
            if denied { if journal?.matches(owner,guild.id,.feed) == true { journal?.clear() }; composing = false; draft = ""; editing = nil; reply = ""; editingReply = nil; clearLocalPhoto() }
        }
        .onChange(of: store.busy) { _, busy in
            if active,!hub.store.activityAccessNeedsRevalidation,!busy, scenePhase == .active, currentScope, store.posts == nil,
               store.error == nil, store.retry == nil, !store.authorizationDenied {
                Task { await store.refresh(guild.id, owner: owner) }
            }
        }
        .onChange(of:store.posts != nil) { _, loaded in if active,loaded { restoreDraftIfAuthorized() } }
        .confirmationDialog("Delete this item?", isPresented: Binding(get: { confirm != nil }, set: { if !$0 { confirm = nil } })) {
            Button("Delete", role: .destructive) { if let confirm { submit(confirm) } }
            Button("Cancel", role: .cancel) { confirm = nil }
        }
    }
    func refresh() async {
        guard active,currentScope,scenePhase == .active else{return}
        if hub.store.activityAccessNeedsRevalidation {await retryRead();return}
        await hub.store.refresh()
        guard active,currentScope,hub.store.detail?.guild?.id == guild.id else{return}
        await store.refresh(guild.id,owner:owner);restoreDraftIfAuthorized()
    }
    private func retryRead() async {
        guard active,sessionStore.userID == owner,scenePhase == .active else{return}
        if hub.store.activityAccessNeedsRevalidation {
            guard await hub.store.revalidateActivityMembership(guild.id,owner:owner),
                  active,sessionStore.userID == owner,scenePhase == .active,!Task.isCancelled else{return}
            store.prepare(owner:owner,guild:guild.id)
        }
        await store.refresh(guild.id,owner:owner);restoreDraftIfAuthorized()
    }
    @ViewBuilder private var statusContent: some View {
        if let error = store.error {
            Text(error)
                .foregroundStyle(.secondary)
                .accessibilityIdentifier("guild.feed.error")
        }
        if let retry = store.retry {
            Button("Retry Same Update") { submit(retry) }
                .disabled(store.busy).accessibilityIdentifier("guild.feed.retry")
        } else if store.error != nil {
            Button("Retry") { Task { await retryRead() } }
                .disabled(store.busy || (hub.store.activityAccessNeedsRevalidation && hub.store.busy)).accessibilityIdentifier("guild.feed.retry")
        }
    }
    private var composer: some View {
        NavigationStack {
            Form {
                if sessionStore.userID == owner && scenePhase != .background {
                    Section {
                        TextField("Write a post", text: $draft, axis: .vertical)
                            .lineLimit(4...12)
                            .focused($composerCaptionFocused)
                            .disabled(!canAct)
                            .accessibilityIdentifier("guild.feed.draft")
                    } footer: {
                        Text("\(draft.count) / 4000")
                            .foregroundStyle(draft.count > 4000 ? Color.red : Color.secondary)
                    }
                    if editing == nil {
                        Section {
                            if let photoData, let image=UIImage(data:photoData) {
                                Image(uiImage:image).resizable().scaledToFit().frame(maxHeight:220)
                                    .accessibilityLabel("Attached photo")
                                    .accessibilityIdentifier("guild.feed.photo.preview")
                                Button("Remove Photo",role:.destructive) {removeDraftPhoto()}
                                    .disabled(photoBusy || store.busy || store.retry != nil)
                            }
                            PhotosPicker(selection:$photoSelection,matching:.images) {
                                Label(photoData==nil ? "Add Photo":"Replace Photo",systemImage:"photo")
                            }.accessibilityIdentifier("guild.feed.photo.add").disabled(!canAct || photoBusy)
                            if photoBusy {ProgressView("Preparing Photo…")}
                            if let photoError {Text(photoError).foregroundStyle(.secondary).accessibilityIdentifier("guild.feed.photo.error")}
                        } footer: {Text("One photo per post, shared only with this guild. Add a short caption.")}
                    }
                    if store.busy || store.error != nil || store.retry != nil {
                        Section {
                            if store.busy { ProgressView(store.posts == nil ? "Refreshing…" : "Posting…") }
                            if let error = store.error {
                                Text(error).foregroundStyle(.red).accessibilityIdentifier("guild.feed.composer.error")
                            }
                            if let retry = store.retry {
                                Button("Retry Same Update") { submit(retry) }
                                    .disabled(store.busy)
                                    .accessibilityIdentifier("guild.feed.composer.retry")
                            } else if store.posts == nil, store.error != nil {
                                Button("Retry") { Task { await retryRead() } }
                                    .disabled(store.busy)
                            }
                        }
                    }
                }
            }
            .navigationTitle(editing == nil ? "New Post" : "Edit Post")
            .navigationBarTitleDisplayMode(.inline)
            .scrollDismissesKeyboard(.interactively)
            .toolbar {
                ToolbarItemGroup(placement: .keyboard) {
                    Spacer()
                    Button("Done") { finishComposerTextEntry() }
                        .accessibilityIdentifier("guild.feed.composer.keyboard-done")
                }
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel", systemImage: "xmark") { removeDraftPhoto(); journal?.clear(); composing = false }
                        .labelStyle(.iconOnly).tint(.primary)
                        .disabled(store.busy || store.retry != nil || photoBusy)
                        .accessibilityIdentifier("guild.feed.composer.cancel")
                }
                ToolbarItem(placement: .confirmationAction) {
                    Button(editing == nil ? "Post" : "Save") {
                        finishComposerTextEntry()
                        postDraft()
                    }
                    .buttonStyle(.borderedProminent)
                    .disabled(!canAct || !valid(draft, 4000) || scenePhase != .active || photoBusy)
                    .accessibilityIdentifier("guild.feed.composer.submit")
                }
            }
        }
        .interactiveDismissDisabled(store.busy || store.retry != nil || photoBusy)
        .onChange(of:photoSelection){_,item in
            guard let item else{return}
            composerCaptionFocused = false
            preparePhoto(item)
        }
    }
    private func finishComposerTextEntry() {
        composerCaptionFocused = false
        // Like the native Guild identity editor, this composer is hosted in
        // a separate sheet scene. Clear the multiline UIKit responder too.
        UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil)
    }
    private func clearLocalPhoto() {
        photoSelection=nil;photoData=nil;photoID=nil;photoUploaded=false;photoAttempted=false;photoBusy=false;photoError=nil
    }
    private func savePhotoDraft() {
        if journal?.matches(owner,guild.id,.feed)==true {
            journal?.feed?.photoData=photoData;journal?.feed?.photoID=photoID;journal?.feed?.photoUploaded=photoUploaded;journal?.feed?.photoAttempted=photoAttempted
        }
    }
    private func removeDraftPhoto() {
        let old=photoAttempted ? photoID:nil
        clearLocalPhoto();savePhotoDraft()
        // No attached post is deleted. An offline removal is still safe:
        // abandoned private uploads expire and the server queues deletion.
        if let old,currentScope {Task{try? await GuildPhotoService.cancel(owner:owner,guild:guild.id,photoID:old)}}
    }
    private func preparePhoto(_ item:PhotosPickerItem) {
        guard currentScope,composing,editing==nil,!photoBusy else{return}
        let token=presentationID;photoBusy=true;photoError=nil
        Task {
            defer{if presentationID==token{photoBusy=false;photoSelection=nil}}
            do {
                guard let raw=try await item.loadTransferable(type:Data.self),raw.count<=30*1024*1024 else {
                    throw APIError.http(statusCode:400,message:"Choose a smaller photo.")
                }
                let image=try AvatarImageService.image(from:raw)
                guard let data=image.jpegData(compressionQuality:0.82),data.count<=5*1024*1024 else {
                    throw APIError.http(statusCode:400,message:"Choose a smaller photo.")
                }
                // The system photo picker may still be dismissing in an inactive scene.
                // Keep only the explicitly selected in-memory draft; Post still requires active authorization.
                guard presentationID==token,currentScope,composing,scenePhase != .background else{return}
                let old=photoAttempted ? photoID:nil;photoData=data;photoID=UUID().uuidString.lowercased();photoUploaded=false;photoAttempted=false;savePhotoDraft()
                if let old {try? await GuildPhotoService.cancel(owner:owner,guild:guild.id,photoID:old)}
            }catch{if presentationID==token,currentScope{photoError=(error as? APIError)?.errorDescription ?? "Unable to prepare photo. Try again."}}
        }
    }
    private func postDraft() {
        guard canAct,!photoBusy,valid(draft,4000) else{return}
        if let data=photoData,let id=photoID,editing==nil,!photoUploaded {
            let token=presentationID;photoBusy=true;photoError=nil;photoAttempted=true;savePhotoDraft()
            Task {
                defer{if presentationID==token{photoBusy=false}}
                do {
                    try await GuildPhotoService.upload(owner:owner,guild:guild.id,photoID:id,data:data)
                    guard presentationID==token,currentScope,composing else{return}
                    photoUploaded=true;savePhotoDraft()
                    // Backgrounding retains the verified upload with the draft;
                    // only an active owner-scoped composer may publish.
                    if scenePhase == .active,canAct {
                        submit(command("create",id:UUID().uuidString,body:draft,photoId:id))
                    }
                } catch {
                    if presentationID==token,currentScope {
                        if GuildContentService.restricted(error){journal?.clear();composing=false;clearLocalPhoto();store.invalidate()}
                        else {photoError=(error as? APIError)?.errorDescription ?? "Photo upload could not be confirmed. Retry Post."}
                    }
                }
            }
        } else {
            submit(command(editing == nil ? "create" : "edit",id:editing?.id ?? UUID().uuidString,body:draft,rev:editing?.revision,photoId:editing==nil ? photoID:nil))
        }
    }
    private func beginComposer(_ item:GuildFeedItem?) {
        journal?.begin(owner,guild.id,.feed)
        presentationID=UUID();journal?.presentationID=presentationID
        journal?.feed=GuildActivityDraftJournal.Feed(body:item?.body ?? "",itemID:item?.id,revision:item?.revision)
        clearLocalPhoto();draft=item?.body ?? ""; editing=item; composing=true
    }
    private func restoreDraftIfAuthorized() {
        guard active,!Task.isCancelled,!hub.store.activityAccessNeedsRevalidation,let journal,currentScope,journal.matches(sessionStore.userID,guild.id,.feed),journal.suspended,
              scenePhase == .active, store.verifiedForEntry, let posts=store.posts, !store.authorizationDenied, let saved=journal.feed else { return }
        if let id=saved.itemID {
            guard let post=posts.first(where:{$0.id == id}),post.canEdit,
                  post.revision == saved.revision || saved.receipt != nil else {
                journal.clear(); composing=false; editing=nil; draft=""
                store.error="The post changed or is unavailable. Reopen it before editing."
                return
            }
            editing=post
        } else { editing=nil }
        draft=saved.body; store.retry=saved.receipt;photoData=saved.photoData;photoID=saved.photoID;photoUploaded=saved.photoUploaded;photoAttempted=saved.photoAttempted;photoError=nil;photoBusy=false
        if saved.receipt != nil { store.error="The update couldn’t be confirmed. Retry the same request." }
        presentationID=UUID();journal.presentationID=presentationID
        journal.suspended=false; composing=true
    }
    private func valid(_ text: String, _ max: Int) -> Bool { !text.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty && text.count <= max }
    private func command(_ op: String, id: String, postId: String? = nil, body: String? = nil, rev: Int? = nil, pinned: Bool? = nil, reaction: String? = nil, photoId: String? = nil) -> GuildContentCommand {
        GuildContentCommand(op: op, guildId: guild.id, itemId: id, postId: postId, requestId: UUID(), body: body, revision: rev, pinned: pinned, reaction: reaction, photoId:photoId)
    }
    private func submit(_ command: GuildContentCommand) {
        let editorCommand=command.op == "create" || command.op == "edit"
        guard !hub.store.activityAccessNeedsRevalidation,currentScope, scenePhase == .active, !store.busy, store.retry == nil || store.retry?.requestId == command.requestId else { return }
        if editorCommand, journal?.matches(owner,guild.id,.feed) == true {
            guard journal?.feed?.receipt == nil || journal?.feed?.receipt?.requestId == command.requestId else { return }
            // Persist the exact receipt before dispatch, not only after failure.
            journal?.feed?.receipt=command
        }
        let presentation=presentationID
        Task {
            if await store.mutate(command, owner: owner) {
                if command.op == "create" || command.op == "edit" {
                    if journal?.matches(owner,guild.id,.feed) == true,
                       journal?.presentationID == presentation { journal?.clear() }
                    composing = false; draft = ""; editing = nil; clearLocalPhoto()
                } else if command.op != "react" {
                    reply = ""; editingReply = nil; confirm = nil
                }
            } else if editorCommand, journal?.matches(owner,guild.id,.feed) == true,
                      journal?.suspended == false, journal?.presentationID == presentation,
                      !store.authorizationDenied {
                journal?.feed?.receipt=store.retry
            }
        }
    }
    @ViewBuilder private func reactionButtons(_ item: GuildFeedItem, _ summary: GuildPostReactions) -> some View {
        ForEach(GuildPostReaction.allCases, id: \.rawValue) { reaction in
            Button {
                submit(command("react", id: item.id, reaction: summary.mine == reaction ? "none" : reaction.rawValue))
            } label: {
                Label("\(summary.count(reaction))", systemImage: reaction.symbol + (summary.mine == reaction ? ".fill" : ""))
                    .foregroundStyle(summary.mine == reaction ? Color.accentColor : Color.secondary)
                    .fixedSize()
                    .frame(minHeight: 44)
            }
            .buttonStyle(.borderless)
            .disabled(!canAct)
            .accessibilityLabel(reaction.title)
            .accessibilityValue("\(summary.count(reaction))")
            .accessibilityAddTraits(summary.mine == reaction ? .isSelected : [])
            .accessibilityIdentifier("guild.feed.reaction.\(reaction.rawValue)")
        }
    }
    @ViewBuilder private func postSection(_ item: GuildFeedItem) -> some View {
        Group {
            VStack(alignment: .leading, spacing: 8) {
                HStack(alignment: .firstTextBaseline) {
                    Text(item.username).font(.headline)
                    if item.pinned == true {
                        Label("Pinned", systemImage: "pin.fill").font(.caption).foregroundStyle(.secondary)
                    }
                }
                Text(item.displayedTime).font(.caption).foregroundStyle(.secondary)
                Text(item.body).font(.body).fixedSize(horizontal: false, vertical: true)
                if item.kind=="post",let photoId=item.photoId {
                    GuildPrivatePhotoView(owner:owner,photoID:photoId,authorized:currentScope && !hub.store.activityAccessNeedsRevalidation && store.verifiedForEntry && !store.authorizationDenied)
                }
                if item.kind == "post", let reactions = item.reactions {
                    ViewThatFits(in: .horizontal) {
                        HStack(spacing: 16) { reactionButtons(item, reactions) }
                        VStack(alignment: .leading) { reactionButtons(item, reactions) }
                    }
                }
            }
            Button(store.selected == item.id ? "Hide Comments" : "Comments") {
                reply = ""; editingReply = nil
                Task { await store.choose(item.id, guild: guild.id, owner: owner) }
            }.disabled(!canAct)
            if item.kind == "event" { NavigationLink("View Event") { GuildEventsView(guild:guild,owner:owner,initialID:item.id,journal:journal) } }
            if !item.canEdit { GuildReportButton(guildId: guild.id, kind: item.kind == "event" ? "event" : "post", targetId: item.id, owner: owner, targetLabel: "\(item.kind == "event" ? "Event" : "Post") by \(item.username)") }
            if item.kind == "post" {
                if item.canEdit { Button("Edit Post") { beginComposer(item) }.disabled(!canAct) }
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

struct GuildAnnouncementScope: Identifiable {
    let guildID:String
    let guildName:String
    let owner:String
    var id:String {owner+":"+guildID}
}
private struct GuildAnnouncementPreference: Decodable,Sendable {
    let enabled:Bool
    let revision:Int
    let membershipEpoch:String
}
private struct GuildAnnouncementCommand:Encodable,Sendable {
    let op:String
    let guildId:String
    var requestId:UUID?=nil
    var revision:Int?=nil
    var membershipEpoch:String?=nil
}
struct GuildAnnouncementSettingsView: View {
    let scope:GuildAnnouncementScope
    @EnvironmentObject private var sessionStore:SessionStore
    @Environment(\.scenePhase) private var phase
    @Environment(\.dismiss) private var dismiss
    @State private var preference:GuildAnnouncementPreference?
    @State private var pending:GuildAnnouncementCommand?
    @State private var busy=false
    @State private var error:String?
    @State private var notice:String?
    @State private var generation=UUID()
    private var authorized:Bool {sessionStore.userID==scope.owner && phase == .active}
    var body:some View {
        NavigationStack {
            Form {
                if !authorized {
                    ContentUnavailableView("Guild Unavailable",systemImage:"shield")
                } else if let preference {
                    Section {
                        Toggle("Guild Announcement Alerts",isOn:Binding(get:{preference.enabled},set:{value in
                            guard !busy,pending==nil else{return}
                            let command=GuildAnnouncementCommand(op:value ? "enable":"disable",guildId:scope.guildID,requestId:UUID(),
                                revision:value ? preference.revision:nil,membershipEpoch:value ? preference.membershipEpoch:nil)
                            Task {await run(command)}
                        })).disabled(busy||pending != nil).accessibilityIdentifier("guild.announcements.toggle")
                    } footer: {
                        Text("Receive alerts for new pinned posts in \(scope.guildName). Alerts require notifications enabled on your device. This does not share your location.")
                    }
                } else if error==nil {ProgressView("Loading Notification Preference…")}
                if authorized && busy {ProgressView("Updating…")}
                if authorized,let error {
                    Section {
                        Text(error).foregroundStyle(.secondary).accessibilityIdentifier("guild.announcements.error")
                        if let pending {
                            Button("Retry Same Update"){Task{await run(pending)}}.disabled(busy).accessibilityIdentifier("guild.announcements.retry")
                            if pending.op=="enable" {
                                Button("Turn Alerts Off",role:.destructive){Task{await run(GuildAnnouncementCommand(op:"disable",guildId:scope.guildID,requestId:UUID()))}}
                                    .disabled(busy).accessibilityIdentifier("guild.announcements.disable")
                            }
                        } else {
                            Button("Reload Preference"){Task{await run(GuildAnnouncementCommand(op:"read",guildId:scope.guildID))}}.disabled(busy)
                        }
                    }
                }
                if authorized,let notice {Section{Label(notice,systemImage:"checkmark.circle").accessibilityIdentifier("guild.announcements.notice")}}
            }.navigationTitle("Announcement Notifications").navigationBarTitleDisplayMode(.inline)
                .toolbar{ToolbarItem(placement:.cancellationAction){Button("Close",systemImage:"xmark"){dismiss()}.labelStyle(.iconOnly).disabled(busy)}}
                .task(id:"\(sessionStore.userID ?? ""):\(phase == .active)") {
                    guard authorized else {
                        if sessionStore.userID != scope.owner {generation=UUID();preference=nil;pending=nil;busy=false}
                        return
                    }
                    if pending==nil && !busy {await run(GuildAnnouncementCommand(op:"read",guildId:scope.guildID))}
                }
        }.interactiveDismissDisabled(busy)
    }
    @MainActor private func run(_ command:GuildAnnouncementCommand) async {
        guard authorized,!busy else{return}
        let token=generation;busy=true;error=nil;notice=nil
        defer{if token==generation{busy=false}}
        do {
            let result=try await GuildContentService.execute(command,endpoint:"announcements",owner:scope.owner,as:GuildAnnouncementPreference.self)
            guard token==generation,sessionStore.userID==scope.owner,!Task.isCancelled else{return}
            guard result.revision>=0,!result.membershipEpoch.isEmpty,(command.op=="read" || result.enabled==(command.op=="enable")) else{throw APIError.invalidResponse}
            preference=result;pending=nil
            if command.op != "read" {notice=result.enabled ? "Announcement alerts enabled.":"Announcement alerts disabled."}
        } catch {
            guard token==generation,sessionStore.userID==scope.owner,!Task.isCancelled else{return}
            if GuildContentService.restricted(error) {preference=nil;pending=nil}
            else if let api=error as? APIError,case .http(let status,_)=api,status<500 {pending=nil;preference=nil}
            else {pending=command.op=="read" ? nil:command}
            self.error=(error as? APIError)?.errorDescription ?? "Announcement preference unavailable. Try again."
        }
    }
}

enum GuildPhotoService {
    private struct Ack:Decodable {let ok:Bool;let id:String}
    private static func token(_ owner:String) async throws -> String {
        guard let session=await AuthService.shared.currentSession(),!session.isExpired,
              session.user.id.uuidString.caseInsensitiveCompare(owner) == .orderedSame else{throw APIError.missingAuthToken}
        return session.accessToken
    }
    private static func url(guild:String,photoID:String) throws -> URL {
        var parts=URLComponents(url:RenfoAPIConfig.apiBaseURL.appending(path:"api/guild-photo"),resolvingAgainstBaseURL:false)
        parts?.queryItems=[URLQueryItem(name:"guildId",value:guild),URLQueryItem(name:"photoId",value:photoID)]
        guard let url=parts?.url else{throw APIError.invalidURL};return url
    }
    static func upload(owner:String,guild:String,photoID:String,data:Data) async throws {
        let credential=try await token(owner),url=try url(guild:guild,photoID:photoID)
        let result=try await APIClient.shared.request(url:url,method:"POST",headers:["Authorization":"Bearer \(credential)","Content-Type":"image/jpeg","Cache-Control":"no-store"],body:data,timeoutInterval:30,cachePolicy:.reloadIgnoringLocalCacheData)
        let ack=try APIClient.shared.decode(Ack.self,from:result)
        guard ack.ok,ack.id.caseInsensitiveCompare(photoID) == .orderedSame else{throw APIError.invalidResponse}
    }
    static func cancel(owner:String,guild:String,photoID:String) async throws {
        let credential=try await token(owner),url=try url(guild:guild,photoID:photoID)
        _=try await APIClient.shared.request(url:url,method:"DELETE",headers:["Authorization":"Bearer \(credential)","Cache-Control":"no-store"],timeoutInterval:10,cachePolicy:.reloadIgnoringLocalCacheData)
    }
    static func read(owner:String,photoID:String) async throws -> Data {
        guard UUID(uuidString:photoID) != nil else{throw APIError.invalidResponse}
        let credential=try await token(owner)
        let result=try await APIClient.shared.request(url:RenfoAPIConfig.apiBaseURL.appending(path:"api/guild-photo/\(photoID)"),headers:["Authorization":"Bearer \(credential)","Cache-Control":"no-store"],timeoutInterval:15,cachePolicy:.reloadIgnoringLocalCacheData)
        guard result.response.value(forHTTPHeaderField:"Content-Type")?.contains("image/webp")==true,result.data.count<=2*1024*1024 else{throw APIError.invalidResponse}
        return result.data
    }
}
private struct GuildPrivatePhotoView: View {
    let owner:String
    let photoID:String
    let authorized:Bool
    @EnvironmentObject private var sessionStore:SessionStore
    @Environment(\.scenePhase) private var phase
    @State private var image:UIImage?
    @State private var failed=false
    @State private var attempt=0
    private var visible:Bool{authorized && phase == .active && sessionStore.userID==owner}
    var body:some View {
        Group {
            if visible,let image {
                Image(uiImage:image).resizable().scaledToFit().frame(height:220)
                    .accessibilityLabel("Guild post photo").accessibilityIdentifier("guild.feed.photo")
            } else if visible && failed {
                Button("Photo unavailable. Retry"){attempt+=1}.font(.footnote).frame(maxWidth:.infinity,minHeight:220)
            } else if visible {ProgressView("Loading Photo…").frame(maxWidth:.infinity,minHeight:220)}
            else if phase == .active && sessionStore.userID==owner { Color.clear.frame(height:220).accessibilityHidden(true) }
        }
        .task(id:"\(photoID):\(visible):\(attempt)") {
            image=nil;failed=false
            guard visible else{return}
            do{
                let data=try await GuildPhotoService.read(owner:owner,photoID:photoID)
                guard visible,!Task.isCancelled else{return}
                guard let decoded=UIImage(data:data) else{throw APIError.invalidResponse}
                image=decoded
            }catch{if visible,!Task.isCancelled{failed=true}}
        }
        .onDisappear{image=nil;failed=false}
    }
}
