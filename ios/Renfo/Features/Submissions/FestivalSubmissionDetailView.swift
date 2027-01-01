import SwiftUI

struct FestivalSubmissionDetailView: View {
    let submission: FestivalSubmission
    let festivalName: String
    let userID: String
    @ObservedObject var store: MySubmissionsStore
    var allowsReview = true
    @Environment(\.dismiss) private var dismiss
    @Environment(\.scenePhase) private var scenePhase
    @EnvironmentObject private var sessionStore: SessionStore
    @State private var comparison: SubmissionComparison?
    @State private var comparisonError: String?
    @State private var comparisonAttempt = 0
    @State private var reviewNotes = ""
    @FocusState private var notesFocused: Bool
    @State private var decision: MySubmissionsService.Decision?
    @State private var reviewError: String?
    @State private var notice: String?
    @State private var selectedAsset: SubmissionAsset?
    private var authorizedSubmission: FestivalSubmission? {
        guard scenePhase != .background, sessionStore.userID == userID, store.owner == userID,
              store.hasLoaded, !store.reviewAccessDenied,
              !store.reviewer || ["editor", "admin"].contains(sessionStore.userRole ?? "") else { return nil }
        return store.items.first { $0.id == submission.id }
    }
    private var current: FestivalSubmission { authorizedSubmission ?? submission }
    private var canShowSnapshot: Bool { authorizedSubmission != nil }
    private var additionalFields: [SubmissionField] {
        let known = Set(SubmissionField.groups.flatMap { $0.1 })
        return SubmissionField.fields(current.changes.filter { !known.contains($0.key) })
    }
    var body: some View {
        List {
            if canShowSnapshot {
                Section {
                    Text(festivalName).font(.headline)
                    LabeledContent { Text(current.kind.title) } label: { Text("Type").foregroundStyle(.secondary) }
                    SubmissionStatusRow(title: "Status", status: current.status)
                        .alignmentGuide(.listRowSeparatorLeading) { _ in 0 }
                    if let date = current.createdDate { LabeledContent { Text(date.formatted(date: .abbreviated, time: .shortened)) } label: { Text("Submitted").foregroundStyle(.secondary) } }
                    if let date = FestivalSubmission.date(current.reviewedAt) { LabeledContent { Text(date.formatted(date: .abbreviated, time: .shortened)) } label: { Text("Reviewed").foregroundStyle(.secondary) } }
                }
                if store.reviewer {
                    if let submitter = current.submitter { Section("Submitted By") { Text(submitter).textSelection(.enabled) } }
                    reviewComparison
                }
                ForEach(SubmissionField.groups, id: \.0) { title, keys in
                    let fields = keys.compactMap { key in current.changes[key].map { SubmissionField(id: key, value: $0) } }
                    if !fields.isEmpty {
                        Section(title) { ForEach(fields) { SubmissionFieldRow(field: $0) } }
                    }
                }
                if !additionalFields.isEmpty {
                    Section("Additional Details") { ForEach(additionalFields) { SubmissionFieldRow(field: $0) } }
                }
                if !current.schedule.isEmpty { SubmissionScheduleSections(proposal: current.schedule) }
                if !current.assets.isEmpty {
                    Section("Attachments") {
                        ForEach(current.assets) { asset in
                            Button { selectedAsset = asset } label: {
                                HStack {
                                    Label(asset.title, systemImage: "photo")
                                    Spacer()
                                    Text(asset.status.capitalized).foregroundStyle(.secondary)
                                    Image(systemName: "chevron.right").font(.caption).foregroundStyle(.secondary)
                                }
                            }
                        }
                    }
                }
                if let notes = current.notes, !notes.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                    Section(store.reviewer ? "Submission Notes" : "Your Notes") { Text(notes).textSelection(.enabled) }
                }
                if let notes = current.reviewerNotes, !notes.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty {
                    Section("Reviewer Notes") { Text(notes).textSelection(.enabled) }
                }
                if store.reviewer && allowsReview && current.status == "pending" { reviewActions }
            } else if let error = store.error, store.owner == userID, scenePhase != .background {
                Section {
                    Text(error).foregroundStyle(.secondary)
                    Button("Retry") { Task { await store.load(userID: userID) } }
                }
            } else if store.owner == userID && store.hasLoaded && scenePhase != .background {
                ContentUnavailableView("Submission Unavailable", systemImage: "tray")
            } else {
                ProgressView("Verifying submission…")
            }
        }
        .scrollDismissesKeyboard(.interactively)
        .safeAreaBar(edge: .bottom, spacing: 0) {
            if canShowSnapshot && notesFocused {
                HStack {
                    Spacer()
                    Button { notesFocused = false } label: {
                        Text("Done").frame(minWidth: 44, minHeight: 44)
                            .contentShape(Rectangle())
                    }
                    .buttonStyle(.borderless)
                }
                .padding(.horizontal)
            }
        }
        .task(id: "\(comparisonAttempt):\(canShowSnapshot)") {
            guard store.reviewer, canShowSnapshot else { return }
            comparison = nil; comparisonError = nil
            do {
                let result = try await store.comparison(current)
                guard !Task.isCancelled, canShowSnapshot else { return }
                comparison = result
            }
            catch { if !Task.isCancelled { comparisonError = error.localizedDescription } }
        }
        .alert("Confirm Review", isPresented: Binding(get: { decision != nil }, set: { if !$0 { decision = nil } }), presenting: decision) { choice in
            Button(choice == .approve ? "Approve & Publish" : "Reject", role: choice == .reject ? .destructive : nil) {
                Task { await performReview(choice) }
            }
            Button("Cancel", role: .cancel) {}
        } message: { choice in
            Text(choice == .approve ? "Publish this proposal for \(festivalName)?" : "Reject this proposal for \(festivalName)?")
        }
        .overlay { if canShowSnapshot, let notice { AlertOverlay(message: notice).allowsHitTesting(false) } }
        .task(id: notice) {
            guard notice != nil else { return }
            do { try await Task.sleep(for: .seconds(1.5)) } catch { return }
            withAnimation { notice = nil }
        }
        .onChange(of: canShowSnapshot) { _, allowed in
            if !allowed {
                comparison = nil; comparisonError = nil; decision = nil
                selectedAsset = nil; notesFocused = false; notice = nil
            }
        }
        .onChange(of: scenePhase) { _, phase in
            if phase == .background {
                selectedAsset = nil; decision = nil; store.clear()
            } else if phase == .active, sessionStore.userID == userID,
                      !store.reviewer || ["editor", "admin"].contains(sessionStore.userRole ?? ""),
                      !store.hasLoaded {
                Task { await store.load(userID: userID) }
            }
        }
        .onChange(of: store.reviewAccessDenied) { _, denied in if denied { dismiss() } }
        .onChange(of: sessionStore.userID) { _, id in if id != userID { dismiss() } }
        .onChange(of: sessionStore.userRole) { _, role in
            if store.reviewer && !["editor", "admin"].contains(role ?? "") { store.clear(); dismiss() }
        }
        .navigationTitle(store.reviewer ? "Review Submission" : "Submission")
        .navigationBarTitleDisplayMode(.inline)
        .sheet(item: $selectedAsset) { asset in
            if canShowSnapshot { SubmissionAssetPreview(asset: asset, submission: current, userID: userID, store: store) }
        }
    }
    private var canReview: Bool {
        canShowSnapshot && allowsReview && sessionStore.userID == userID && ["editor", "admin"].contains(sessionStore.userRole ?? "")
            && !store.reviewAccessDenied && !store.isReviewing && !store.isPreparingBulk && !store.isLoading && !store.needsReviewRefresh
            && current.status == "pending"
    }
    @ViewBuilder private var reviewComparison: some View {
        if current.kind == .create {
            Section { Text("New festival proposal. Approval adds it to the published listings.").foregroundStyle(.secondary) }
        } else if let comparison {
            if !current.changes.isEmpty {
                Section("Listing Comparison") {
                    ForEach(SubmissionField.fields(current.changes)) { field in
                        DisclosureGroup(field.label) {
                            SubmissionFieldRow(field: SubmissionField(id: field.id, value: comparison.listing[field.id] ?? .null), title: "Published")
                            SubmissionFieldRow(field: field, title: "Proposed")
                        }
                        .alignmentGuide(.listRowSeparatorLeading) { _ in 0 }
                    }
                }
            }
            if !current.schedule.isEmpty {
                if let warning = comparison.warning { Section { Label(warning, systemImage: "exclamationmark.triangle").foregroundStyle(.orange) } }
                if comparison.schedule.isEmpty {
                    Section("Published Seasons") {
                        if comparison.seasons.isEmpty { Text("No published seasons.").foregroundStyle(.secondary) }
                        ForEach(Array(comparison.seasons.enumerated()), id: \.offset) { _, season in
                            VStack(alignment: .leading) {
                                Text(season["label"]?.text ?? "Season")
                                Text(FestivalSchedulePresentation.rangeLabel(season["start_date"]?.nonemptyString, season["end_date"]?.nonemptyString))
                                    .font(.caption).foregroundStyle(.secondary)
                            }
                        }
                    }
                } else {
                    Section("Published Schedule") {
                        NavigationLink("View Published Season & Opening Days") {
                            List { SubmissionScheduleSections(proposal: comparison.schedule) }
                                .navigationTitle("Published Schedule").navigationBarTitleDisplayMode(.inline)
                        }
                    }
                }
            }
        } else {
            Section("Published Comparison") {
                if let comparisonError { Text(comparisonError).foregroundStyle(.secondary) }
                else { ProgressView("Loading published data…") }
                if comparisonError != nil { Button("Retry Comparison") { comparisonAttempt += 1 } }
            }
        }
    }
    private var reviewActions: some View {
        Section {
            TextField("Reviewer notes (optional)", text: $reviewNotes, axis: .vertical)
                .lineLimit(3...6).focused($notesFocused).disabled(store.isReviewing).accessibilityLabel("Reviewer notes")
            Text("\(reviewNotes.utf16.count)/2000").font(.caption).foregroundStyle(.secondary)
                .accessibilityLabel("\(reviewNotes.utf16.count) of 2,000 characters")
            if let reviewError { Text(reviewError).foregroundStyle(.secondary) }
            if store.isReviewing { ProgressView("Submitting review…") }
            Button("Approve & Publish") { decision = .approve }
                .disabled(!canReview || reviewNotes.utf16.count > 2000 || comparison?.approvalReady != true)
            Button("Reject", role: .destructive) { decision = .reject }
                .disabled(!canReview || reviewNotes.utf16.count > 2000)
            if store.needsReviewRefresh {
                Button("Refresh Review Status") {
                    Task { await store.load(userID: userID); comparisonAttempt += 1 }
                }.disabled(store.isReviewing)
            }
        } header: { Text("Review") }
          footer: { Text("Approval publishes the complete proposal, including its schedule and attachments.") }
    }
    private func performReview(_ choice: MySubmissionsService.Decision) async {
        guard canReview, reviewNotes.utf16.count <= 2000, choice != .approve || comparison?.approvalReady == true else { return }
        notesFocused = false
        reviewError = nil
        do {
            try await store.review(current, decision: choice, notes: reviewNotes.trimmingCharacters(in: .whitespacesAndNewlines), userID: userID)
            guard sessionStore.userID == userID else { return }
            withAnimation { notice = choice == .approve ? "Submission approved." : "Submission rejected." }
            await store.load(userID: userID)
        } catch {
            guard sessionStore.userID == userID else { return }
            reviewError = "\(error.localizedDescription) Refresh the review status before trying again; the request may have completed."
        }
    }

}

