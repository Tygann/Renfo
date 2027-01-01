import SwiftUI

struct MySubmissionsView: View {
    @EnvironmentObject private var sessionStore: SessionStore
    @EnvironmentObject private var dataManager: DataManager
    @Environment(\.dynamicTypeSize) private var typeSize
    @Environment(\.scenePhase) private var scenePhase
    @StateObject private var store: MySubmissionsStore
    let reviewer: Bool
    init(reviewer: Bool = false) {
        self.reviewer = reviewer
        _store = StateObject(wrappedValue: MySubmissionsStore(reviewer: reviewer, pendingCountStore: reviewer ? .shared : nil))
        _filter = State(initialValue: reviewer ? "pending" : "all")
    }
    @State private var filter = "all"
    @State private var showSignIn = false
    @State private var queueFilter = ReviewQueueFilter()
    @State private var selection: Set<String> = []
    @State private var editMode: EditMode = .inactive
    @State private var showBulk = false
    private var selecting: Bool { reviewer && editMode.isEditing }
    private var busy: Bool { store.isReviewing || store.isPreparingBulk }
    private var ownerMatches:Bool {
        sessionStore.userID != nil && store.owner==sessionStore.userID && scenePhase != .background
    }
    private var ownedItems:[FestivalSubmission] {ownerMatches ? store.items:[]}
    private var loadedForOwner:Bool {ownerMatches && store.hasLoaded}
    private var scoped: [FestivalSubmission] { reviewer ? queueFilter.scoped(ownedItems) : ownedItems }
    private var sources: [ReviewQueueFilter.Source] { ReviewQueueFilter.sources(ownedItems) }

