import SwiftUI

struct GuildReportCommand: Encodable, Sendable {
    var op = "report"
    let guildId: String?
    let kind: String
    let targetId: String
    let requestId: UUID
    let reason: String
    var observedTag: String? = nil
}
private struct GuildReportResponse: Decodable { let ok: Bool; let id: String }
struct GuildReportButton: View {
    let guildId: String?
    let kind: String
    let targetId: String
    let owner: String
    var targetLabel: String? = nil
    var observedTag: String? = nil
    @EnvironmentObject private var sessionStore: SessionStore
    @State private var opened = false
    @State private var busy = false
    @State private var done = false
    @State private var reason = "harassment"
    @State private var pending: GuildReportCommand?
    @State private var error: String?
    var body: some View {
        if sessionStore.userID == owner {
            if done { Label("Report submitted for review", systemImage: "checkmark").foregroundStyle(.secondary) }
            else {
                Button("Report \(targetLabel ?? kind.capitalized)", systemImage: "flag") { opened = true }
                    .accessibilityIdentifier("guild.report.\(kind).\(targetId)")
                    .sheet(isPresented: $opened) {
                        NavigationStack {
                            Form {
                                Picker("Reason", selection: $reason) {
                                    Text("Harassment or threats").tag("harassment")
                                    Text("Objectionable content").tag("objectionable")
                                    Text("Spam").tag("spam")
                                    Text("Other").tag("other")
                                }.disabled(busy || pending != nil)
                                Text("Reports are private.")
                                Link("Contact Support", destination: URL(string: "mailto:support@renfo.app")!)
                                if let error { Text(error).foregroundStyle(.red) }
                                if busy { ProgressView("Sending Report") }
                                Button(pending == nil ? "Submit Report" : "Retry Report") { Task { await send() } }.disabled(busy)
                            }
                            .navigationTitle("Report \(kind.capitalized)")
                            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Cancel") { opened = false }.disabled(busy) } }
                            .interactiveDismissDisabled(busy)
                        }
                    }
            }
        }
    }
    @MainActor private func send() async {
        guard !busy, sessionStore.userID == owner else { return }
        let command = pending ?? GuildReportCommand(op:kind == "badge" ? "report_badge":"report",guildId: guildId, kind: kind, targetId: targetId, requestId: UUID(), reason: reason,observedTag:observedTag)
        pending = command; busy = true; error = nil
        defer { busy = false }
        do {
            guard let session = await AuthService.shared.currentSession(), !session.isExpired,
                  session.user.id.uuidString.caseInsensitiveCompare(owner) == .orderedSame else { throw APIError.missingAuthToken }
            let result = try await APIClient.shared.request(
                url: RenfoAPIConfig.apiBaseURL.appending(path: "api/guild-report"), method: "POST",
                headers: ["Authorization": "Bearer \(session.accessToken)", "Cache-Control": "no-store"],
                body: JSONEncoder().encode(command), timeoutInterval: 10, cachePolicy: .reloadIgnoringLocalCacheData)
            let response = try APIClient.shared.decode(GuildReportResponse.self, from: result)
            guard sessionStore.userID == owner, response.ok, UUID(uuidString: response.id) != nil else { throw APIError.invalidResponse }
            done = true; opened = false
        } catch {
            if sessionStore.userID == owner { self.error = (error as? APIError)?.errorDescription ?? "Report couldn't be confirmed. Try again." }
        }
    }
}
