import SwiftUI

struct FestivalEditView: View {
    @EnvironmentObject var sessionStore: SessionStore
    @Environment(\.dismiss) var dismiss

    @State private var editedName = ""
    @State private var editedPhone = ""
    @State private var editedEmail = ""
    @State private var editedWebsite = ""
    @State private var editedStartDate = Date()
    @State private var editedEndDate = Date()
    @State private var editedStartTime = Date()
    @State private var editedEndTime = Date()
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

    private let submissionService = FestivalSubmissionService.shared
    private let states = ["AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "FL", "GA", "HI", "ID", "IL", "IN", "IA", "KS", "KY", "LA", "ME", "MD", "MA", "MI", "MN", "MS", "MO", "MT", "NE", "NV", "NH", "NJ", "NM", "NY", "NC", "ND", "OH", "OK", "OR", "PA", "RI", "SC", "SD", "TN", "TX", "UT", "VT", "VA", "WA", "WV", "WI", "WY"]

    private var hasChanges: Bool {
        draftChanges().isEmpty == false
    }

    var body: some View {
        NavigationStack {
            Form {
                fieldsView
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
                }

                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") {
                        submitEdit()
                    }
                    .disabled(hasChanges == false || isSubmitting)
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
            .onAppear {
                initializeFields()
            }
            .hideKeyboardWhenTappedAround()
        }
    }

    private var fieldsView: some View {
        Group {
            textFieldRow("Name", text: $editedName, prompt: "enter name")

            Section(header: Text("Contact")) {
                textFieldRow("Phone", text: $editedPhone, keyboardType: .phonePad)
                textFieldRow("Email", text: $editedEmail)
                textFieldRow("Website", text: $editedWebsite)
            }

            Section(header: Text("Details")) {
                datePickerRow("Start Date", selection: $editedStartDate, displayedComponents: .date)
                datePickerRow("End Date", selection: $editedEndDate, displayedComponents: .date)
                datePickerRow("Start Time", selection: $editedStartTime, displayedComponents: .hourAndMinute)
                datePickerRow("End Time", selection: $editedEndTime, displayedComponents: .hourAndMinute)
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

    private func datePickerRow(
        _ title: String,
        selection: Binding<Date>,
        displayedComponents: DatePickerComponents
    ) -> some View {
        FestivalEditDatePickerRow(
            title: title,
            selection: selection,
            displayedComponents: displayedComponents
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
        editedStartDate = festival.dateBeginDate ?? Date()
        editedEndDate = festival.dateEndDate ?? Date()
        editedStartTime = festival.timeBeginDate ?? Date()
        editedEndTime = festival.timeEndDate ?? Date()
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

        let formattedStartDate = Self.dateFormatter.string(from: editedStartDate)
        if formattedStartDate != (festival.dateBegin ?? "") {
            changes["dateBegin"] = .string(formattedStartDate)
        }

        let formattedEndDate = Self.dateFormatter.string(from: editedEndDate)
        if formattedEndDate != (festival.dateEnd ?? "") {
            changes["dateEnd"] = .string(formattedEndDate)
        }

        let formattedStartTime = Self.timeFormatter.string(from: editedStartTime)
        if formattedStartTime != (festival.timeBegin ?? "") {
            changes["timeBegin"] = .string(formattedStartTime)
        }

        let formattedEndTime = Self.timeFormatter.string(from: editedEndTime)
        if formattedEndTime != (festival.timeEnd ?? "") {
            changes["timeEnd"] = .string(formattedEndTime)
        }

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
        guard sessionStore.isSignedIn else {
            dismissAfterAlert = false
            statusMessage = "Sign in before submitting festival edits."
            return
        }

        let changes = draftChanges()
        guard changes.isEmpty == false else {
            return
        }

        if let validationError = validateChanges(changes) {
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
                    submissionNotes: ""
                )
                try await submissionService.submitEdit(payload)
                await MainActor.run {
                    isSubmitting = false
                    dismissAfterAlert = true
                    statusMessage = "Your edit was submitted for review. Approved changes will appear after the public feed updates."
                }
            } catch {
                await MainActor.run {
                    isSubmitting = false
                    dismissAfterAlert = false
                    statusMessage = error.localizedDescription
                }
            }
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

    private static let dateFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = Calendar.current.timeZone
        formatter.dateFormat = "yyyy-MM-dd"
        return formatter
    }()

    private static let timeFormatter: DateFormatter = {
        let formatter = DateFormatter()
        formatter.calendar = Calendar(identifier: .gregorian)
        formatter.locale = Locale(identifier: "en_US_POSIX")
        formatter.timeZone = TimeZone(secondsFromGMT: 0)
        formatter.dateFormat = "HH:mm:ss"
        return formatter
    }()
}

#Preview {
    @Previewable @State var isPresenting = true

    NavigationStack {
        FestivalEditView(festival: .sample)
            .environmentObject(SessionStore())
    }
}

private struct FestivalEditTextFieldRow: View {
    let title: String
    @Binding var text: String
    let prompt: String
    let keyboardType: UIKeyboardType

    var body: some View {
        HStack {
            Text(title)
                .foregroundColor(.gray)
            Spacer()
            TextField(prompt, text: $text)
                .multilineTextAlignment(.trailing)
                .keyboardType(keyboardType)
        }
    }
}

private struct FestivalEditDatePickerRow: View {
    let title: String
    @Binding var selection: Date
    let displayedComponents: DatePickerComponents

    var body: some View {
        DatePicker(title, selection: $selection, displayedComponents: displayedComponents)
            .foregroundColor(.gray)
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
