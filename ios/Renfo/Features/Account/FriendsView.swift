import SwiftUI
import Supabase
import VisionKit
import AVFoundation

struct FriendPerson: Decodable, Identifiable, Sendable {
    enum Status: String, Decodable, Sendable { case none, incoming, outgoing, friend, blocked }
    let id: String
    let username: String
    let status: Status
    let avatarURL: String?
    var guildBadge: GuildBadgeValue? = nil
    enum CodingKeys: String, CodingKey { case id, username, status, guildBadge; case avatarURL = "avatar_url" }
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
    var discoverable: Bool? = nil
    var linkToken: String? = nil
}

struct FriendResponse: Decodable, Sendable {
    let people: [FriendPerson]?
    let blocked: [FriendPerson]?
    let candidate: FriendPerson?
    let candidates: [FriendPerson]?
    let discoverable: Bool?
    let enabled: Bool?
    let peopleEnabled: Bool?
    let expiresAt: String?
    let serverNow: String?
    let revoked: Bool?
}

// Authenticated, no-store transport; no disk cache or location permission.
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
final class FriendsScreenStore: ObservableObject {
    @Published private(set) var owner: String?
    @Published private(set) var people: [FriendPerson]?
    @Published private(set) var blocked: [FriendPerson] = []
    @Published private(set) var candidates: [FriendPerson]?
    @Published private(set) var searchBusy = false
    @Published private(set) var searchError: String?
    @Published var query = ""
    @Published private(set) var searchPresented = false
    @Published private(set) var searchSuspended = false
    @Published private(set) var busy = false
    @Published private(set) var busyCommand: FriendCommand?
    @Published private(set) var error: String?
    @Published private(set) var unavailable = false
    @Published private(set) var notice: String?
    @Published private(set) var retry: FriendCommand?
    private var work: Task<Void, Never>?
    // A read started in Account may outlive that view's navigation task.
    // Only this owner-scoped store owns the shared request and snapshot.
    private var landingWork: Task<Void, Never>?
    private var landingEntered = false
    private var generation = UUID()
    private var searchWork: Task<Void, Never>?
    private var searchGeneration = UUID()
    private var startedQuery: String?
    private var completedQuery: String?
    private var cleanQuery: String { query.trimmingCharacters(in: .whitespacesAndNewlines) }

    var canAct: Bool { owner != nil && !busy && !unavailable && retry?.requestId == nil }
    var canSearch: Bool { canAct && people != nil && !searchSuspended && !cleanQuery.isEmpty && cleanQuery.count <= 100 }

    func person(_ id: String) -> FriendPerson? {
        (people ?? []).first { $0.id == id } ?? blocked.first { $0.id == id }
    }

    func prepareOwner(_ next: String?) {
        if owner != next { reset(); owner = next }
    }

    func confirmAvailability(_ owner: String, enabled: Bool) {
        prepareOwner(owner)
        if !enabled {
            reset()
            self.owner = owner
            unavailable = true
        } else if unavailable {
            reset()
            self.owner = owner
        }
    }

    func preload(_ next: String?) async {
        guard !Task.isCancelled else { return }
        prepareOwner(next)
        guard next != nil, people == nil, error == nil, !unavailable else { return }
        await loadLanding()
    }

    func syncOwner(_ next: String?) async {
        guard !Task.isCancelled else { return }
        prepareOwner(next)
        guard next != nil else { return }
        let alreadyEntered = landingEntered
        landingEntered = true
        // Consume the Account preload once; future actual entries refresh in
        // place. An explicit failure or ambiguous mutation needs its Retry.
        if let pending = landingWork { await pending.value; return }
        guard error == nil, retry == nil, !unavailable,
              people == nil || alreadyEntered else { return }
        await loadLanding()
    }

    private func loadLanding() async {
        if let pending = landingWork { await pending.value; return }
        guard !busy, let owner else { return }
        let expected = generation
        let command = FriendCommand(op: "list")
        busy = true
        busyCommand = command
        let task = Task { [weak self] in
            guard let self, !Task.isCancelled, self.generation == expected, self.owner == owner else { return }
            await self.perform(command, reserved: true)
            if self.generation == expected { self.landingWork = nil }
        }
        landingWork = task
        await task.value
    }

    func leaveLanding() {
        clearSearch()
        notice = nil
        // An accepted friend's opt-in badge must be read again on reentry;
        // keep the last known roster (including an empty one), not affiliation.
        people = people?.map { var person = $0; person.guildBadge = nil; return person }
    }

