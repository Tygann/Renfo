import SwiftUI
import Supabase

struct MessageTarget: Hashable, Identifiable, Sendable {
    enum Kind: String, Codable, Sendable { case friend, guild }
    let kind: Kind
    let targetId: String
    let title: String
    var id: String { "\(kind.rawValue):\(targetId)" }
}

struct SocialMessage: Decodable, Identifiable, Sendable {
    let id: String
    let authorId: String
    let username: String
    let body: String
    let sentAt: String
    let mine: Bool
}

struct SocialConversation: Decodable, Identifiable, Sendable {
    let id: String
    let kind: MessageTarget.Kind
    let targetId: String
    let title: String
    let latestAt: String
    let muted: Bool
    let unread: Bool
    var target: MessageTarget { .init(kind: kind, targetId: targetId, title: title) }
}

struct MessageCommand: Encodable, Sendable {
    let op: String
    var kind: MessageTarget.Kind? = nil
    var targetId: String? = nil
    var messageId: String? = nil
    var body: String? = nil
    var beforeId: String? = nil
    var beforeAt: String? = nil
    var muted: Bool? = nil
    var reason: String? = nil

    static func conversation(_ op: String, target: MessageTarget) -> Self {
        .init(op: op, kind: target.kind, targetId: target.targetId)
    }
}

struct MessagePage<T: Decodable & Sendable>: Decodable, Sendable {
    let items: [T]
    let hasMore: Bool
    var muted: Bool? = nil
    var unread: Bool? = nil
}
struct MessageAcknowledgement: Decodable {
    let ok: Bool
    var id: String? = nil
    var muted: Bool? = nil
}

enum MessageService {
    static func execute<T: Decodable>(_ type: T.Type, _ command: MessageCommand, owner: String) async throws -> T {
        guard let session = await AuthService.shared.currentSession(), !session.isExpired,
              session.user.id.uuidString.caseInsensitiveCompare(owner) == .orderedSame else { throw APIError.missingAuthToken }
        let response = try await APIClient.shared.request(
            url: RenfoAPIConfig.apiBaseURL.appending(path: "api/messages"), method: "POST",
            headers: ["Authorization":"Bearer \(session.accessToken)", "Cache-Control":"no-store"],
            body: JSONEncoder().encode(command), timeoutInterval: 15, cachePolicy: .reloadIgnoringLocalCacheData)
        return try APIClient.shared.decode(type, from: response)
    }

    static func denied(_ error: Error) -> Bool {
        guard let api = error as? APIError else { return false }
        switch api {
        case .missingAuthToken: return true
        case .http(let status, _): return [401,403,404].contains(status)
        default: return false
        }
    }

    static func definitiveMutationFailure(_ error: Error) -> Bool {
        guard let api = error as? APIError else { return false }
        switch api {
        case .http(let status, _): return [400,401,403,404,409,429].contains(status)
        case .missingAuthToken: return true
        default: return false
        }
    }

    static func displayDate(_ value: String) -> String {
        let fractional = ISO8601DateFormatter()
        fractional.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        let whole = ISO8601DateFormatter()
        return (fractional.date(from: value) ?? whole.date(from: value))?.formatted(date: .abbreviated, time: .shortened) ?? ""
    }
}

/// Keeps only an interrupted send's immutable request ID and text in process
/// memory. Never saves a transcript or draft to disk. Root auth changes clear
/// the entire journal even if the conversation no longer exists on screen.
@MainActor
final class MessageSendJournal {
    static let shared = MessageSendJournal()
    private var owner: String?
    private var pending: [String: MessageCommand] = [:]
    func setOwner(_ next: String?) {
        if owner != next { pending.removeAll(); owner = next }
    }
    func command(owner: String, target: MessageTarget) -> MessageCommand? {
        self.owner == owner ? pending[target.id] : nil
    }
    func retain(_ command: MessageCommand, owner: String, target: MessageTarget) {
        guard self.owner == owner else { return }
        pending[target.id] = command
    }
    func clear(owner: String, target: MessageTarget, expected: String? = nil) {
        guard self.owner == owner, expected == nil || pending[target.id]?.messageId == expected else { return }
        pending[target.id] = nil
    }
}

struct MessageInboxView: View {
    let owner: String
    @EnvironmentObject private var sessionStore: SessionStore
    @Environment(\.scenePhase) private var phase
    @State private var items: [SocialConversation]?
    @State private var hasMore = false
    @State private var loading = false
    @State private var error: String?
    @State private var generation = UUID()