private struct SubmissionFieldRow: View {
    let field: SubmissionField
    var title: String? = nil
    private var link: URL? {
        let linkFields = ["url", "website", "tickets", "ticketUrl", "lostAndFound", "facebook", "instagram", "x", "youtube"]
        guard linkFields.contains(field.id), let url = URL(string: field.value.text),
              ["http", "https"].contains(url.scheme?.lowercased() ?? ""), url.host != nil else { return nil }
        return url
    }
    private var displayValue: String {
        if ["dateBegin", "dateEnd", "startDate", "endDate"].contains(field.id),
           FestivalSchedulePresentation.calendarDate(field.value.nonemptyString) != nil {
            return FestivalSchedulePresentation.rangeLabel(field.value.nonemptyString, field.value.nonemptyString)
        }
        if ["timeBegin", "timeEnd", "openingTime", "closingTime", "lastEntryTime"].contains(field.id),
           let date = FestivalSchedulePresentation.localTime(field.value.nonemptyString) {
            let formatter = FestivalSchedulePresentation.dateFormatter("HH:mm:ss")
            formatter.locale = .autoupdatingCurrent
            formatter.dateStyle = .none; formatter.timeStyle = .short
            return formatter.string(from: date)
        }
        let categorical = ["dateStatus", "eventStatus", "scheduleCompleteness", "eventType", "admissionType", "sourceType", "status"]
        return categorical.contains(field.id) && field.value != .null
            ? field.value.text.replacingOccurrences(of: "_", with: " ").capitalized : field.value.text
    }
    var body: some View {
        if ["description", "excerpt", "themeDescription"].contains(field.id) {
            VStack(alignment: .leading, spacing: 6) {
                Text(title ?? field.label).font(.subheadline).foregroundStyle(.secondary)
                Text(field.value.text).textSelection(.enabled)
            }
        } else {
            LabeledContent {
                if let link { Link(field.value.text, destination: link).multilineTextAlignment(.trailing) }
                else { Text(displayValue).foregroundStyle(.primary).multilineTextAlignment(.trailing).textSelection(.enabled) }
            } label: { Text(title ?? field.label).foregroundStyle(.secondary) }
        }
    }
}

