import SwiftUI

struct BulkSubmissionReviewView: View {
    @ObservedObject var store: MySubmissionsStore
    let selectedIDs: Set<String>
    let userID: String
    let name: (FestivalSubmission) -> String
    @EnvironmentObject private var sessionStore: SessionStore
    @Environment(\.dismiss) private var dismiss
    @State private var notes = ""
    @FocusState private var notesFocused: Bool
    @State private var preparationError: String?
    @State private var showConfirmation = false
    @State private var submitted = false
    private var selected: [FestivalSubmission] { store.items.filter { selectedIDs.contains($0.id) } }
    private var canReview: Bool { sessionStore.userID == userID && ["editor", "admin"].contains(sessionStore.userRole ?? "") && !store.reviewAccessDenied }
    var body: some View {
        NavigationStack {
            List {
                if submitted {
                    Section {
                        LabeledContent("Approved", value: String(store.bulkOutcomes.filter { $0.state == .approved }.count))
                        LabeledContent("Needs Attention", value: String(store.bulkOutcomes.filter { $0.state != .approved }.count))
                        if store.isReviewing { ProgressView("Processed \(store.bulkProgress) of \(store.bulkTotal)…") }
                        if store.isLoading { ProgressView("Refreshing queue…") }
                        if let error = store.bulkError { Text(error).foregroundStyle(.secondary) }
                        if store.needsReviewRefresh {
                            Text("Refresh to verify current statuses before another approval.").foregroundStyle(.secondary)
                            Button("Refresh Queue") { Task { await store.load(userID: userID) } }.disabled(store.isReviewing || store.isLoading)
                        }
                        if let error = store.error { Text(error).foregroundStyle(.red) }
                    } header: { Text("Approval Results") }
                    ForEach(store.bulkOutcomes) { outcome in
                        Section {
                            Text(name(outcome.submission)).font(.headline)
                            Label(outcome.title, systemImage: outcome.state == .approved ? "checkmark.circle" : "exclamationmark.circle")
                                .foregroundStyle(outcome.state == .approved ? Color.green : Color.orange)
                            if let message = outcome.message { Text(message).foregroundStyle(.secondary).textSelection(.enabled) }
                            if let current = store.items.first(where: { $0.id == outcome.id }) {
                                SubmissionStatusRow(title: "Current Status", status: current.status)
                                    .alignmentGuide(.listRowSeparatorLeading) { _ in 0 }
                            }
                        }
                    }
                } else {
                    Section {
                        Text("Review the selected proposals before publishing. Approval applies their listing, schedule, and image changes immediately.").foregroundStyle(.secondary)
                        ForEach(selected) { submission in
                            NavigationLink {
                                FestivalSubmissionDetailView(submission: submission, festivalName: name(submission), userID: userID, store: store, allowsReview: false)
                            } label: {
                                VStack(alignment: .leading, spacing: 4) {
                                    Text(name(submission))
                                    Text(submission.kind.title).font(.caption).foregroundStyle(.secondary)
                                }
                            }
                            .alignmentGuide(.listRowSeparatorLeading) { _ in 0 }
                        }
                    } header: { Text("\(selectedIDs.count) Selected") }
                    Section {
                        TextField("Optional notes for all selected proposals", text: $notes, axis: .vertical).lineLimit(3...6)
                            .focused($notesFocused).accessibilityLabel("Reviewer notes")
                    } header: { Text("Reviewer Notes") } footer: {
                        if notes.utf16.count > 2000 { Text("Keep notes to 2,000 characters or fewer.").foregroundStyle(.red) }
                    }
                    Section {
                        if store.isPreparingBulk { ProgressView("Checking published comparisons…") }
                        else if let error = preparationError {
                            Text(error).foregroundStyle(.orange)
                            Button("Retry Checks") { Task { await prepare() } }
                        } else if store.bulkReady(selectedIDs) {
                            Label("Published comparisons checked", systemImage: "checkmark.circle").foregroundStyle(.secondary)
                        } else {
                            Text("The queue changed. Check the selected proposals again.").foregroundStyle(.secondary)
                            Button("Check Again") { Task { await prepare() } }
                        }
                        Button("Approve & Publish \(selectedIDs.count)") { showConfirmation = true }
                            .disabled(!canReview || !store.bulkReady(selectedIDs) || notes.utf16.count > 2000)
                    }
                }
            }
            .navigationTitle(submitted ? "Approval Results" : "Review Selected")
            .navigationBarTitleDisplayMode(.inline)
            .scrollDismissesKeyboard(.interactively)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) { Button(submitted ? "Done" : "Cancel") { dismiss() }.disabled(store.isReviewing) }
            }
            .task { await prepare() }
            .onChange(of: sessionStore.userID) { _, id in if id != userID { dismiss() } }
            .onChange(of: sessionStore.userRole) { _, _ in if !canReview { store.clear(); dismiss() } }
            .alert("Approve & Publish?", isPresented: $showConfirmation) {
                Button("Publish \(selectedIDs.count) Proposals") { Task { await approve() } }
                Button("Cancel", role: .cancel) {}
            } message: { Text("This publishes the changes from \(selectedIDs.count) selected proposals immediately.") }
            .interactiveDismissDisabled(store.isReviewing)
        }
        .safeAreaBar(edge: .bottom, spacing: 0) {
            if notesFocused {
                HStack { Spacer(); Button("Done") { notesFocused = false }.accessibilityIdentifier("bulk.keyboard-done").frame(minWidth: 44, minHeight: 44) }.padding(.horizontal)
            }
        }
    }
    private func prepare() async {
        guard canReview, !submitted else { return }
        preparationError = nil
        do { try await store.prepareBulk(selectedIDs, userID: userID) }
        catch { if !Task.isCancelled { preparationError = error.localizedDescription } }
    }
    private func approve() async {
        guard canReview, !submitted, store.bulkReady(selectedIDs) else { return }
        notesFocused = false
        submitted = true
        do {
            try await store.approveBulk(selectedIDs, notes: notes.trimmingCharacters(in: .whitespacesAndNewlines), userID: userID)
            guard canReview else { return }
            await store.load(userID: userID)
        } catch {
            submitted = false; preparationError = error.localizedDescription
        }
    }
}