    func suspend() {
        let previousOwner = owner
        let ordinaryQuery = searchPresented && busyCommand?.requestId == nil && retry?.requestId == nil ? query : nil
        let interrupted = [retry, busyCommand].compactMap { $0 }.first(where: { $0.requestId != nil })
        // Revoke old candidates and roster immediately. Only ordinary same-owner
        // input and an interrupted command receipt are eligible for recovery.
        reset(retainingSearch: ordinaryQuery != nil)
        owner = previousOwner
        if let ordinaryQuery, previousOwner != nil {
            query = ordinaryQuery
            searchSuspended = true
        }
        if let interrupted, previousOwner != nil {
            retry = interrupted
            error = "The update couldn’t be confirmed. Retry the same request."
        }
    }

    func reset(retainingSearch: Bool = false) {
        generation = UUID()
        work?.cancel()
        work = nil
        landingWork?.cancel()
        landingWork = nil
        landingEntered = false
        owner = nil
        busy = false
        busyCommand = nil
        people = nil
        blocked = []
        if retainingSearch { cancelSearch() }
        else { clearSearch() }
        error = nil
        unavailable = false
        notice = nil
        retry = nil
    }

    private func cancelSearch() {
        searchGeneration = UUID()
        searchWork?.cancel()
        searchWork = nil
        startedQuery = nil
        completedQuery = nil
        candidates = nil
        searchBusy = false
        searchError = nil
    }

    func beginSearch() {
        clearSearch()
        searchPresented = true
    }

    func clearSearch() {
        searchPresented = false
        searchSuspended = false
        cancelSearch()
        query = ""
        if retry == nil { notice = nil }
    }

    func queryChanged() {
        cancelSearch()
        if retry == nil { notice = nil }
        scheduleSearch(immediate: false)
    }

    func search() {
        // Return/Retry can skip the debounce, but must not duplicate a request
        // already sent for this exact query or repeat a completed good result.
        guard canSearch, startedQuery != cleanQuery, completedQuery != cleanQuery else { return }
        cancelSearch()
        scheduleSearch(immediate: true)
    }

    private func scheduleSearch(immediate: Bool) {
        guard canSearch, let owner else { return }
        let clean = cleanQuery, expected = searchGeneration
        searchBusy = true
        searchWork = Task {
            do {
                if !immediate { try await Task.sleep(for: .milliseconds(400)) }
                guard !Task.isCancelled, searchGeneration == expected, self.owner == owner, cleanQuery == clean else { return }
                startedQuery = clean
                let result = try await FriendsService.execute(FriendCommand(op: "search", username: clean), owner: owner)
                guard !Task.isCancelled, searchGeneration == expected, self.owner == owner, cleanQuery == clean else { return }
                guard let found = result.candidates, found.count <= 10, Set(found.map(\.id)).count == found.count else { throw APIError.invalidResponse }
                candidates = found
                completedQuery = clean
                searchError = nil
            } catch {
                guard !Task.isCancelled, searchGeneration == expected, self.owner == owner, cleanQuery == clean else { return }
                candidates = nil
                if let apiError = error as? APIError {
                    switch apiError {
                    case .http(401, _), .http(403, _), .missingAuthToken:
                        clearSearch(); people = nil; blocked = []; unavailable = true
                        self.error = apiError.localizedDescription
                    default: searchError = error.localizedDescription
                    }
                } else { searchError = error.localizedDescription }
            }
            if searchGeneration == expected {
                searchBusy = false
                startedQuery = nil
                searchWork = nil
            }
        }
    }

    func action(_ op: String, _ person: FriendPerson) {
        guard canAct else { return }
        let byUsername = op == "request" || (op == "block" && person.status == .none)
        start(FriendCommand(op: op, username: byUsername ? person.username : nil, targetId: person.id, requestId: UUID()))
    }

