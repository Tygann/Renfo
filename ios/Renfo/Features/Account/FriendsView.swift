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

struct FriendsView: View {
    @EnvironmentObject private var sessionStore: SessionStore
    @State private var people: [FriendPerson]?
    @State private var blocked: [FriendPerson] = []
    @State private var candidate: FriendPerson?
    @State private var query = ""
    @State private var busy = false
    @State private var error: String?
    @State private var notice: String?
    @State private var retry: FriendCommand?
    @State private var work: Task<Void, Never>?
    @State private var generation = UUID()
    @Environment(\.scenePhase) private var scenePhase
    @FocusState private var searchFocus: Bool

    var body: some View {
        List {
            if sessionStore.userID == nil {
                Section { ContentUnavailableView("Sign in to use Friends", systemImage: "person.2", description: Text("Open your Renfo account to sign in. Adding a friend never shares your location.")) }
            } else {
                Section { TextField("Username", text: $query).textContentType(.nickname).textInputAutocapitalization(.never).autocorrectionDisabled().focused($searchFocus)
                        .disabled(busy || retry?.requestId != nil)
                        .accessibilityIdentifier("friends.username").onSubmit(search)
                    Button("Search", action: search).disabled(query.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty || busy || retry?.requestId != nil)
                        .accessibilityIdentifier("friends.search")
                } footer: { Text("Enter an exact Renfo username. Friendship does not share your location.") }
                if let candidate { Section("Search Result") { personRow(candidate) } }
                if let error { Section { Text(error).foregroundStyle(.secondary)
                    if let retry { Button("Retry") { start(retry) }.accessibilityIdentifier("friends.retry").disabled(busy) }
                    Button("Refresh") { start(FriendCommand(op: "list")) }.disabled(busy)
                } }
                if let notice { Section { Label(notice, systemImage: "checkmark.circle").accessibilityIdentifier("friends.notice") } }
                if let people {
                    peopleSection("Friends", people.filter { $0.status == .friend }, empty: "No friends yet.")
                    peopleSection("Incoming Requests", people.filter { $0.status == .incoming }, empty: "No requests.")
                    peopleSection("Sent Requests", people.filter { $0.status == .outgoing }, empty: "No requests.")
                    if !blocked.isEmpty { peopleSection("Blocked", blocked, empty: "Nobody blocked.") }
                } else if error == nil { Section { ProgressView("Loading Friends…") } }
            }
        }
        .navigationTitle("Friends")
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { await perform(FriendCommand(op: "list")) }
        .task(id: sessionStore.userID) { reset(); await perform(FriendCommand(op: "list")) }
        .onChange(of: query) { _, _ in candidate = nil }
        .onChange(of: scenePhase) { _, phase in
            if phase != .active { reset() } else if people == nil { start(FriendCommand(op: "list")) }
        }
        .onDisappear { reset() }
    }
    private func peopleSection(_ title: String, _ entries: [FriendPerson], empty: String) -> some View {
        Section(title) {
            if entries.isEmpty { Text(empty).foregroundStyle(.secondary) }
            ForEach(entries) { personRow($0) }
        }
    }
    private func personRow(_ person: FriendPerson) -> some View {
        VStack(alignment: .leading, spacing: 8) {
            HStack(spacing: 12) {
                AsyncImage(url: person.photoURL) { phase in
                    if let image = phase.image { image.resizable().scaledToFill() }
                    else { ZStack { Circle().fill(.secondary.opacity(0.16)); Text(String(person.username.prefix(1)).uppercased()).font(.headline) } }
                }.frame(width: 40, height: 40).clipShape(Circle()).accessibilityHidden(true)
                Text(person.username).font(.body)
            }
            HStack {
                switch person.status {
                case .none: action("Add Friend", "request", person)
                case .incoming: action("Accept", "accept", person); action("Decline", "decline", person)
                case .outgoing: action("Cancel Request", "cancel", person)
                case .friend: action("Remove", "remove", person)
                case .blocked: action("Unblock", "unblock", person)
                }
                if person.status != .blocked { action("Block", "block", person) }
            }.buttonStyle(.bordered).disabled(busy || retry?.requestId != nil)
        }.padding(.vertical, 4)
    }
    private func action(_ title: String, _ op: String, _ person: FriendPerson) -> some View {
        Button(title, role: ["block", "remove", "decline"].contains(op) ? .destructive : nil) {
            let byUsername = op == "request" || (op == "block" && person.status == .none)
            start(FriendCommand(op: op, username: byUsername ? person.username : nil, targetId: person.id, requestId: UUID()))
        }.accessibilityLabel("\(title) \(person.username)").accessibilityIdentifier("friends.\(op).\(person.id)")
    }
    private func search() {
        guard !busy, retry?.requestId == nil else { return }
        let name = query.trimmingCharacters(in: .whitespacesAndNewlines)
        guard !name.isEmpty else { return }
        searchFocus = false; candidate = nil
        start(FriendCommand(op: "lookup", username: name))
    }
    private func reset() {
        generation = UUID(); work?.cancel(); work = nil; busy = false
        people = nil; blocked = []; candidate = nil; query = ""; error = nil; notice = nil; retry = nil
    }
    private func start(_ command: FriendCommand) {
        guard !busy, work == nil else { return }
        let expected = generation
        work = Task { await perform(command); if generation == expected { work = nil } }
    }
    private func perform(_ command: FriendCommand) async {
        guard !busy, let owner = sessionStore.userID, scenePhase == .active else { return }
        let expected = generation
        busy = true; error = nil; notice = nil
        defer { if generation == expected { busy = false } }
        do {
            let result = try await FriendsService.execute(command, owner: owner)
            guard !Task.isCancelled, generation == expected, sessionStore.userID == owner else { return }
            if command.op == "lookup" {
                guard let found = result.candidate else { throw APIError.invalidResponse }
                candidate = found
            } else {
                guard let list = result.people, let blockedList = result.blocked else { throw APIError.invalidResponse }
                people = list; blocked = blockedList; candidate = nil
            }
            retry = nil
            if command.requestId != nil { notice = "Friends updated." }
        } catch {
            guard !Task.isCancelled, generation == expected, sessionStore.userID == owner else { return }
            self.error = error.localizedDescription; retry = command; candidate = nil
        }
    }
}