private struct SubmissionScheduleSections: View {
    let proposal: [String: SubmissionValue]
    var body: some View {
        let season = proposal["season"]?.object ?? [:]
        let openings = proposal["dates"]?.array ?? []
        let evidence = proposal["evidence"]?.array ?? []
        Section("Season") {
            ForEach(SubmissionField.fields(season, order: ["label", "year", "startDate", "endDate", "dateStatus", "eventStatus", "scheduleCompleteness", "timezone", "ticketUrl"])) {
                SubmissionFieldRow(field: $0)
            }
        }
        Section("Opening Days") {
            if openings.isEmpty { Text("No opening days proposed.").foregroundStyle(.secondary) }
            ForEach(Array(openings.enumerated()), id: \.offset) { index, opening in
                let fields = opening.object.filter { $0.key != "id" }
                DisclosureGroup {
                    ForEach(SubmissionField.fields(fields, order: ["startDate", "endDate", "openingTime", "closingTime", "lastEntryTime", "theme", "themeDescription", "status", "eventType", "minimumAge", "admissionType", "ticketUrl", "icon"])) {
                        SubmissionFieldRow(field: $0)
                    }
                } label: {
                    VStack(alignment: .leading, spacing: 4) {
                        Text(opening.object["theme"]?.nonemptyString ?? "Opening \(index + 1)")
                        Text(FestivalSchedulePresentation.rangeLabel(opening.object["startDate"]?.nonemptyString, opening.object["endDate"]?.nonemptyString))
                            .font(.caption).foregroundStyle(.secondary)
                    }
                }
            }
        }
        if !evidence.isEmpty {
            Section("Sources") {
                ForEach(Array(evidence.enumerated()), id: \.offset) { index, source in
                    DisclosureGroup("Source \(index + 1)") {
                        ForEach(SubmissionField.fields(source.object, order: ["url", "sourceType", "publishedAt", "excerpt"])) {
                            SubmissionFieldRow(field: $0)
                        }
                    }
                }
            }
        }
    }
}