    func requestLink(_ person: FriendPerson, token: String) {
        guard canAct, person.status == .none else { return }
        start(FriendCommand(op: "request_link", targetId: person.id, requestId: UUID(), linkToken: token))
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
        // Never retain an affiliation through a failed refresh or mutation.
        people = people?.map { var person=$0; person.guildBadge=nil; return person }
        defer {
            if generation == expected {
                busy = false; busyCommand = nil
                if searchPresented && searchSuspended && people != nil && error == nil {
                    searchSuspended = false
                    scheduleSearch(immediate: false)
                }
            }
        }
        do {
            let result = try await FriendsService.execute(command, owner: owner)
            guard !Task.isCancelled, generation == expected, self.owner == owner else { return }
            guard let list = result.people, let blockedList = result.blocked else { throw APIError.invalidResponse }
            people = list
            blocked = blockedList
            if let target = command.targetId {
                if let updated = list.first(where: { $0.id == target }), !cleanQuery.isEmpty {
                    if let results = candidates, let index = results.firstIndex(where: { $0.id == target }) {
                        var changed = results
                        var searchPerson=updated; searchPerson.guildBadge=nil
                        changed[index] = searchPerson
                        candidates = changed
                    } else if updated.username.lowercased().hasPrefix(cleanQuery.lowercased()) {
                        var searchPerson=updated; searchPerson.guildBadge=nil
                        candidates = [searchPerson]
                    }
                } else if let results = candidates {
                    candidates = results.filter { $0.id != target }
                }
            }
            unavailable = false
            retry = nil
            if command.requestId != nil {
                let updated = command.targetId.flatMap { person($0) }
                // Replayed requests return current server state, not necessarily
                // the original action's effect (for example a withdrawn request).
                switch command.op {
                case "request", "request_link":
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
            self.error = error.localizedDescription
            candidates = nil
            if let apiError = error as? APIError {
                switch apiError {
                case .http(403, _):
                    unavailable = true
                    clearSearch()
                    people = nil; blocked = []
                    retry = nil
                    return
                case .http(401, _), .missingAuthToken:
                    clearSearch()
                    people = nil; blocked = []
                default: break
                }
            }
            retry = command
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
            if person.status == .friend, let badge=person.guildBadge {
                ViewThatFits(in:.horizontal) {
                    HStack {
                        Text(person.username).font(.body).foregroundStyle(.primary)
                        GuildBadgeView(badge:badge)
                        Spacer(minLength:0)
                    }
                    VStack(alignment:.leading,spacing:3) {
                        Text(person.username).font(.body).foregroundStyle(.primary).fixedSize(horizontal:false,vertical:true)
                        GuildBadgeView(badge:badge)
                    }
                }
            } else {
                Text(person.username).font(.body).foregroundStyle(.primary).fixedSize(horizontal:false,vertical:true)
            }
        }
        .padding(.vertical, 3)
    }
}

/// A genuinely empty screen owns its viewport, instead of a single top-aligned
/// List cell. The flexible minimum height centers short content while larger
/// accessibility text can still scroll within the safe area or keyboard pane.
struct CenteredAccountPlaceholder<Content: View>: View {
    let identifier: String
    @ViewBuilder var content: Content

    var body: some View {
        GeometryReader { viewport in
            ScrollView {
                content
                    .frame(maxWidth: .infinity)
                    .frame(minHeight: viewport.size.height)
            }
            .accessibilityIdentifier(identifier)
        }
    }
}

struct FriendsView: View {
    @EnvironmentObject private var sessionStore: SessionStore
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.dynamicTypeSize) private var typeSize
    @StateObject private var store: FriendsScreenStore
    private let retainsLanding: Bool
    init(store: FriendsScreenStore? = nil) {
        _store = StateObject(wrappedValue: store ?? FriendsScreenStore())
        retainsLanding = store != nil
    }
    @State private var showAdd = false
    @State private var selectedID: String?

    private var currentOwner: Bool {
        sessionStore.userID != nil && store.owner == sessionStore.userID
    }
    private var centeredEmpty: Bool {
        currentOwner && !store.unavailable && store.people?.isEmpty == true && store.blocked.isEmpty
    }
    private var initialLoading: Bool {
        sessionStore.userID != nil && (!currentOwner || (!store.unavailable && store.people == nil && store.error == nil))
    }

    var body: some View {
        VStack(spacing: 0) {
            if initialLoading {
                CenteredAccountPlaceholder(identifier: "friends.loading.viewport") {
                    ProgressView("Loading Friends…").accessibilityIdentifier("friends.loading")
                }
            } else if centeredEmpty {
                if !showAdd && selectedID == nil, let error = store.error {
                    VStack(spacing: 8) { errorContent(error) }.padding()
                }
                if !showAdd && selectedID == nil, let notice = store.notice {
                    Label(notice, systemImage: "checkmark.circle")
                        .foregroundStyle(.secondary)
                        .padding()
                        .accessibilityIdentifier("friends.notice")
                }
                CenteredAccountPlaceholder(identifier: "friends.empty.viewport") {
                    noFriendsPlaceholder
                }
            } else {
                friendsList
            }
        }
        .accessibilityHidden(showAdd || selectedID != nil)
        .navigationTitle("Friends")
        .navigationBarTitleDisplayMode(.large)
        .toolbar {
            ToolbarItem(placement: .primaryAction) {
                Button("Add Friend", systemImage: "plus") { openAdd() }
                    .labelStyle(.iconOnly).tint(.primary)
                    .disabled(!currentOwner || store.people == nil || !store.canAct)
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
                suspendFriendsScreen()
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
                suspendFriendsScreen()
            }
        }
        .onChange(of: store.searchPresented) { _, presented in
            if !presented && scenePhase != .background { showAdd = false }
        }
        .onDisappear {
            if selectedID == nil && !showAdd {
                if retainsLanding { store.leaveLanding() } else { store.reset() }
            }
        }
    }

    private var noFriendsPlaceholder: some View {
        ContentUnavailableView {
            Label("No Friends Yet", systemImage: "person.2")
        } description: {
            Text("Search by username. Adding a friend doesn't share your location.")
        } actions: {
            Button("Add Friend") { openAdd() }
                .buttonStyle(.glassProminent)
                .disabled(!currentOwner || !store.canAct)
                .accessibilityIdentifier("friends.empty.add")
        }
    }

    private var friendsList: some View {
        List {
            if sessionStore.userID == nil {
                Section {
                    ContentUnavailableView("Sign in to use Friends", systemImage: "person.2", description: Text("Open your Renfo account to sign in. Adding a friend never shares your location."))
                        .listRowSeparator(.hidden)
                }
            } else if currentOwner && store.unavailable {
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
                if currentOwner, let people = store.people {
                    let friends = people.filter { $0.status == .friend }
                    let incoming = people.filter { $0.status == .incoming }
                    let outgoing = people.filter { $0.status == .outgoing }
                    if friends.isEmpty && incoming.isEmpty && outgoing.isEmpty {
                        Section {
                            noFriendsPlaceholder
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
                }
            }
        }
        .listStyle(.plain)
    }

    private func suspendFriendsScreen() {
        selectedID = nil
        store.suspend()
        if !store.searchPresented { showAdd = false }
    }

    private func openAdd() {
        guard currentOwner, store.people != nil, store.canAct else { return }
        store.beginSearch()
        showAdd = true
    }

    private func errorRow(_ error: String) -> some View {
        Section { errorContent(error) }
    }

    @ViewBuilder private func errorContent(_ error: String) -> some View {
        Text(error).foregroundStyle(.secondary)
        if store.retry != nil {
            Button("Retry") { store.retryCommand() }.disabled(store.busy).accessibilityIdentifier("friends.retry")
        } else {
            Button("Refresh") { store.reload() }.disabled(store.busy).accessibilityIdentifier("friends.refresh")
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

struct AddFriendSheet: View {
    @ObservedObject var store: FriendsScreenStore
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.dismiss) private var dismiss
    @Environment(\.dynamicTypeSize) private var typeSize
    @State private var blocking: FriendPerson?
    @State private var searching = false
    @State private var showFriendLinks = false

    var body: some View {
        VStack(spacing: 0) {
            if store.error == nil && store.searchError == nil && !store.busy && !store.searchBusy && !store.searchSuspended &&
                (store.candidates == nil || store.candidates?.isEmpty == true) {
                if let notice = store.notice {
                    Label(notice, systemImage: "checkmark.circle")
                        .foregroundStyle(.secondary)
                        .padding()
                        .accessibilityIdentifier("friends.notice")
                }
                CenteredAccountPlaceholder(identifier: "friends.search.empty.viewport") {
                    searchPlaceholder
                }
            } else {
                resultList
            }
        }
        .navigationTitle("Add Friend")
        .navigationBarTitleDisplayMode(.inline)
        .searchable(text: $store.query, isPresented: $searching, placement: .navigationBarDrawer(displayMode: .always), prompt: "Username")
        .onSubmit(of: .search) { store.search() }
        .onChange(of: store.query) { _, _ in store.queryChanged() }
        .onChange(of: scenePhase) { _, phase in if phase != .active { blocking = nil } }
        .toolbar {
            if !searching {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Close", systemImage: "xmark") { dismiss() }
                        .labelStyle(.iconOnly).tint(.primary)
                        .disabled(store.busy)
                        .accessibilityIdentifier("friends.add.close")
                }
                ToolbarItem(placement: .primaryAction) {
                    Button("Friend Links", systemImage: "qrcode") { showFriendLinks = true }
                        .labelStyle(.iconOnly).tint(.primary).disabled(!store.canAct)
                        .accessibilityIdentifier("friends.links.open")
                }
            }
        }
        .sheet(isPresented: $showFriendLinks) {
            NavigationStack { FriendLinkSheet(store: store) }
        }
        .interactiveDismissDisabled(store.busy)
        .alert("Block this account?", isPresented: Binding(get: { blocking != nil }, set: { if !$0 { blocking = nil } }), presenting: blocking) { person in
            Button("Block \(person.username)", role: .destructive) { store.action("block", person); blocking = nil }
            Button("Cancel", role: .cancel) { blocking = nil }
        } message: { _ in
            Text("This account won't be able to send you friend requests or share its location with you through a private party.")
        }
    }

    private var searchPlaceholder: some View {
        ContentUnavailableView {
            Label(store.candidates?.isEmpty == true ? "No Results" : "Find a Friend", systemImage: "person.badge.plus")
        } description: {
            Text(store.candidates?.isEmpty == true ? "Try another username. People who disable username search can still be found using their exact username." : "Enter a Renfo username to search.")
        }
    }

    private var resultList: some View {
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
            } else if let error = store.searchError {
                Section {
                    Text(error).foregroundStyle(.secondary)
                    Button("Retry") { store.search() }.disabled(!store.canSearch).accessibilityIdentifier("friends.search.retry")
                }
            } else if store.searchBusy || store.busy || store.searchSuspended {
                ProgressView(store.searchBusy ? "Searching…" : "Updating…").frame(maxWidth: .infinity).listRowSeparator(.hidden)
            } else if let results = store.candidates {
                Section {
                    ForEach(results) { found in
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
                }
            }
        }
        .listStyle(.plain)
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

// An opaque link resolves to a candidate only. It never initiates a request
// until the user explicitly taps Add Friend, and never grants location.
func friendLinkToken(from value: String) -> String? {
    let raw = value.trimmingCharacters(in: .whitespacesAndNewlines)
    guard let url = URLComponents(string: raw), url.scheme == "https", url.host == "web.renfo.app",
          url.user == nil, url.password == nil, url.port == nil, url.query == nil,
          url.path == "/" || url.path.isEmpty,
          let fragment = url.fragment, fragment.hasPrefix("friend=") else { return nil }
    let token = String(fragment.dropFirst("friend=".count))
    guard token.count == 32, token.unicodeScalars.allSatisfy({"0123456789abcdefABCDEF".unicodeScalars.contains($0)}) else { return nil }
    return token.lowercased()
}

private struct FriendLinkSheet: View {
    @ObservedObject var store: FriendsScreenStore
    @EnvironmentObject private var sessionStore: SessionStore
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.dismiss) private var dismiss
    @State private var url: URL?
    @State private var input = ""
    @State private var candidate: FriendPerson?
    @State private var previewToken: String?
    @State private var issuedDeadline: ContinuousClock.Instant?
    @State private var previewDeadline: ContinuousClock.Instant?
    @State private var issuedExpiry: Task<Void, Never>?
    @State private var previewExpiry: Task<Void, Never>?
    @State private var work: Task<Void, Never>?
    @State private var generation = UUID()
    @State private var working = false
    @State private var scanner = false
    @State private var error: String?
    @State private var notice: String?
    @State private var requesting = false
    private let clock = ContinuousClock()
    private var available: Bool { store.owner != nil && store.owner == sessionStore.userID && store.canAct && !working }

    var body: some View {
        List {
            Section {
                if let url, let deadline = issuedDeadline, deadline > clock.now {
                    if let image = socialQRCode(url.absoluteString) {
                        Image(uiImage: image).interpolation(.none).resizable().scaledToFit()
                            .frame(maxWidth: 200, maxHeight: 200).padding(16)
                            .background(Color.white, in: RoundedRectangle(cornerRadius: 8))
                            .frame(maxWidth: .infinity)
                            .accessibilityLabel("Personal friend QR code").accessibilityIdentifier("friends.links.qr")
                    }
                    ShareLink(item: url) { Label("Share Friend Link", systemImage: "square.and.arrow.up") }
                        .accessibilityIdentifier("friends.links.share")
                }
                Button("Generate Friend Link", systemImage: "qrcode") { issue() }
                    .disabled(!available).accessibilityIdentifier("friends.links.generate")
                Button("Revoke Friend Link", systemImage: "link.badge.minus") { revoke() }
                    .disabled(!available).accessibilityIdentifier("friends.links.revoke")
            } header: { Text("My Friend Link") } footer: {
                Text("Share with someone you meet. Only one link is active at a time, and it expires after ten minutes. Revoking it does not remove existing friends or requests.")
            }
            Section("Add Using a Link") {
                TextField("Friend link", text: $input).keyboardType(.URL).textContentType(.URL).textInputAutocapitalization(.never).autocorrectionDisabled()
                    .disabled(working || store.busy || store.retry?.requestId != nil).accessibilityIdentifier("friends.links.input")
                    .onChange(of: input) { _, _ in clearPreview() }
                Button("Preview Friend", systemImage: "person.crop.circle.badge.questionmark") { preview() }
                    .disabled(!available || friendLinkToken(from: input) == nil).accessibilityIdentifier("friends.links.preview")
                Button("Scan QR Code", systemImage: "qrcode.viewfinder") { requestScanner() }
                    .disabled(!available).accessibilityIdentifier("friends.links.scan")
                if let candidate, let token = previewToken, let deadline = previewDeadline, deadline > clock.now {
                    FriendIdentityRow(person: candidate)
                    if candidate.status == .none {
                        Button("Add Friend") {
                            requesting = true
                            store.requestLink(candidate, token: token)
                        }
                        .buttonStyle(.borderedProminent).disabled(!available).accessibilityIdentifier("friends.links.send")
                    } else {
                        Text(candidate.status == .friend ? "Already friends" : candidate.status == .incoming ? "Incoming request — open Friends to respond." : "Request already sent")
                            .foregroundStyle(.secondary)
                    }
                }
            }
            if working || store.busy { Section { ProgressView("Updating…") } }
            if let error { Section { Text(error).foregroundStyle(.secondary).accessibilityIdentifier("friends.links.error") } }
            if requesting, let error = store.error {
                Section {
                    Text(error).foregroundStyle(.secondary)
                    Button("Retry Request") { store.retryCommand() }.disabled(store.busy || store.retry == nil)
                        .accessibilityIdentifier("friends.links.retry")
                    Button("Refresh Friends") { store.reload() }.disabled(store.busy)
                }
            }
            if let notice { Section { Label(notice, systemImage: "checkmark.circle").foregroundStyle(.secondary).accessibilityIdentifier("friends.links.notice") } }
            if requesting, let notice = store.notice { Section { Label(notice, systemImage: "checkmark.circle").accessibilityIdentifier("friends.links.sent") } }
        }
        .navigationTitle("Friend Links").navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement: .cancellationAction) { Button("Close", systemImage: "xmark") { dismiss() }.labelStyle(.iconOnly).tint(.primary).disabled(store.busy) }
        }
        .interactiveDismissDisabled(store.busy)
        .onChange(of: store.busy) { _, busy in
            if requesting && !busy && store.error == nil { clearPreview(); input = "" }
        }
        .onChange(of: sessionStore.userID) { _, _ in clearPrivate(); dismiss() }
        .onChange(of: scenePhase) { _, phase in if phase == .background { clearPrivate() } }
        .onDisappear { clearPrivate() }
        .sheet(isPresented: $scanner) {
            NavigationStack {
                PartyScanner { payload in
                    scanner = false
                    guard friendLinkToken(from: payload) != nil else { error = "This is not a Renfo friend link."; return }
                    input = payload
                    // Scan fills the link field; preview remains explicit.
                } unavailable: { scanner = false; error = "Camera unavailable. Paste a friend link instead." }
                .navigationTitle("Scan Friend Link").navigationBarTitleDisplayMode(.inline)
                .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Close", systemImage: "xmark") { scanner = false }.labelStyle(.iconOnly).tint(.primary) } }
            }
        }
    }

    private func clearPreview() {
        previewExpiry?.cancel(); previewExpiry = nil; candidate = nil; previewToken = nil; previewDeadline = nil
    }
    private func clearIssued() {
        issuedExpiry?.cancel(); issuedExpiry = nil; url = nil; issuedDeadline = nil
    }
    private func clearPrivate() {
        generation = UUID(); work?.cancel(); work = nil; working = false; clearIssued(); clearPreview(); input = ""; scanner = false; error = nil; notice = nil
    }
    private func duration(_ response: FriendResponse, started: ContinuousClock.Instant) throws -> Duration {
        guard let end = MeetupService.date(response.expiresAt), let now = MeetupService.date(response.serverNow) else { throw APIError.invalidResponse }
        let seconds = end.timeIntervalSince(now)
        guard seconds > 0 && seconds <= 600 else { throw APIError.invalidResponse }
        let remaining = Duration.seconds(seconds) - started.duration(to: clock.now)
        guard remaining > .zero else { throw APIError.invalidResponse }
        return remaining
    }
    private func run(_ command: FriendCommand, apply: @escaping (FriendResponse, ContinuousClock.Instant) throws -> Void) {
        guard available, let owner = store.owner else { return }
        let expected = generation, started = clock.now
        working = true; error = nil; notice = nil
        work = Task { @MainActor in
            defer { if generation == expected { working = false; work = nil } }
            do {
                let response = try await FriendsService.execute(command, owner: owner)
                guard !Task.isCancelled, generation == expected, store.owner == owner, sessionStore.userID == owner else { return }
                try apply(response, started)
            } catch {
                guard !Task.isCancelled, generation == expected, store.owner == owner, sessionStore.userID == owner else { return }
                self.error = error.localizedDescription
            }
        }
    }
    private func issue() {
        clearIssued()
        guard let token = partyInviteToken(), let link = URL(string: "https://web.renfo.app/#friend=\(token)") else {
            error = "Could not generate a link. Try again."; return
        }
        run(FriendCommand(op: "issue_link", linkToken: token)) { response, started in
            let remaining = try duration(response, started: started)
            url = link; issuedDeadline = clock.now.advanced(by: remaining)
            issuedExpiry = Task { @MainActor in
                try? await Task.sleep(for: remaining)
                if !Task.isCancelled { clearIssued(); notice = "Friend link expired." }
            }
        }
    }
    private func revoke() {
        clearIssued()
        run(FriendCommand(op: "revoke_link")) { response, _ in
            guard response.revoked == true else { throw APIError.invalidResponse }
            notice = "Friend link revoked."
        }
    }
    private func preview() {
        clearPreview()
        guard let token = friendLinkToken(from: input) else { return }
        run(FriendCommand(op: "preview_link", linkToken: token)) { response, started in
            guard let person = response.candidate, person.status != .blocked,
                  UUID(uuidString: person.id) != nil, person.id.lowercased() != store.owner?.lowercased(),
                  !person.username.contains("@") else { throw APIError.invalidResponse }
            let remaining = try duration(response, started: started)
            candidate = person; previewToken = token; previewDeadline = clock.now.advanced(by: remaining)
            previewExpiry = Task { @MainActor in
                try? await Task.sleep(for: remaining)
                if !Task.isCancelled { clearPreview(); error = "Friend link expired. Ask for a new link." }
            }
        }
    }
    private func requestScanner() {
        guard DataScannerViewController.isSupported else { error = "QR scanning is unavailable. Paste the link instead."; return }
        let expected = generation
        Task { @MainActor in
            let allowed: Bool
            switch AVCaptureDevice.authorizationStatus(for: .video) {
            case .authorized: allowed = true
            case .notDetermined: allowed = await AVCaptureDevice.requestAccess(for: .video)
            default: allowed = false
            }
            guard generation == expected, sessionStore.userID == store.owner else { return }
            if allowed && DataScannerViewController.isAvailable { scanner = true; error = nil }
            else { error = "Camera access unavailable. Paste the link instead." }
        }
    }
}

// Account owns the preference for the current signed-in owner. A navigation
// appearance does not erase a previously confirmed value or restart its write.
@MainActor
final class FriendDiscoveryStore: ObservableObject {
    @Published private(set) var owner: String?
    @Published private(set) var preference: Bool?
    @Published private(set) var error: String?
    @Published private(set) var pending: Bool?
    @Published private(set) var busy = false
    private var generation = UUID()
    private var work: Task<Void, Never>?

    func reset(_ next: String? = nil) {
        generation = UUID(); work?.cancel(); work = nil
        owner = next; preference = nil; pending = nil; error = nil; busy = false
    }

    func load(_ next: String?, refresh: Bool = false) async {
        guard !Task.isCancelled else { return }
        if owner != next { reset(next) }
        guard next != nil else { return }
        if let work { await work.value; return }
        guard pending == nil, refresh || (preference == nil && error == nil) else { return }
        request(FriendCommand(op: "discoverability"))
        await work?.value
    }

    func save(_ value: Bool) {
        guard !busy, preference != nil, preference != value, error == nil else { return }
        pending = value
        request(FriendCommand(op: "set_discoverability", discoverable: value))
    }

    func retry() {
        guard !busy else { return }
        if let pending { request(FriendCommand(op: "set_discoverability", discoverable: pending)) }
        else { request(FriendCommand(op: "discoverability")) }
    }

    private func request(_ command: FriendCommand) {
        guard !busy, let owner else { return }
        let expected = generation
        busy = true; error = nil
        work = Task { [weak self] in
            guard let self, !Task.isCancelled, generation == expected, self.owner == owner else { return }
            do {
                let result = try await FriendsService.execute(command, owner: owner)
                guard !Task.isCancelled, generation == expected, self.owner == owner else { return }
                guard let confirmed = result.discoverable,
                      command.discoverable == nil || command.discoverable == confirmed else { throw APIError.invalidResponse }
                preference = confirmed; pending = nil
            } catch {
                guard !Task.isCancelled, generation == expected, self.owner == owner else { return }
                if let apiError = error as? APIError {
                    switch apiError {
                    case .http(401, _), .http(403, _), .missingAuthToken:
                        preference = nil; pending = nil
                    default: break
                    }
                }
                self.error = error.localizedDescription
            }
            if generation == expected { busy = false; work = nil }
        }
    }
}

struct FriendDetailView: View {
    @EnvironmentObject private var sessionStore: SessionStore
    @ObservedObject var store: FriendsScreenStore
    let id: String
    var locationStore:PeopleStore? = nil
    var locateOnMap:((String)->Void)? = nil
    @Environment(\.dismiss) private var dismiss
    @State private var confirmation: String?

    init(store: FriendsScreenStore, id: String, locationStore: PeopleStore? = nil, locateOnMap: ((String) -> Void)? = nil) {
        self.store = store
        self.id = id
        self.locationStore = locationStore
        self.locateOnMap = locateOnMap
    }

    private var person: FriendPerson? { sessionStore.userID != nil && store.owner==sessionStore.userID ? store.person(id) : nil }

    var body: some View {
        List {
            if let person {
                Section {
                    VStack(spacing: 12) {
                        PersonPortrait(name: person.username, url: person.photoURL, size: 96)
                        ViewThatFits(in:.horizontal) {
                            HStack(spacing:6) {
                                Text(person.username).font(.title2.weight(.semibold)).multilineTextAlignment(.center)
                                if person.status == .friend, let badge=person.guildBadge { GuildBadgeView(badge:badge) }
                            }
                            VStack(spacing:6) {
                                Text(person.username).font(.title2.weight(.semibold)).multilineTextAlignment(.center)
                                if person.status == .friend, let badge=person.guildBadge { GuildBadgeView(badge:badge) }
                            }
                        }
                        if person.status == .friend, let badge=person.guildBadge {
                            Text(badge.tag).font(.subheadline).foregroundStyle(.secondary).accessibilityHidden(true)
                        }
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
                    if let owner=sessionStore.userID {
                        Section {
                            NavigationLink("Faire Profile") {FriendSocialProfileView(owner:owner,target:id,friends:store)}
                                .accessibilityIdentifier("friends.faire-profile")
                            NavigationLink { MessageConversationView(owner:owner,target:.init(kind:.friend,targetId:person.id,title:person.username)) } label: {
                                Label("Message",systemImage:"message")
                            }.accessibilityIdentifier("messages.friend.open")
                        }
                    }
                    if let badge=person.guildBadge, let owner=sessionStore.userID { Section { GuildReportButton(guildId:nil,kind:"badge",targetId:person.id,owner:owner,targetLabel:"Guild Badge",observedTag:badge.tag).id(badge.tag) } }
                    if let locationStore {
                        FriendLocationActions(people:locationStore,id:id,locateOnMap:locateOnMap,showSummary:true)
                    } else {
                        Section { Text("Friendship does not share your location. You can invite an accepted friend into a private party separately.").font(.footnote).foregroundStyle(.secondary) }
                    }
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
                    .labelStyle(.iconOnly).tint(.primary)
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
