import SwiftUI
import Supabase

struct FriendPerson: Decodable, Identifiable, Sendable {
    enum Status: String, Decodable, Sendable { case none, incoming, outgoing, friend, blocked }
    let id: String
    let username: String
    let status: Status
    let avatarURL: String?
    enum CodingKeys: String, CodingKey { case id, username, status; case avatarURL = "avatar_url" }
    var photoURL: URL? {
        guard let avatarURL, avatarURL == "/api/avatars/\(id)", UUID(uuidString: id) != nil else { return nil }
        return URL(string: avatarURL, relativeTo: RenfoAPIConfig.apiBaseURL)?.absoluteURL
    }
}

struct FriendCommand: Encodable, Sendable {
    let op: String
    var username: String? = nil
    var targetId: String? = nil
    var requestId: UUID? = nil
}

struct FriendResponse: Decodable, Sendable {
    let people: [FriendPerson]?
    let blocked: [FriendPerson]?
    let candidate: FriendPerson?
    let enabled: Bool?
    let peopleEnabled: Bool?
}

// No shared account cache, no background queries, and no location permission.
struct FriendsService {
    static func available(owner: String) async -> Bool {
        (try? await execute(FriendCommand(op: "availability"), owner: owner).enabled) == true
    }
    static func execute(_ command: FriendCommand, owner: String) async throws -> FriendResponse {
        guard let session = await AuthService.shared.currentSession(), !session.isExpired,
              session.user.id.uuidString == owner else { throw APIError.missingAuthToken }
        let response = try await APIClient.shared.request(url: RenfoAPIConfig.apiBaseURL.appending(path: "api/friends"),
            method: "POST", headers: ["Authorization": "Bearer \(session.accessToken)", "Cache-Control": "no-store"],
            body: JSONEncoder().encode(command), timeoutInterval: 10, cachePolicy: .reloadIgnoringLocalCacheData)
        return try APIClient.shared.decode(FriendResponse.self, from: response)
    }
}

// One owner and operation journal for the list, detail and Add Friend sheet.
// A failed mutation stays retryable with its original request ID; switching
// accounts or backgrounding cancels the view's work and clears private state.
@MainActor
private final class FriendsScreenStore: ObservableObject {
    @Published private(set) var owner: String?
    @Published private(set) var people: [FriendPerson]?
    @Published private(set) var blocked: [FriendPerson] = []
    @Published private(set) var candidate: FriendPerson?
    @Published var query = ""
    @Published private(set) var busy = false
    @Published private(set) var busyCommand: FriendCommand?
    @Published private(set) var error: String?
    @Published private(set) var unavailable = false
    @Published private(set) var notice: String?
    @Published private(set) var retry: FriendCommand?
    private var work: Task<Void, Never>?
    private var generation = UUID()

    var canAct: Bool { owner != nil && !busy && !unavailable && retry?.requestId == nil }
    var canSearch: Bool { canAct && !query.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }

    func person(_ id: String) -> FriendPerson? {
        (people ?? []).first { $0.id == id } ?? blocked.first { $0.id == id }
    }

    func syncOwner(_ next: String?) async {
        guard !Task.isCancelled else { return }
        if owner == next && people != nil { return }
        if owner != next { reset(); owner = next }
        guard next != nil else { return }
        await perform(FriendCommand(op: "list"))
    }

    func reset() {
        generation = UUID()
        work?.cancel()
        work = nil
        owner = nil
        busy = false
        busyCommand = nil
        people = nil
        blocked = []
        candidate = nil
        query = ""
        error = nil
        unavailable = false
        notice = nil
        retry = nil
    }

    func clearSearch() {
        query = ""
        candidate = nil
        if retry?.op == "lookup" {
            retry = nil
            error = nil
        }
        if retry == nil { notice = nil }
    }

    func queryChanged() {
        let clean = query.trimmingCharacters(in: .whitespacesAndNewlines)
        if candidate?.username.localizedCaseInsensitiveCompare(clean) != .orderedSame { candidate = nil }
        if retry?.op == "lookup", retry?.username != clean {
            retry = nil
            error = nil
        }
    }

