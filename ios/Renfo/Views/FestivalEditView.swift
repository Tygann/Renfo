import SwiftUI

struct FestivalEditView: View {
    @EnvironmentObject var sessionStore: SessionStore
    @Environment(\.dismiss) var dismiss

    @State private var editedName = ""
    @State private var editedPhone = ""
    @State private var editedEmail = ""
    @State private var editedWebsite = ""
    @State private var scheduleProposal: FestivalScheduleProposal?
    @State private var showScheduleEditor = false
    @State private var initialized = false
    @State private var pendingRetry = false
    @State private var editingUserID: String?
    @State private var notes = ""
    @State private var editedAttendance = ""
    @State private var editedAddress = ""
    @State private var editedCity = ""
    @State private var editedState = ""
    @State private var editedZIP = ""
    @State private var editedTickets = ""
    @State private var editedLostAndFound = ""
    @State private var editedFacebook = ""
    @State private var editedInstagram = ""
    @State private var editedX = ""
    @State private var editedYouTube = ""

    @State private var showUnsavedChangesSheet = false
    @State private var isSubmitting = false
    @State private var statusMessage: String?
    @State private var dismissAfterAlert = false

    let festival: Festival
    @StateObject private var contribution: FestivalContributionStore
    @State private var uploads: [FestivalUpload] = []
    @State private var loadingImage = false

    init(festival: Festival) {
        self.festival = festival
        _contribution = StateObject(wrappedValue: FestivalContributionStore(kind: .edit, festivalID: festival.id))
    }

    private let submissionService = FestivalSubmissionService.shared
    private let states = FestivalFormStates.codes

    private var hasChanges: Bool {
        draftChanges().isEmpty == false || scheduleProposal != nil || pendingRetry || !uploads.isEmpty || contribution.pending != nil
    }

    var body: some View {
        NavigationStack {
            Form {
                if pendingRetry {
                    Section {
                        Text("A previous submission has an uncertain result. Retry sends that original edit, including its schedule, without creating a duplicate.")
                    }
                }
                if let userID = editingUserID, sessionStore.userID == userID {
                    FestivalContributionRecoverySection(store: contribution, userID: userID) { submissionSucceeded() }
                }
                fieldsView.disabled(isSubmitting || pendingRetry || contribution.pending != nil || contribution.isWorking || loadingImage)
                FestivalAssetUploadSection(uploads: $uploads, isLoading: $loadingImage)
                    .disabled(isSubmitting || pendingRetry || contribution.pending != nil || contribution.isWorking)
                Section("Notes for Reviewer") {
                    TextField("Optional notes", text: $notes, axis: .vertical).lineLimit(3...6)
                        .disabled(isSubmitting || pendingRetry || contribution.pending != nil || contribution.isWorking || loadingImage)
                }
            }
            .navigationTitle("Edit Festival")
            .navigationBarTitleDisplayMode(.inline)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") {
                        if hasChanges {
                            showUnsavedChangesSheet = true
                        } else {
                            dismiss()
                        }
                    }
                    .disabled(isSubmitting || contribution.isWorking || loadingImage)
                }

                ToolbarItem(placement: .confirmationAction) {
                    Button(pendingRetry ? "Retry Original" : "Submit") {
                        submitEdit()
                    }
                    .disabled(hasChanges == false || isSubmitting || contribution.isWorking || contribution.pending != nil || loadingImage || notes.utf16.count > 2000 || contribution.journalUnavailable)
                }