private struct SubmissionAssetPreview: View {
    let asset: SubmissionAsset
    let submission: FestivalSubmission
    let userID: String
    @ObservedObject var store: MySubmissionsStore
    @Environment(\.dismiss) private var dismiss
    @State private var image: UIImage?
    @State private var error: String?
    @State private var attempt = 0
    var body: some View {
        NavigationStack {
            Group {
                if let image { Image(uiImage: image).resizable().scaledToFit().padding() }
                else if let error {
                    VStack { ContentUnavailableView("Preview Unavailable", systemImage: "photo", description: Text(error))
                        Button("Retry") { attempt += 1 }
                    }
                } else { ProgressView("Loading preview…") }
            }
            .navigationTitle(asset.title).navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .confirmationAction) { Button("Done") { dismiss() } } }
            .task(id: attempt) {
                error = nil
                do {
                    let data = try await store.asset(asset, submission: submission, userID: userID)
                    guard let decoded = UIImage(data: data) else { throw APIError.invalidResponse }
                    image = decoded
                } catch { if !Task.isCancelled { self.error = error.localizedDescription } }
            }
        }
    }
}


#Preview("Schedule Submission") {
    let proposal: [String: SubmissionValue] = [
        "season": .object(["label": .string("2026 Season"), "year": .number(2026),
            "startDate": .string("2026-10-10"), "endDate": .string("2026-11-29"),
            "dateStatus": .string("announced"), "timezone": .string("America/Chicago")]),
        "dates": .array([.object(["startDate": .string("2026-10-10"), "endDate": .string("2026-10-11"),
            "theme": .string("Pirate Weekend"), "openingTime": .string("09:00"), "closingTime": .string("19:00"),
            "status": .string("scheduled"), "eventType": .string("general_admission")])]),
        "evidence": .array([.object(["url": .string("https://example.com/schedule"),
            "excerpt": .string("Join us for Pirate Weekend, October 10–11.")])])
    ]
    let submission = FestivalSubmission(key: "preview", kind: .edit, festivalID: 1,
        festivalName: "Texas Renaissance Festival", status: "approved", createdAt: "2026-10-01T12:00:00Z",
        reviewedAt: "2026-10-02T12:00:00Z", notes: "Schedule announced by the organizer.",
        reviewerNotes: "Approved after checking the official schedule.", changes: ["website": .string("https://example.com")],
        schedule: proposal, assets: [])
    NavigationStack {
        FestivalSubmissionDetailView(submission: submission, festivalName: "Texas Renaissance Festival",
            userID: "preview", store: MySubmissionsStore()).environmentObject(SessionStore())
    }
}