    func search() {
        guard canSearch else { return }
        candidate = nil
        start(FriendCommand(op: "lookup", username: query.trimmingCharacters(in: .whitespacesAndNewlines)))
    }

    func action(_ op: String, _ person: FriendPerson) {
        guard canAct else { return }
        let byUsername = op == "request" || (op == "block" && person.status == .none)
        start(FriendCommand(op: op, username: byUsername ? person.username : nil, targetId: person.id, requestId: UUID()))
    }

    func refresh() async { if work == nil { await perform(FriendCommand(op: "list")) } }
    func reload() { start(FriendCommand(op: "list")) }
    func retryCommand() { if let retry { start(retry) } }

    private func start(_ command: FriendCommand) {
        guard !busy, work == nil, let expectedOwner = owner else { return }
        let expected = generation
        busy = true
        busyCommand = command
        work = Task {
            guard !Task.isCancelled, generation == expected, owner == expectedOwner else { return }
            await perform(command, reserved: true)
            if generation == expected { work = nil }
        }
    }

    private func perform(_ command: FriendCommand, reserved: Bool = false) async {
        guard !Task.isCancelled, (!busy || reserved), let owner else { return }
        let expected = generation
        busy = true
        busyCommand = command
        error = nil
        notice = nil
        defer { if generation == expected { busy = false; busyCommand = nil } }
        do {
            let result = try await FriendsService.execute(command, owner: owner)
            guard !Task.isCancelled, generation == expected, self.owner == owner else { return }
            if command.op == "lookup" {
                guard let found = result.candidate else { throw APIError.invalidResponse }
                guard query.trimmingCharacters(in: .whitespacesAndNewlines) == command.username else { retry = nil; return }
                candidate = found
            } else {
                guard let list = result.people, let blockedList = result.blocked else { throw APIError.invalidResponse }
                people = list
                blocked = blockedList
                if command.op == "request" || command.op == "accept" {
                    candidate = list.first { $0.id == command.targetId }
                } else { candidate = nil }
            }
            unavailable = false
            retry = nil
            if command.requestId != nil {
                let updated = command.targetId.flatMap { person($0) }
                // Replayed requests return current server state, not necessarily
                // the original action's effect (for example a withdrawn request).
                switch command.op {
                case "request":
                    notice = switch updated?.status {
                    case .outgoing: "Friend request sent."
                    case .incoming: "This friend has sent you a request."
                    case .friend: "Already friends."
                    default: "Friend request is no longer pending."
                    }
                case "accept": notice = updated?.status == .friend ? "Friend request accepted." : "Friend request is no longer pending."
                case "block": notice = updated?.status == .blocked ? "Friend blocked." : "Friends updated."
                case "unblock": notice = updated?.status != .blocked ? "Friend unblocked." : "Friends updated."
                case "remove": notice = updated?.status != .friend ? "Friend removed." : "Friends updated."
                case "cancel": notice = updated?.status != .outgoing ? "Friend request canceled." : "Friends updated."
                case "decline": notice = updated?.status != .incoming ? "Friend request declined." : "Friends updated."
                default: notice = "Friends updated."
                }
            }
        } catch {
            guard !Task.isCancelled, generation == expected, self.owner == owner else { return }
            if command.op == "lookup", query.trimmingCharacters(in: .whitespacesAndNewlines) != command.username { return }
            self.error = error.localizedDescription
            candidate = nil
            if let apiError = error as? APIError, case .http(403, _) = apiError {
                unavailable = true
                people = nil
                blocked = []
                retry = nil
            } else {
                retry = command
            }
        }
    }
}

struct PersonPortrait: View {
    let name: String
    let url: URL?
    var size: CGFloat = 44

