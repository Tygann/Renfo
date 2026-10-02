import SwiftUI

struct MySubmissionsView: View {
    @EnvironmentObject private var sessionStore: SessionStore
    @EnvironmentObject private var dataManager: DataManager
    @Environment(\.scenePhase) private var scenePhase
    @StateObject private var store = MySubmissionsStore()
    @State private var filter = "all"
    @State private var showSignIn = false

    private var visible: [FestivalSubmission] { store.items.filter { filter == "all" || $0.status == filter } }
    var body: some View {
        List {
            if let userID = sessionStore.userID {
                Section {
                    Picker("Status", selection: $filter) {
                        Text("All").tag("all")
                        Text("Pending").tag("pending")
                        Text("Approved").tag("approved")
                        Text("Rejected").tag("rejected")
                        Text("Withdrawn").tag("withdrawn")
                    }
                }
                if let error = store.error {
                    Section {
                        Text(error).foregroundStyle(.secondary)
                        Button("Retry") { Task { await store.load(userID: userID) } }
                    }
                }
                if store.isLoading && store.items.isEmpty {
                    ProgressView("Loading submissions…")
                } else if visible.isEmpty && store.error == nil {
                    ContentUnavailableView(filter == "all" ? "No Submissions Yet" : "No \(filter.capitalized) Submissions",
                        systemImage: "tray", description: Text("Festival and schedule suggestions you submit will appear here."))
                }
                ForEach(visible) { submission in
                    NavigationLink {
                        FestivalSubmissionDetailView(submission: submission, festivalName: name(submission),
                            userID: userID, store: store)
                    } label: {
                        VStack(alignment: .leading, spacing: 6) {
                            Text(name(submission)).font(.headline)
                            HStack {
                                Text(submission.kind.title).foregroundStyle(.secondary)
                                Spacer()
                                SubmissionStatusLabel(status: submission.status)
                            }.font(.subheadline)
                            if let date = submission.createdDate {
                                Text(date, format: .dateTime.month(.abbreviated).day().year()).font(.caption).foregroundStyle(.secondary)
                            }
                        }.padding(.vertical, 4)
                    }
                    .alignmentGuide(.listRowSeparatorLeading) { _ in 0 }
                }
            } else {
                ContentUnavailableView("Sign In to View Submissions", systemImage: "person.crop.circle",
                    description: Text("Track your festival and schedule suggestions and read reviewer feedback."))
                Button("Sign In") { showSignIn = true }
            }
        }
        .navigationTitle("My Submissions")
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { if let id = sessionStore.userID { await store.load(userID: id) } }
        .task(id: sessionStore.userID) {
            store.clear()
            if let id = sessionStore.userID { await store.load(userID: id) }
        }
        .onChange(of: sessionStore.userID) { _, _ in store.clear() }
        .onChange(of: scenePhase) { _, phase in
            if phase == .active, let id = sessionStore.userID { Task { await store.load(userID: id) } }
        }
        .sheet(isPresented: $showSignIn) { NavigationStack { AccountView() } }
    }
    private func name(_ submission: FestivalSubmission) -> String {
        if submission.kind == .create, let value = submission.changes["name"]?.nonemptyString { return value }
        if let name = submission.festivalName { return name }
        if let festival = dataManager.festivals.first(where: { $0.id == submission.festivalID }) { return festival.name }
        return submission.festivalID.map { "Festival \($0)" } ?? "Proposed Festival"
    }
}

struct SubmissionStatusLabel: View {
    let status: String
    private var color: Color {
        switch status { case "approved": return .green; case "rejected": return .red; case "pending": return .orange; default: return .secondary }
    }
    private var symbol: String {
        switch status { case "approved": return "checkmark.circle"; case "rejected": return "xmark.circle"; case "pending": return "clock"; default: return "minus.circle" }
    }
    var body: some View { Label(status.capitalized, systemImage: symbol).foregroundStyle(color) }
}