                ToolbarItemGroup(placement: .keyboard) {
                    Spacer()
                    Button {
                        dismissKeyboard()
                    } label: {
                        Label("Dismiss", systemImage: "keyboard.chevron.compact.down")
                    }
                }
            }
            .actionSheet(isPresented: $showUnsavedChangesSheet) {
                ActionSheet(
                    title: Text("Unsaved Changes"),
                    message: Text("Are you sure you want to discard your changes?"),
                    buttons: [
                        .destructive(Text("Discard Changes")) {
                            dismiss()
                        },
                        .cancel(Text("Keep Editing"))
                    ]
                )
            }
            .alert(
                dismissAfterAlert ? "Edit Submitted" : "Edit Error",
                isPresented: Binding(
                    get: { statusMessage != nil },
                    set: { if !$0 { statusMessage = nil } }
                )
            ) {
                Button("OK") {
                    let shouldDismiss = dismissAfterAlert
                    statusMessage = nil
                    dismissAfterAlert = false
                    if shouldDismiss {
                        dismiss()
                    }
                }
            } message: {
                Text(statusMessage ?? "")
            }
            .sheet(isPresented: $showScheduleEditor) {
                FestivalScheduleEditor(festivalID: festival.id, proposal: $scheduleProposal)
            }
            .interactiveDismissDisabled(hasChanges || isSubmitting || contribution.isWorking || loadingImage)
            .onAppear {
                guard !initialized else { return }
                initialized = true
                editingUserID = sessionStore.userID
                initializeFields()
                refreshPending()
            }
            .task { if let userID = editingUserID { await contribution.load(userID: userID) } }
            .onChange(of: sessionStore.userID) { _, userID in if userID != editingUserID { dismiss() } }
            .scrollDismissesKeyboard(.interactively)
        }
    }

    private var fieldsView: some View {
        Group {
            textFieldRow("Name", text: $editedName, prompt: "enter name")

            Section(header: Text("Contact")) {
                textFieldRow("Phone", text: $editedPhone, keyboardType: .phonePad)
                textFieldRow("Email", text: $editedEmail, keyboardType: .emailAddress)
                textFieldRow("Website", text: $editedWebsite, keyboardType: .URL)
            }

            Section(header: Text("Details")) {
                Button {
                    showScheduleEditor = true
                } label: {
                    LabeledContent("Season & Opening Days", value: scheduleProposal == nil ? "Edit" : "Changes ready")
                }
                if scheduleProposal != nil {
                    Button("Discard Schedule Changes", role: .destructive) { scheduleProposal = nil }
                }
                textFieldRow("Attendance", text: $editedAttendance, keyboardType: .numberPad)
            }

            Section(header: Text("Address")) {
                textFieldRow("Street", text: $editedAddress, prompt: "123 Festival Rd")
                textFieldRow("City", text: $editedCity, prompt: "Houston")
                statePickerRow
                textFieldRow("ZIP", text: $editedZIP, prompt: "77363", keyboardType: .numberPad)
            }

            Section(header: Text("Resources")) {
                textFieldRow("Tickets", text: $editedTickets, prompt: "URL")
                textFieldRow("Lost & Found", text: $editedLostAndFound, prompt: "URL")
            }

            Section(header: Text("Social")) {
                textFieldRow("Facebook", text: $editedFacebook)
                textFieldRow("Instagram", text: $editedInstagram)
                textFieldRow("X", text: $editedX)
                textFieldRow("YouTube", text: $editedYouTube)
            }
        }
    }

    private func textFieldRow(
        _ title: String,
        text: Binding<String>,
        prompt: String = "",
        keyboardType: UIKeyboardType = .default
    ) -> some View {
        FestivalEditTextFieldRow(
            title: title,
            text: text,
            prompt: prompt,
            keyboardType: keyboardType
        )
    }

    private var statePickerRow: some View {
        FestivalEditPickerRow(
            title: "State",
            selection: $editedState,
            options: states
        )
    }

    private func initializeFields() {
        editedName = festival.name
        editedPhone = festival.phone ?? ""
        editedEmail = festival.email ?? ""
        editedWebsite = festival.website ?? ""
        editedAttendance = festival.attendance.map(String.init) ?? ""
        editedAddress = festival.address ?? ""
        editedCity = festival.city ?? ""
        editedState = festival.state
        editedZIP = festival.zip ?? ""
        editedTickets = festival.tickets ?? ""
        editedLostAndFound = festival.lostAndFound ?? ""
        editedFacebook = festival.facebook ?? ""
        editedInstagram = festival.instagram ?? ""
        editedX = festival.x ?? ""
        editedYouTube = festival.youtube ?? ""
    }

    private func draftChanges() -> [String: CodableValue] {
        var changes: [String: CodableValue] = [:]

        compareRequiredStringField("name", original: festival.name, edited: editedName, changes: &changes)
        compareClearableStringField("phone", original: festival.phone, edited: editedPhone, changes: &changes)
        compareClearableStringField("email", original: festival.email, edited: editedEmail, changes: &changes)
        compareClearableStringField("website", original: festival.website, edited: editedWebsite, changes: &changes)
        compareRequiredStringField("address", original: festival.address, edited: editedAddress, changes: &changes)
        compareRequiredStringField("city", original: festival.city, edited: editedCity, changes: &changes)
        compareRequiredStringField("state", original: festival.state, edited: editedState, changes: &changes)
        compareRequiredStringField("zip", original: festival.zip, edited: editedZIP, changes: &changes)
        compareOptionalIntegerField("attendance", original: festival.attendance, edited: editedAttendance, changes: &changes)
        compareClearableStringField("tickets", original: festival.tickets, edited: editedTickets, changes: &changes)
        compareClearableStringField("lostAndFound", original: festival.lostAndFound, edited: editedLostAndFound, changes: &changes)
        compareClearableStringField("facebook", original: festival.facebook, edited: editedFacebook, changes: &changes)
        compareClearableStringField("instagram", original: festival.instagram, edited: editedInstagram, changes: &changes)
        compareClearableStringField("x", original: festival.x, edited: editedX, changes: &changes)
        compareClearableStringField("youtube", original: festival.youtube, edited: editedYouTube, changes: &changes)

        return changes
    }

    private func compareRequiredStringField(
        _ field: String,
        original: String?,
        edited: String,
        changes: inout [String: CodableValue]
    ) {
        let normalizedOriginal = normalizedText(original)
        let normalizedEdited = normalizedText(edited)
        if normalizedOriginal != normalizedEdited {
            changes[field] = .string(normalizedEdited)
        }
    }

    private func compareClearableStringField(
        _ field: String,
        original: String?,
        edited: String,
        changes: inout [String: CodableValue]
    ) {
        let normalizedOriginal = normalizedText(original)
        let normalizedEdited = normalizedText(edited)
        if normalizedOriginal == normalizedEdited {
            return
        }

        changes[field] = normalizedEdited.isEmpty ? .null : .string(normalizedEdited)
    }

    private func compareOptionalIntegerField(
        _ field: String,
        original: Int?,
        edited: String,
        changes: inout [String: CodableValue]
    ) {
        let normalizedEdited = normalizedText(edited)
        let normalizedOriginal = original.map(String.init) ?? ""
        if normalizedOriginal == normalizedEdited {
            return
        }

        if let value = Int(normalizedEdited) {
            changes[field] = .int(value)
        } else {
            changes[field] = .string(normalizedEdited)
        }
    }

    private func submitEdit() {
        guard sessionStore.isSignedIn, let userID = sessionStore.userID, userID == editingUserID else {
            dismissAfterAlert = false
            statusMessage = "Sign in before submitting festival edits."
            return
        }

        let changes = draftChanges()
        guard !changes.isEmpty || scheduleProposal != nil || pendingRetry || !uploads.isEmpty else {
            return
        }

        if !pendingRetry, let validationError = validateChanges(changes) {
            dismissAfterAlert = false
            statusMessage = validationError
            return
        }

        isSubmitting = true

        Task {
            do {
                let payload = FestivalEditSubmissionPayload(
                    festivalId: festival.id,
                    proposedChanges: changes,
                    submissionNotes: notes,
                    scheduleProposal: scheduleProposal,
                    hasAssetUploads: !uploads.isEmpty
                )
                if pendingRetry {
                    try await submissionService.submitEdit(payload, userID: userID)
                } else {
                    let succeeded = await contribution.submit(body: try JSONEncoder().encode(payload), uploads: uploads, userID: userID)
                    guard succeeded else { isSubmitting = false; return }
                }
                guard sessionStore.userID == userID else { isSubmitting = false; return }
                await MainActor.run {
                    isSubmitting = false
                    dismissAfterAlert = true
                    statusMessage = "Your edit was submitted for review. Approved changes will appear after the public feed updates."
                }
            } catch {
                await MainActor.run {
                    isSubmitting = false
                    dismissAfterAlert = false
                    refreshPending()
                    if case APIError.http(409, _) = error {
                        statusMessage = "The schedule changed or this proposal conflicts with current data. Discard schedule changes, then reopen the schedule editor and choose the season to reload current data and reassess your changes. " + error.localizedDescription
                    } else { statusMessage = error.localizedDescription }
                }
            }
        }
    }

    private func submissionSucceeded() {
        dismissAfterAlert = true
        statusMessage = "Your edit and selected files were submitted for review."
    }

    private func refreshPending() {
        if let userID = editingUserID {
            pendingRetry = submissionService.pending(userID: userID, festivalID: festival.id) != nil
        }
    }

    private func validateChanges(_ changes: [String: CodableValue]) -> String? {
        let requiredFields = ["name", "address", "city", "state", "zip"]
        for field in requiredFields {
            if case .string(let value)? = changes[field], value.isEmpty {
                return "\(fieldLabel(for: field)) cannot be blank."
            }
        }

        if let attendanceValue = changes["attendance"] {
            switch attendanceValue {
            case .int:
                break
            case .string(let value):
                return value.isEmpty ? "Attendance cannot be blank." : "Attendance must be a whole number."
            case .null:
                return "Attendance cannot be cleared."
            }
        }

        return nil
    }

    private func fieldLabel(for field: String) -> String {
        switch field {
        case "zip":
            return "ZIP"
        case "lostAndFound":
            return "Lost & Found"
        default:
            return field.prefix(1).uppercased() + field.dropFirst()
        }
    }

    private func normalizedText(_ value: String?) -> String {
        String(value ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    }


}

#Preview {
    @Previewable @State var isPresenting = true

    NavigationStack {
        FestivalEditView(festival: .sample)
            .environmentObject(SessionStore())
    }
}

struct FestivalEditTextFieldRow: View {
    let title: String
    @Binding var text: String
    let prompt: String
    let keyboardType: UIKeyboardType

    var body: some View {
        HStack {
            Text(title)
                .foregroundStyle(.secondary)
            Spacer()
            TextField(prompt, text: $text)
                .accessibilityLabel(title)
                .multilineTextAlignment(.trailing)
                .keyboardType(keyboardType)
                .textInputAutocapitalization(keyboardType == .emailAddress || keyboardType == .URL ? .never : .sentences)
                .autocorrectionDisabled(keyboardType == .emailAddress || keyboardType == .URL)
        }
    }
}

private struct FestivalEditPickerRow: View {
    let title: String
    @Binding var selection: String
    let options: [String]

    var body: some View {
        Picker(title, selection: $selection) {
            ForEach(options, id: \.self) { option in
                Text(option)
            }
        }
        .foregroundColor(.gray)
        .accentColor(.primary)
        .pickerStyle(.menu)
    }
}