    var body: some View {
        AsyncImage(url: url) { phase in
            if let image = phase.image {
                image.resizable().scaledToFill()
            } else {
                ZStack {
                    Circle().fill(Color.accentColor.opacity(0.16))
                    Text(String(name.prefix(1)).uppercased())
                        .font(.system(size: size * 0.42, weight: .semibold))
                        .foregroundStyle(.tint)
                }
            }
        }
        .frame(width: size, height: size)
        .clipShape(Circle())
        .accessibilityHidden(true)
    }
}

struct FriendIdentityRow: View {
    let person: FriendPerson
    var body: some View {
        HStack(spacing: 12) {
            PersonPortrait(name: person.username, url: person.photoURL)
            Text(person.username)
                .font(.body)
                .foregroundStyle(.primary)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(.vertical, 3)
    }
}

struct FriendsView: View {
    @EnvironmentObject private var sessionStore: SessionStore
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.dynamicTypeSize) private var typeSize
    @StateObject private var store = FriendsScreenStore()
    @State private var showAdd = false
    @State private var selectedID: String?

    var body: some View {
        List {
            if sessionStore.userID == nil {
                Section {
                    ContentUnavailableView("Sign in to use Friends", systemImage: "person.2", description: Text("Open your Renfo account to sign in. Adding a friend never shares your location."))
                        .listRowSeparator(.hidden)
                }
            } else if store.unavailable {
                ContentUnavailableView {
                    Label("Friends Unavailable", systemImage: "person.2")
                } description: {
                    Text("Friends and parties are not available for this account.")
                } actions: {
                    Button("Retry") { store.reload() }.buttonStyle(.glassProminent).disabled(store.busy)
                }.listRowSeparator(.hidden)
            } else {
                // The foreground sheet or detail owns recovery/success. Do
                // not expose the same action in a background AX collection.
                if !showAdd && selectedID == nil {
                    if let error = store.error { errorRow(error) }
                    if let notice = store.notice {
                        Section { Label(notice, systemImage: "checkmark.circle").foregroundStyle(.secondary).accessibilityIdentifier("friends.notice") }
                            .listRowSeparator(.hidden)
                    }
                }
                if let people = store.people {
                    let friends = people.filter { $0.status == .friend }
                    let incoming = people.filter { $0.status == .incoming }
                    let outgoing = people.filter { $0.status == .outgoing }
                    if friends.isEmpty && incoming.isEmpty && outgoing.isEmpty {
                        Section {
                            ContentUnavailableView {
                                Label("No Friends Yet", systemImage: "person.2")
                            } description: {
                                Text("Find a friend using their exact Renfo username. Adding a friend doesn't share your location.")
                            } actions: {
                                Button("Add Friend") { openAdd() }.buttonStyle(.glassProminent).disabled(!store.canAct)
                            }
                            .listRowSeparator(.hidden)
                        }
                    } else {
                        if !incoming.isEmpty {
                            Section("Incoming Requests") {
                                ForEach(incoming) { pendingRow($0) }
                            }
                        }
                        if !friends.isEmpty {
                            Section {
                                ForEach(friends) { person in
                                    personRow(person)
                                }
                            } header: {
                                if !incoming.isEmpty || !outgoing.isEmpty { Text("Friends") }
                            }
                        }
                        if !outgoing.isEmpty {
                            Section("Sent Requests") {
                                ForEach(outgoing) { pendingRow($0) }
                            }
                        }
                    }
                    if !store.blocked.isEmpty {
                        Section("Blocked") {
                            ForEach(store.blocked) { personRow($0) }
                        }
                    }
                } else if store.error == nil {
                    ProgressView("Loading Friends…")
                        .frame(maxWidth: .infinity)
                        .listRowSeparator(.hidden)
                }
            }
        }
        .listStyle(.plain)
        .accessibilityHidden(showAdd || selectedID != nil)
        .navigationTitle("Friends")
        .navigationBarTitleDisplayMode(.large)
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button("Add Friend", systemImage: "plus") { openAdd() }
                    .labelStyle(.iconOnly)
                    .disabled(!store.canAct)
                    .accessibilityIdentifier("friends.add")
            }
        }
        .sheet(isPresented: $showAdd, onDismiss: { store.clearSearch() }) {
            NavigationStack { AddFriendSheet(store: store) }
        }
        .navigationDestination(item: $selectedID) { id in
            FriendDetailView(store: store, id: id)
        }
        .refreshable { await store.refresh() }
        .task(id: "\(sessionStore.userID ?? ""):\(scenePhase == .background)") {
            if scenePhase == .background {
                showAdd = false
                selectedID = nil
                store.reset()
            } else {
                await store.syncOwner(sessionStore.userID)
            }
        }
        .onChange(of: sessionStore.userID) { _, owner in
            showAdd = false
            selectedID = nil
            if store.owner != owner { store.reset() }
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .background {
                showAdd = false
                selectedID = nil
                store.reset()
            }
        }
        .onDisappear {
            if selectedID == nil && !showAdd { store.reset() }
        }
    }

    private func openAdd() {
        guard store.canAct else { return }
        store.clearSearch()
        showAdd = true
    }

    private func errorRow(_ error: String) -> some View {
        Section {
            Text(error).foregroundStyle(.secondary)
            if store.retry != nil {
                Button("Retry") { store.retryCommand() }.disabled(store.busy).accessibilityIdentifier("friends.retry")
            }
            if store.retry == nil { Button("Refresh") { store.reload() }.disabled(store.busy) }
        }
    }

    private func personRow(_ person: FriendPerson) -> some View {
        Button { selectedID = person.id } label: {
            HStack {
                FriendIdentityRow(person: person)
                Spacer(minLength: 8)
                Image(systemName: "chevron.right")
                    .font(.footnote.weight(.semibold))
                    .foregroundStyle(.tertiary)
                    .accessibilityHidden(true)
            }
            .contentShape(Rectangle())
        }
        .buttonStyle(.plain)
        .accessibilityIdentifier("friends.person.\(person.id)")
    }

    @ViewBuilder private func pendingRow(_ person: FriendPerson) -> some View {
        if typeSize.isAccessibilitySize {
            VStack(alignment: .leading, spacing: 6) {
                personRow(person)
                pendingAction(person)
            }
        } else {
            ViewThatFits(in: .horizontal) {
                HStack(spacing: 8) {
                    personRow(person)
                    pendingAction(person)
                }
                VStack(alignment: .leading, spacing: 6) {
                    personRow(person)
                    pendingAction(person)
                }
            }
        }
    }

    @ViewBuilder private func pendingAction(_ person: FriendPerson) -> some View {
        if person.status == .incoming {
            Button(store.busyCommand?.op == "accept" && store.busyCommand?.targetId == person.id ? "Accepting…" : "Accept") { store.action("accept", person) }
                .buttonStyle(.borderedProminent)
                .disabled(!store.canAct)
                .accessibilityLabel("Accept \(person.username)")
                .accessibilityIdentifier("friends.accept.\(person.id)")
        } else {
            Button(store.busyCommand?.op == "cancel" && store.busyCommand?.targetId == person.id ? "Canceling…" : "Cancel Request") { store.action("cancel", person) }
                .buttonStyle(.bordered)
                .disabled(!store.canAct)
                .accessibilityLabel("Cancel request \(person.username)")
                .accessibilityIdentifier("friends.cancel.\(person.id)")
        }
    }
}