    private var visible: [FestivalSubmission] {
        reviewer ? queueFilter.visible(ownedItems, status: selecting ? "pending" : filter, name: name) : ownedItems.filter { filter == "all" || $0.status == filter }
    }
    private var eligibleIDs: Set<String> { Set(visible.filter { $0.status == "pending" }.map(\.id)) }
    var body: some View {
        List(selection: selecting ? $selection : nil) {
            if let userID = sessionStore.userID, !reviewer || canReview {
                Section {
                    Picker("Status", selection: $filter) {
                        ForEach(["all", "pending", "approved", "rejected", "withdrawn"], id: \.self) { status in
                            let count = scoped.filter { status == "all" || $0.status == status }.count
                            Text(reviewer && loadedForOwner ? "\(status.capitalized) (\(count))" : status.capitalized).tag(status)
                        }
                    }.accessibilityIdentifier("submission.status-filter").disabled(selecting || busy)
                    if reviewer {
                        Picker("Type", selection: $queueFilter.type) {
                            Text("All").tag("all")
                            Text("Festival Edits").tag("edit")
                            Text("New Festivals").tag("create")
                            Text("Schedules").tag("schedule")
                        }
                        Picker("Submitted By", selection: $queueFilter.source) {
                            Text("All").tag("all")
                            ForEach(sources) { Text($0.name).tag($0.id) }
                        }
                        if selecting {
                            Button(selection == eligibleIDs ? "Deselect All" : "Select All Matching") {
                                selection = selection == eligibleIDs ? [] : eligibleIDs
                            }.disabled(eligibleIDs.isEmpty || busy)
                        }
                    }
                } footer: {
                    if reviewer && loadedForOwner { Text("\(scoped.filter { $0.status == "pending" }.count) pending · \(visible.count) matching submissions") }
                }
                .disabled(busy)
                if ownerMatches,let error=store.error {
                    Section {
                        Text(error).foregroundStyle(.secondary)
                        Button("Retry") { Task { await store.load(userID: userID) } }
                    }
                }
                if !loadedForOwner && (!ownerMatches || store.error == nil) {
                    ProgressView("Loading submissions…")
                } else if loadedForOwner && visible.isEmpty && store.error == nil {
                    ContentUnavailableView(reviewer ? "No Matching Submissions" : filter == "all" ? "No Submissions Yet" : "No \(filter.capitalized) Submissions",
                        systemImage: "tray", description: Text(reviewer ? "Try another status, type, contributor, or search." : "Festival and schedule suggestions you submit will appear here."))
                }
                ForEach(visible) { submission in
                    NavigationLink {
                        FestivalSubmissionDetailView(submission: submission, festivalName: name(submission),
                            userID: userID, store: store)
                    } label: {
                        VStack(alignment: .leading, spacing: 6) {
                            Text(name(submission)).font(.headline)
                            let layout = typeSize.isAccessibilitySize
                                ? AnyLayout(VStackLayout(alignment: .leading, spacing: 6)) : AnyLayout(HStackLayout())
                            layout {
                                Text(submission.kind.title).foregroundStyle(.secondary)
                                SubmissionStatusLabel(status: submission.status)
                                    .frame(maxWidth: .infinity, alignment: typeSize.isAccessibilitySize ? .leading : .trailing)
                            }.font(.subheadline)
                            if reviewer, let submitter = submission.submitter { Text("By \(submitter)").font(.caption).foregroundStyle(.secondary) }
                            if let date = submission.createdDate {
                                Text(date, format: .dateTime.month(.abbreviated).day().year()).font(.caption).foregroundStyle(.secondary)
                            }
                        }.padding(.vertical, 4)
                    }
                    .tag(submission.id)
                    .alignmentGuide(.listRowSeparatorLeading) { _ in 0 }
                }
            } else {
                ContentUnavailableView(reviewer ? "Reviewer Access Required" : "Sign In to View Submissions", systemImage: "person.crop.circle",
                    description: Text(reviewer ? "Sign in with an editor or administrator account to review proposals." : "Track your festival and schedule suggestions and read reviewer feedback."))
                if !sessionStore.isSignedIn { Button("Sign In") { showSignIn = true } }
            }
        }
        .environment(\.editMode, $editMode)
        .modifier(ReviewQueueSearch(enabled: reviewer, text: $queueFilter.search))
        .toolbar {
            if reviewer && canReview {
                ToolbarItem(placement: .primaryAction) {
                    Button(selecting ? "Done" : "Select") {
                        selection = []
                        if selecting { editMode = .inactive }
                        else { filter = "pending"; editMode = .active }
                    }.disabled(busy || store.isLoading || store.needsReviewRefresh || store.reviewAccessDenied || (!selecting && eligibleIDs.isEmpty))
                }
                ToolbarItem(placement: .primaryAction) {
                    Menu {
                        Picker("Sort", selection: $queueFilter.order) {
                            ForEach(ReviewQueueFilter.Order.allCases) { Text($0.title).tag($0) }
                        }
                        Button("Refresh", systemImage: "arrow.clockwise") {
                            if let id = sessionStore.userID { Task { await store.load(userID: id) } }
                        }
                    } label: { Label("Review Options", systemImage: "ellipsis") }
                    .disabled(busy)
                }
            }
        }
        .safeAreaInset(edge: .bottom) {
            if selecting {
                Button("Review & Approve (\(selection.count))") { showBulk = true }
                    .buttonStyle(.borderedProminent)
                    .disabled(selection.isEmpty || busy || store.isLoading || store.needsReviewRefresh || store.reviewAccessDenied)
                    .frame(maxWidth: .infinity).padding().background(.bar)
            }
        }
        .sheet(isPresented: $showBulk, onDismiss: { store.cancelBulkPreparation(); selection = []; editMode = .inactive }) {
            if let id = sessionStore.userID {
                BulkSubmissionReviewView(store: store, selectedIDs: selection, userID: id, name: name)
            }
        }
        .onChange(of: queueFilter) { _, _ in selection = [] }
        .onChange(of: filter) { _, _ in selection = [] }
        .onChange(of: store.items.map { "\($0.id):\($0.status)" }) { _, _ in
            if !showBulk { selection.formIntersection(eligibleIDs) }
            if queueFilter.source != "all" && !sources.contains(where: { $0.id == queueFilter.source }) { queueFilter.source = "all" }
        }
        .navigationTitle(reviewer ? "Review Submissions" : "My Submissions")
        .navigationBarTitleDisplayMode(.inline)
        .refreshable { if let id = sessionStore.userID, !reviewer || canReview { await store.load(userID: id) } }
        .task(id: sessionStore.userID) {
            if let id=sessionStore.userID,!reviewer || canReview {await store.load(userID:id)}
            else {store.clear()}
        }
        .onChange(of: sessionStore.userID) { _, next in
            if store.owner != next {store.clear()}
            selection=[];editMode = .inactive;showBulk=false
        }
        .onChange(of: sessionStore.userRole) { _, _ in
            guard reviewer else { return }
            if !canReview { store.clear(); selection = []; editMode = .inactive; showBulk = false }
            else if let id = sessionStore.userID { Task { await store.load(userID: id) } }
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .background {
                store.clear();selection=[];editMode = .inactive;showBulk=false
            } else if phase == .active,let id=sessionStore.userID,!reviewer || canReview {
                Task {await store.load(userID:id)}
            }
        }
        .sheet(isPresented: $showSignIn) { AccountNavigationStack { AccountView() } }
    }
    private var canReview: Bool { ["editor", "admin"].contains(sessionStore.userRole ?? "") }
    private func name(_ submission: FestivalSubmission) -> String {
        if submission.kind == .create, let value = submission.changes["name"]?.nonemptyString { return value }
        if let name = submission.festivalName { return name }
        if let festival = dataManager.festivals.first(where: { $0.id == submission.festivalID }) { return festival.name }
        return submission.festivalID.map { "Festival \($0)" } ?? "Proposed Festival"
    }
}

struct SubmissionStatusRow: View {
    let title: String
    let status: String
    @Environment(\.dynamicTypeSize) private var typeSize
    var body: some View {
        let layout = typeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(alignment: .leading, spacing: 8)) : AnyLayout(HStackLayout())
        layout {
            Text(title).foregroundStyle(.secondary)
            SubmissionStatusLabel(status: status)
                .frame(maxWidth: .infinity, alignment: typeSize.isAccessibilitySize ? .leading : .trailing)
        }
        .accessibilityElement(children: .combine)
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

private struct ReviewQueueSearch: ViewModifier {
    let enabled: Bool
    @Binding var text: String
    @ViewBuilder func body(content: Content) -> some View {
        if enabled { content.searchable(text: $text, prompt: "Search festivals") }
        else { content }
    }
}