    var body: some View {
        Group {
            if sessionStore.userID != owner || phase != .active {
                ContentUnavailableView("Messages Unavailable", systemImage:"message")
            } else if items == nil && error == nil {
                ProgressView("Loading Messages").frame(maxWidth:.infinity,maxHeight:.infinity)
                    .accessibilityIdentifier("messages.inbox.loading")
            } else if items?.isEmpty == true && error == nil {
                ContentUnavailableView("No Conversations Yet", systemImage:"message",
                    description:Text("Open an accepted friend or a guild you belong to to start a conversation."))
            } else {
                List {
                    if let error {
                        Section { Text(error).foregroundStyle(.secondary); Button("Retry") { Task { await load() } }.disabled(loading) }
                    }
                    ForEach(items ?? []) { row in
                        NavigationLink {
                            MessageConversationView(owner:owner,target:row.target)
                        } label: {
                            HStack {
                                Image(systemName:row.kind == .guild ? "shield" : "person.crop.circle")
                                    .foregroundStyle(.secondary).font(.title2)
                                VStack(alignment:.leading,spacing:3) {
                                    Text(verbatim:row.title)
                                    Text(MessageService.displayDate(row.latestAt)).font(.caption).foregroundStyle(.secondary)
                                }
                                Spacer()
                                if row.muted { Image(systemName:"bell.slash").foregroundStyle(.secondary).accessibilityLabel("Muted") }
                                if row.unread { Image(systemName:"circle.fill").font(.caption).foregroundStyle(.tint).accessibilityLabel("Unread messages") }
                            }
                        }.accessibilityIdentifier("messages.inbox.\(row.id)")
                    }
                    if hasMore { Button("Load Older Conversations") { Task { await load(older:true) } }.disabled(loading) }
                }.listStyle(.insetGrouped)
            }
        }
        .navigationTitle("Messages").navigationBarTitleDisplayMode(.inline)
        .task(id:"\(sessionStore.userID ?? ""):\(phase)") {
            guard phase == .active,sessionStore.userID == owner else { clear();return }
            await load()
        }
        .refreshable { await load() }
        .onDisappear { clear() }
        .onChange(of:sessionStore.userID) {_,_ in clear()}
        .onChange(of:phase) {_,new in if new != .active {clear()}}
    }

    private func clear() { generation=UUID();items=nil;hasMore=false;loading=false;error=nil }
    @MainActor private func load(older:Bool=false) async {
        guard sessionStore.userID == owner,phase == .active,!loading else{return}
        loading=true
        let current=generation
        var command=MessageCommand(op:"inbox")
        if older,let oldest=items?.last {command.beforeId=oldest.id;command.beforeAt=oldest.latestAt}
        defer { if current == generation {loading=false} }
        do {
            let page=try await MessageService.execute(MessagePage<SocialConversation>.self,command,owner:owner)
            guard current == generation,sessionStore.userID == owner,phase == .active,!Task.isCancelled else{return}
            let previous=older ? items ?? [] : []
            let known=Set(previous.map(\.id))
            items=previous+page.items.filter{!known.contains($0.id)}
            hasMore=page.hasMore;error=nil
        } catch {
            guard current == generation,sessionStore.userID == owner,phase == .active,!Task.isCancelled else{return}
            if MessageService.denied(error) {items=nil;hasMore=false}
            self.error=MessageService.denied(error) ? "This account can no longer access messages." : "Unable to refresh messages. Try again."
        }
    }
}

struct MessageConversationView: View {
    let owner: String
    let target: MessageTarget
    @EnvironmentObject private var sessionStore: SessionStore
    @Environment(\.scenePhase) private var phase
    @Environment(\.dismiss) private var dismiss
    @State private var items: [SocialMessage]?
    @State private var hasMore = false
    @State private var muted = false
    @State private var loading = false
    @State private var writing = false
    @State private var denied = false
    @State private var error: String?
    @State private var notice: String?
    @State private var draft = ""
    @State private var pending: MessageCommand?
    @State private var generation = UUID()
    @State private var reportItem: SocialMessage?
    @State private var blockItem: SocialMessage?
    @State private var reportReason = "harassment"
    @State private var reportOpen = false
    @State private var blockOpen = false
    @State private var sendInFlight = false

    private var visible: Bool { sessionStore.userID == owner && phase == .active }
    private var canWrite: Bool { visible && !denied && items != nil && !writing && !loading && !sendInFlight }
    private var cleanDraft: String { draft.trimmingCharacters(in:.whitespacesAndNewlines) }