private struct AddFriendSheet: View {
    @ObservedObject var store: FriendsScreenStore
    @Environment(\.dismiss) private var dismiss
    @Environment(\.dynamicTypeSize) private var typeSize
    @State private var blocking: FriendPerson?
    @State private var searching = false

    var body: some View {
        List {
            if let notice = store.notice {
                Section { Label(notice, systemImage: "checkmark.circle").foregroundStyle(.secondary).accessibilityIdentifier("friends.notice") }
            }
            if let error = store.error {
                Section {
                    Text(error).foregroundStyle(.secondary)
                    if store.retry != nil { Button("Retry") { store.retryCommand() }.disabled(store.busy).accessibilityIdentifier("friends.retry") }
                    if store.retry?.requestId != nil { Button("Refresh") { store.reload() }.disabled(store.busy) }
                }
            } else if store.busy {
                ProgressView(store.busyCommand?.op == "lookup" ? "Searching…" : "Updating…").frame(maxWidth: .infinity).listRowSeparator(.hidden)
            } else if let found = store.candidate {
                Section {
                    Group {
                        if typeSize.isAccessibilitySize {
                            VStack(alignment: .leading, spacing: 8) {
                                FriendIdentityRow(person: found)
                                resultAction(found)
                            }
                        } else {
                            ViewThatFits(in: .horizontal) {
                                HStack {
                                    FriendIdentityRow(person: found)
                                    Spacer(minLength: 8)
                                    resultAction(found)
                                }
                                VStack(alignment: .leading, spacing: 8) {
                                    FriendIdentityRow(person: found)
                                    resultAction(found)
                                }
                            }
                        }
                    }
                    .contextMenu {
                        if found.status != .blocked {
                            Button("Block", systemImage: "hand.raised", role: .destructive) { blocking = found }
                        }
                    }
                }
            } else {
                Section {
                    ContentUnavailableView {
                        Label("Find a Friend", systemImage: "person.badge.plus")
                    } description: {
                        Text("Search for an exact Renfo username.")
                    } actions: {
                        if !store.query.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                            Button("Search") { store.search() }
                                .buttonStyle(.glassProminent)
                                .disabled(!store.canSearch)
                                .accessibilityIdentifier("friends.search")
                        }
                    }
                    .listRowSeparator(.hidden)
                }
            }
        }
        .listStyle(.plain)
        .navigationTitle("Add Friend")
        .navigationBarTitleDisplayMode(.inline)
        .searchable(text: $store.query, isPresented: $searching, placement: .navigationBarDrawer(displayMode: .always), prompt: "Exact username")
        .onSubmit(of: .search) { store.search() }
        .onChange(of: store.query) { _, _ in store.queryChanged() }
        .toolbar {
            if !searching {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Close", systemImage: "xmark") { dismiss() }
                        .labelStyle(.iconOnly)
                        .disabled(store.busy)
                        .accessibilityIdentifier("friends.add.close")
                }
            }
        }
        .interactiveDismissDisabled(store.busy)
        .alert("Block this account?", isPresented: Binding(get: { blocking != nil }, set: { if !$0 { blocking = nil } }), presenting: blocking) { person in
            Button("Block \(person.username)", role: .destructive) { store.action("block", person); blocking = nil }
            Button("Cancel", role: .cancel) { blocking = nil }
        } message: { _ in
            Text("This account won't be able to send you friend requests or share its location with you through a private party.")
        }
    }

    @ViewBuilder private func resultAction(_ person: FriendPerson) -> some View {
        switch person.status {
        case .none:
            Button("Add Friend") { store.action("request", person) }
                .buttonStyle(.borderedProminent).disabled(!store.canAct)
                .accessibilityLabel("Add Friend \(person.username)")
                .accessibilityIdentifier("friends.request.\(person.id)")
        case .incoming:
            Button("Accept") { store.action("accept", person) }
                .buttonStyle(.borderedProminent).disabled(!store.canAct)
                .accessibilityIdentifier("friends.accept.\(person.id)")
        case .outgoing: Label("Request Sent", systemImage: "checkmark").foregroundStyle(.secondary)
        case .friend: Label("Friends", systemImage: "checkmark").foregroundStyle(.secondary)
        case .blocked: Text("Blocked").foregroundStyle(.secondary)
        }
    }
}