    var body: some View {
        Group {
            if !visible || denied {
                ContentUnavailableView("Conversation Unavailable",systemImage:"message",description:Text("Only accepted friends or current guild members can access this conversation."))
                    .accessibilityIdentifier("messages.denied")
            } else if items == nil && error == nil {
                ProgressView("Loading Conversation").frame(maxWidth:.infinity,maxHeight:.infinity)
                    .accessibilityIdentifier("messages.loading")
            } else if items == nil {
                ContentUnavailableView {
                    Label("Unable to Load Conversation",systemImage:"exclamationmark.circle")
                } description: {
                    Text(error ?? "Try again.")
                } actions: {
                    Button("Retry") { Task { await load() } }.disabled(loading)
                }
            } else {
                VStack(spacing:0) {
                    if let error {
                        HStack {
                            Text(error).font(.footnote).foregroundStyle(.secondary)
                            Spacer()
                            if pending == nil { Button("Retry") { Task { await load() } }.disabled(loading || writing) }
                        }.padding()
                    }
                    if let notice { Label(notice,systemImage:"checkmark.circle").font(.footnote).foregroundStyle(.secondary).padding(6) }
                    ScrollViewReader { proxy in
                        ScrollView {
                            LazyVStack(alignment:.leading,spacing:12) {
                                if hasMore {Button("Load Earlier Messages") { Task { await load(older:true) } }.disabled(loading || writing).frame(maxWidth:.infinity)}
                                if items?.isEmpty == true {
                                    ContentUnavailableView("No Messages Yet",systemImage:"message",description:Text("Send a message to start the conversation."))
                                }
                                ForEach((items ?? []).reversed()) { item in
                                    bubble(item).id(item.id)
                                }
                            }.padding()
                        }
                        .defaultScrollAnchor(.bottom)
                        .scrollDismissesKeyboard(.interactively)
                        .refreshable { await load() }
                        .onChange(of:items?.first?.id) { old,new in
                            if let new,old == nil {proxy.scrollTo(new,anchor:.bottom)}
                            else if let new,items?.first?.mine == true {proxy.scrollTo(new,anchor:.bottom)}
                        }
                    }
                    Divider()
                    HStack(alignment:.bottom,spacing:12) {
                        if pending != nil {
                            Text("Send not confirmed. Retry uses the same message ID.").font(.footnote).foregroundStyle(.secondary)
                            Spacer()
                            Button("Retry Send"){Task {await send()}}.disabled(!canWrite).accessibilityIdentifier("messages.retry-send")
                        } else {
                            TextField("Message",text:$draft,axis:.vertical)
                                .lineLimit(1...5).textFieldStyle(.roundedBorder).disabled(!canWrite)
                                .accessibilityIdentifier("messages.compose")
                            Button("Send",systemImage:"arrow.up.circle.fill"){Task{await send()}}
                                .labelStyle(.iconOnly).font(.title2).disabled(!canWrite || cleanDraft.isEmpty || cleanDraft.count>2000)
                                .accessibilityIdentifier("messages.send")
                        }
                    }.padding()
                }
            }
        }
        .navigationTitle(target.title).navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if visible,!denied,items != nil {
                if #available(iOS 27.1,*) { moreToolbar.axisBehavior(.verticalPreferred) }
                else { moreToolbar }
            }
        }
        .sheet(isPresented:$reportOpen) {
            NavigationStack {
                Form {
                    Picker("Reason",selection:$reportReason) {
                        Text("Harassment or threats").tag("harassment")
                        Text("Objectionable content").tag("objectionable")
                        Text("Spam").tag("spam")
                        Text("Other").tag("other")
                    }.disabled(writing)
                    Text("Only this message is shared with moderators. You can block the sender separately.")
                    Button("Submit Report"){Task {await submitReport()}}.disabled(writing)
                        .accessibilityIdentifier("messages.submit-report")
                }.navigationTitle("Report Message")
                    .toolbar { ToolbarItem(placement:.cancellationAction){Button("Cancel"){reportOpen=false}.disabled(writing)} }
            }.interactiveDismissDisabled(writing)
        }
        .confirmationDialog("Block this account?",isPresented:$blockOpen,titleVisibility:.visible) {
            Button("Block",role:.destructive){Task{await block()}}.accessibilityIdentifier("messages.confirm-block")
            Button("Cancel",role:.cancel){}
        } message: {
            Text("Blocking removes any friendship and shared location. Direct conversation history is removed; guild messages from the blocked account are hidden.")
        }
        .task(id:"\(sessionStore.userID ?? ""):\(phase)") {
            guard visible else {clear();return}
            MessageSendJournal.shared.setOwner(owner)
            pending=MessageSendJournal.shared.command(owner:owner,target:target)
            await load()
            while !Task.isCancelled,visible,!denied {
                do {try await Task.sleep(for:.seconds(20))} catch {return}
                guard !Task.isCancelled else{return}
                if !writing && !sendInFlight && pending == nil && !reportOpen && !blockOpen && (items?.count ?? 0)<=30 {await load()}
            }
        }
        .onDisappear {clear()}
        .onChange(of:phase) {_,new in if new != .active {clear()}}
        .onChange(of:sessionStore.userID) {_,new in if new != owner {MessageSendJournal.shared.setOwner(new);clear()}}
    }

    private var moreToolbar:some ToolbarContent {
        ToolbarItem(placement:.primaryAction) {
            Menu("More",systemImage:"ellipsis") {
                Button("Refresh Conversation",systemImage:"arrow.clockwise"){Task {await load()}}
                    .disabled(loading || writing || sendInFlight).accessibilityIdentifier("messages.refresh")
                Button(muted ? "Unmute Conversation" : "Mute Conversation",systemImage:muted ? "bell" : "bell.slash") {
                    Task {await setMute(!muted)}
                }.disabled(!canWrite).accessibilityIdentifier("messages.mute")
                Text("Unread activity appears in Messages. Manage device alerts under Account, Notifications.")
                if target.kind == .friend {
                    Button("Block Friend",systemImage:"hand.raised",role:.destructive){blockItem=nil;blockOpen=true}
                        .disabled(!canWrite)
                }
            }.labelStyle(.iconOnly).tint(.primary).accessibilityIdentifier("messages.more")
        }
    }

    private func bubble(_ item: SocialMessage)->some View {
        VStack(alignment:item.mine ? .trailing:.leading,spacing:4) {
            if !item.mine && target.kind == .guild {Text(verbatim:item.username).font(.caption.weight(.semibold)).foregroundStyle(.secondary)}
            Text(verbatim:item.body).textSelection(.enabled)
                .padding(10).background(item.mine ? Color.accentColor.opacity(0.15) : Color.secondary.opacity(0.12),in:RoundedRectangle(cornerRadius:14))
            Text(MessageService.displayDate(item.sentAt)).font(.caption2).foregroundStyle(.secondary)
            if !item.mine {
                Menu("Message Actions",systemImage:"ellipsis") {
                    Button("Report Message",systemImage:"flag"){reportItem=item;reportReason="harassment";reportOpen=true}
                    if target.kind == .guild {
                        Button("Block Sender",systemImage:"hand.raised",role:.destructive){blockItem=item;blockOpen=true}
                    }
                }.font(.caption).disabled(!canWrite).accessibilityIdentifier("messages.actions.\(item.id)")
            }
        }
        .frame(maxWidth:.infinity,alignment:item.mine ? .trailing:.leading)

    }

    private func clear() {
        generation=UUID();items=nil;loading=false;hasMore=false;error=nil;notice=nil;draft=""
        reportOpen=false;reportItem=nil;blockOpen=false;blockItem=nil;denied=false
        pending=nil
        // A send already submitted on the network remains in flight. Its ID
        // stays in the journal until confirmed; returning cannot resend early.
    }

    @MainActor private func load(older:Bool=false) async {
        guard visible,!loading,!denied else{return}
        loading=true;let current=generation
        var command=MessageCommand.conversation("list",target:target)
        if older,let oldest=items?.last {command.beforeId=oldest.id;command.beforeAt=oldest.sentAt}
        defer {if current == generation {loading=false}}
        do {
            let page=try await MessageService.execute(MessagePage<SocialMessage>.self,command,owner:owner)
            guard page.muted != nil,page.unread != nil else{throw APIError.invalidResponse}
            guard current == generation,visible,!Task.isCancelled else{return}
            let previous=older ? items ?? [] : []
            let known=Set(previous.map(\.id))
            items=previous+page.items.filter{!known.contains($0.id)};hasMore=page.hasMore
            muted=page.muted ?? false;error=nil
            if !older,page.unread == true,let newest=page.items.first {
                var read=MessageCommand.conversation("read",target:target);read.messageId=newest.id
                do {
                    let acknowledgement=try await MessageService.execute(MessageAcknowledgement.self,read,owner:owner)
                    guard acknowledgement.ok else{throw APIError.invalidResponse}
                } catch {
                    if current == generation,visible,MessageService.denied(error){invalidateAccess()}
                }
            }
        } catch {
            guard current == generation,visible,!Task.isCancelled else{return}
            if MessageService.denied(error){invalidateAccess()}
            else{self.error="Unable to refresh messages. Try again."}
        }
    }

    private func invalidateAccess() {
        items=nil;denied=true;hasMore=false;draft="";pending=nil;reportOpen=false;blockOpen=false
        MessageSendJournal.shared.clear(owner:owner,target:target)
    }

    @MainActor private func send() async {
        guard canWrite else{return}
        var command=pending ?? MessageCommand.conversation("send",target:target)
        if pending == nil {
            guard !cleanDraft.isEmpty,cleanDraft.count<=2000 else{return}
            command.messageId=UUID().uuidString;command.body=cleanDraft
        }
        pending=command
        MessageSendJournal.shared.retain(command,owner:owner,target:target)
        sendInFlight=true;error=nil;notice=nil
        let current=generation
        defer {sendInFlight=false}
        do {
            let result=try await MessageService.execute(MessageAcknowledgement.self,command,owner:owner)
            guard result.ok,result.id?.caseInsensitiveCompare(command.messageId ?? "") == .orderedSame else{throw APIError.invalidResponse}
            MessageSendJournal.shared.clear(owner:owner,target:target,expected:command.messageId)
            guard visible else{return}
            // Returning from background may rehydrate the same journal entry.
            // Clear its acknowledged receipt without resurrecting earlier content.
            if current == generation || pending?.messageId == command.messageId {pending=nil;draft="";await load()}
        } catch {
            if MessageService.definitiveMutationFailure(error){MessageSendJournal.shared.clear(owner:owner,target:target,expected:command.messageId)}
            guard visible,current == generation || pending?.messageId == command.messageId else{return}
            if MessageService.denied(error){invalidateAccess()}
            else if MessageService.definitiveMutationFailure(error){
                pending=nil;draft=command.body ?? ""
                self.error=(error as? APIError)?.errorDescription ?? "Unable to send message."
            } else {self.error="Message could not be confirmed. Retry to avoid sending a duplicate."}
        }
    }

    @MainActor private func setMute(_ value:Bool) async {
        guard canWrite else{return}
        writing=true;let current=generation;defer{writing=false}
        var command=MessageCommand.conversation("mute",target:target);command.muted=value
        do {
            let response=try await MessageService.execute(MessageAcknowledgement.self,command,owner:owner)
            guard response.ok,response.muted == value else{throw APIError.invalidResponse}
            guard current == generation,visible else{return}
            muted=value;error=nil
        } catch {
            guard current == generation,visible else{return}
            if MessageService.denied(error){invalidateAccess()} else{self.error="Unable to save notification preference. Try again."}
        }
    }

    @MainActor private func submitReport() async {
        guard canWrite,let item=reportItem else{return}
        writing=true;let current=generation;defer{writing=false}
        var command=MessageCommand.conversation("report",target:target)
        command.messageId=item.id;command.reason=reportReason
        do {
            let response=try await MessageService.execute(MessageAcknowledgement.self,command,owner:owner)
            guard response.ok,response.id.flatMap(UUID.init(uuidString:)) != nil else{throw APIError.invalidResponse}
            guard current==generation,visible else{return}
            reportOpen=false;reportItem=nil;notice="Report submitted for review";error=nil
        } catch {
            guard current==generation,visible else{return}
            if MessageService.denied(error){invalidateAccess()} else{reportOpen=false;self.error="Report could not be confirmed. Open Message Actions to retry."}
        }
    }

    @MainActor private func block() async {
        guard canWrite else{return}
        writing=true;let current=generation;defer{writing=false}
        do {
            if target.kind == .friend {
                _=try await FriendsService.execute(.init(op:"block",targetId:target.targetId,requestId:UUID()),owner:owner)
            } else {
                guard let item=blockItem else{return}
                let result=try await GuildsService.execute(.init(op:"block_member",guildId:target.targetId,targetId:item.authorId,requestId:UUID()),owner:owner)
                guard result.ok == true else{throw APIError.invalidResponse}
            }
            guard current == generation,visible else{return}
            if target.kind == .friend {invalidateAccess();dismiss()}
            else {items=nil;await load();notice="Account blocked"}
        } catch {
            guard current == generation,visible else{return}
            // The server may have committed the block even when its response
            // was lost. Discard settled private content before revalidation.
            items=nil;await load();self.error="Block could not be confirmed. Refresh before retrying."
        }
    }
}