private struct FriendDetailView: View {
    @ObservedObject var store: FriendsScreenStore
    let id: String
    @Environment(\.dismiss) private var dismiss
    @State private var confirmation: String?

    private var person: FriendPerson? { store.person(id) }

    var body: some View {
        List {
            if let person {
                Section {
                    VStack(spacing: 12) {
                        PersonPortrait(name: person.username, url: person.photoURL, size: 96)
                        Text(person.username)
                            .font(.title2.weight(.semibold))
                            .multilineTextAlignment(.center)
                        Text(status(person.status))
                            .font(.subheadline)
                            .foregroundStyle(.secondary)
                    }
                    .frame(maxWidth: .infinity)
                    .padding(.vertical, 20)
                }
                .listRowSeparator(.hidden)
                if let error = store.error {
                    Section {
                        Text(error).foregroundStyle(.secondary)
                        if store.retry != nil { Button("Retry") { store.retryCommand() }.disabled(store.busy).accessibilityIdentifier("friends.retry") }
                        Button("Refresh") { store.reload() }.disabled(store.busy)
                    }
                }
                if let notice = store.notice {
                    Section { Label(notice, systemImage: "checkmark.circle").foregroundStyle(.secondary).accessibilityIdentifier("friends.notice") }
                }
                if person.status == .friend {
                    Section { Text("Friendship does not share your location. You can invite an accepted friend into a private party separately.").font(.footnote).foregroundStyle(.secondary) }
                }
                if store.busy { ProgressView().frame(maxWidth: .infinity).listRowSeparator(.hidden) }
            } else {
                ContentUnavailableView("Friend Unavailable", systemImage: "person.crop.circle.badge.questionmark")
            }
        }
        .listStyle(.plain)
        .navigationTitle("Friend")
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            if let person {
                ToolbarItem(placement: .primaryAction) {
                    Menu("More", systemImage: "ellipsis.circle") {
                        detailActions(person)
                    }
                    .labelStyle(.iconOnly)
                    .disabled(!store.canAct)
                    .accessibilityIdentifier("friends.detail.actions")
                }
            }
        }
        .alert(confirmation == "block" ? "Block this account?" : "Remove this friend?", isPresented: Binding(get: { confirmation != nil }, set: { if !$0 { confirmation = nil } }), presenting: person) { selected in
            if let op = confirmation {
                Button("\(op == "block" ? "Block" : "Remove") \(selected.username)", role: .destructive) {
                    store.action(op, selected)
                    confirmation = nil
                }.accessibilityIdentifier("friends.confirm.\(op)")
            }
            Button("Cancel", role: .cancel) { confirmation = nil }
        } message: { _ in
            Text(confirmation == "block" ? "Blocking ends this friendship and prevents location sharing through private partys." : "Removing this friend ends your connection and shared party access.")
        }
        .onChange(of: person?.status) { _, new in
            if new == nil && store.people != nil { dismiss() }
        }
        .onChange(of: store.owner) { _, owner in if owner == nil { dismiss() } }
    }

    private func status(_ value: FriendPerson.Status) -> String {
        switch value {
        case .friend: "Friends"
        case .incoming: "Incoming Request"
        case .outgoing: "Request Sent"
        case .blocked: "Blocked"
        case .none: "Not Connected"
        }
    }

    @ViewBuilder private func detailActions(_ person: FriendPerson) -> some View {
        switch person.status {
        case .friend:
            Button("Remove Friend", systemImage: "person.badge.minus", role: .destructive) { confirmation = "remove" }
                .accessibilityIdentifier("friends.remove.\(person.id)")
        case .incoming:
            Button("Accept Request", systemImage: "checkmark") { store.action("accept", person) }
                .accessibilityIdentifier("friends.accept.\(person.id)")
            Button("Decline Request", systemImage: "xmark", role: .destructive) { store.action("decline", person) }
                .accessibilityIdentifier("friends.decline.\(person.id)")
        case .outgoing:
            Button("Cancel Request", systemImage: "xmark") { store.action("cancel", person) }
                .accessibilityIdentifier("friends.cancel.\(person.id)")
        case .blocked:
            Button("Unblock", systemImage: "person.crop.circle.badge.checkmark") { store.action("unblock", person) }
                .accessibilityIdentifier("friends.unblock.\(person.id)")
        case .none: EmptyView()
        }
        if person.status != .blocked {
            Button("Block", systemImage: "hand.raised", role: .destructive) { confirmation = "block" }
                .accessibilityIdentifier("friends.block.\(person.id)")
        }
    }
}
