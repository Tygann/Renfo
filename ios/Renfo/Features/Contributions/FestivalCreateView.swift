import SwiftUI

struct FestivalCreateView: View {
    @EnvironmentObject private var sessionStore: SessionStore
    @Environment(\.dismiss) private var dismiss
    @StateObject private var contribution = FestivalContributionStore(kind: .create)
    @State private var fields: [String: String] = [:]
    @State private var notes = ""
    @State private var uploads: [FestivalUpload] = []
    @State private var loadingImage = false
    @State private var editingUserID: String?
    @State private var initialized = false
    @State private var showAccount = false
    @State private var showCandidates = false
    @State private var confirmDiscard = false
    @State private var submitted = false
    @State private var validationError: String?
    @State private var includeDates = false
    @State private var startDate = Date()
    @State private var endDate = Date()
    @State private var includeHours = false
    @State private var openingTime = Date()
    @State private var closingTime = Date()

    private var hasDraft: Bool { fields.values.contains { !$0.isEmpty } || !notes.isEmpty || !uploads.isEmpty || includeDates || includeHours || contribution.pending != nil }
    private var locked: Bool { !contribution.isReady(userID: editingUserID) || contribution.isWorking || contribution.pending != nil || loadingImage }
    private var canSubmit: Bool {
        ["name", "address", "city", "state", "zip"].allSatisfy { !(fields[$0] ?? "").trimmingCharacters(in: .whitespacesAndNewlines).isEmpty }
        && notes.utf16.count <= 2000 && !locked && !contribution.journalUnavailable
    }
    var body: some View {
        NavigationStack {
            Form {
                if let userID = editingUserID, sessionStore.userID == userID {
                    FestivalContributionRecoverySection(store: contribution, userID: userID, onSuccess: { submitted = true }, showCandidates: $showCandidates)
                }
                if !sessionStore.isSignedIn {
                    Section { Button("Sign In to Add a Festival") { showAccount = true } }
                }
                Group {
                    Section {
                        row("Name", "name", prompt: "Required")
                    } footer: { Text("Suggest a festival for review. Name and address are required; add any other details you know.") }
                    Section("Contact") {
                        row("Phone", "phone", keyboard: .phonePad)
                        row("Email", "email", keyboard: .emailAddress)
                        row("Website", "website", keyboard: .URL)
                    }
                    Section("Details") {
                        row("Attendance", "attendance", keyboard: .numberPad)
                        row("Established", "established", prompt: "Year", keyboard: .numberPad)
                        Toggle("Season Dates", isOn: $includeDates)
                        if includeDates {
                            DatePicker("Start", selection: $startDate, displayedComponents: .date)
                            DatePicker("End", selection: $endDate, displayedComponents: .date)
                        }
                        Toggle("Opening Hours", isOn: $includeHours)
                        if includeHours {
                            DatePicker("Opens", selection: $openingTime, displayedComponents: .hourAndMinute)
                            DatePicker("Closes", selection: $closingTime, displayedComponents: .hourAndMinute)
                        }
                    }
                    Section("Address") {
                        row("Street", "address", prompt: "Required")
                        row("City", "city", prompt: "Required")
                        Picker(selection: binding("state")) {
                            Text("Choose").tag("")
                            ForEach(FestivalFormStates.codes, id: \.self) { Text($0).tag($0) }
                        } label: { Text("State").foregroundStyle(.secondary) }.accessibilityIdentifier("create.state")
                        row("ZIP", "zip", prompt: "Required", keyboard: .numbersAndPunctuation)
                    }
                    Section {
                        row("Latitude", "latitude", keyboard: .numbersAndPunctuation)
                        row("Longitude", "longitude", keyboard: .numbersAndPunctuation)
                        row("Place ID", "placeId")
                    } header: { Text("Location") } footer: { Text("Optional coordinates. Provide both latitude and longitude, or leave both blank.") }
                    Section("Resources") {
                        row("Tickets", "tickets", prompt: "URL", keyboard: .URL)
                        row("Lost & Found", "lostAndFound", prompt: "URL", keyboard: .URL)
                    }
                    Section("Social") {
                        row("Facebook", "facebook")
                        row("Instagram", "instagram")
                        row("X", "x")
                        row("YouTube", "youtube")
                    }
                    Section("About") { TextField("Description", text: binding("description"), axis: .vertical).lineLimit(3...8).keyboardDismissInput() }
                    FestivalAssetUploadSection(uploads: $uploads, isLoading: $loadingImage)
                    Section {
                        TextField("Optional notes and sources", text: $notes, axis: .vertical).lineLimit(3...6).keyboardDismissInput()
                    } header: { Text("Notes for Reviewer") } footer: {
                        if notes.utf16.count > 2000 { Text("Keep notes to 2,000 characters or fewer.").foregroundStyle(.red) }
                    }
                }
                .disabled(locked || !sessionStore.isSignedIn)
            }
            .navigationTitle("Add New Festival")
            .navigationBarTitleDisplayMode(.inline)
            .scrollDismissesKeyboard(.interactively)
            .toolbar {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Cancel") { if hasDraft { confirmDiscard = true } else { dismiss() } }.disabled(contribution.isWorking || loadingImage)
                }
                ToolbarItem(placement: .confirmationAction) { Button("Submit") { submit() }.disabled(!canSubmit || !sessionStore.isSignedIn) }
            }
            .confirmationDialog("Leave this form?", isPresented: $confirmDiscard, titleVisibility: .visible) {
                Button("Leave Form", role: .destructive) { dismiss() }
            } message: { Text(contribution.pending == nil ? "Your unsent changes will be discarded." : "Saved submission retries and remaining files will be available when you reopen this form.") }
            .alert("Festival Submitted", isPresented: $submitted) { Button("OK") { dismiss() } } message: { Text("Your festival and selected files were submitted for review. You can follow its progress in My Submissions.") }
            .alert("Check Festival Details", isPresented: Binding(get: { validationError != nil }, set: { if !$0 { validationError = nil } })) { Button("OK") { validationError = nil } } message: { Text(validationError ?? "") }
            .sheet(isPresented: $showCandidates) {
                if let userID = editingUserID {
                    FestivalCreationRecoveryView(store: contribution, userID: userID) { submitted = true }
                }
            }
            .sheet(isPresented: $showAccount) { AccountNavigationStack { AccountView() } }
            .interactiveDismissDisabled(hasDraft || contribution.isWorking || loadingImage)
            .task {
                guard !initialized else { return }
                initialized = true; editingUserID = sessionStore.userID
                if let userID = editingUserID { await contribution.load(userID: userID) }
            }
            .onChange(of: sessionStore.userID) { _, userID in
                // A guest can sign in before starting. Never carry a signed-in draft
                // or its saved attachment ownership across accounts.
                if editingUserID == nil, let userID { editingUserID = userID; Task { await contribution.load(userID: userID) } }
                else if userID != editingUserID { dismiss() }
            }
        }.keyboardDismissBar()
    }
    private func binding(_ key: String) -> Binding<String> { Binding(get: { fields[key] ?? "" }, set: { fields[key] = $0 }) }
    private func row(_ title: String, _ key: String, prompt: String = "", keyboard: UIKeyboardType = .default) -> some View {
        FestivalEditTextFieldRow(title: title, text: binding(key), prompt: prompt, keyboardType: keyboard).accessibilityIdentifier("create.input.\(key)")
    }
    private func submit() {
        guard let userID = sessionStore.userID, userID == editingUserID, canSubmit else { return }
        var proposed = fields.compactMapValues { value -> CodableValue? in
            let trimmed = value.trimmingCharacters(in: .whitespacesAndNewlines)
            return trimmed.isEmpty ? nil : .string(trimmed)
        }
        if (proposed["latitude"] == nil) != (proposed["longitude"] == nil) {
            validationError = "Provide both latitude and longitude, or leave both blank."; return
        }
        if includeDates {
            guard Calendar.current.startOfDay(for: endDate) >= Calendar.current.startOfDay(for: startDate) else { validationError = "The end date must be on or after the start date."; return }
            proposed["dateBegin"] = .string(format(startDate, "yyyy-MM-dd")); proposed["dateEnd"] = .string(format(endDate, "yyyy-MM-dd"))
        }
        if includeHours {
            proposed["timeBegin"] = .string(format(openingTime, "HH:mm:ss")); proposed["timeEnd"] = .string(format(closingTime, "HH:mm:ss"))
        }
        do {
            let body = try JSONEncoder().encode(FestivalCreateSubmissionPayload(proposedFestival: proposed, submissionNotes: notes.trimmingCharacters(in: .whitespacesAndNewlines)))
            Task { if await contribution.submit(body: body, uploads: uploads, userID: userID), sessionStore.userID == userID { submitted = true } }
        } catch { validationError = error.localizedDescription }
    }
    private func format(_ date: Date, _ pattern: String) -> String {
        let formatter = DateFormatter(); formatter.calendar = Calendar(identifier: .gregorian); formatter.locale = Locale(identifier: "en_US_POSIX"); formatter.dateFormat = pattern
        return formatter.string(from: date)
    }
}

enum FestivalFormStates {
    static let codes = ["AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "FL", "GA", "HI", "ID", "IL", "IN", "IA", "KS", "KY", "LA", "ME", "MD", "MA", "MI", "MN", "MS", "MO", "MT", "NE", "NV", "NH", "NJ", "NM", "NY", "NC", "ND", "OH", "OK", "OR", "PA", "RI", "SC", "SD", "TN", "TX", "UT", "VT", "VA", "WA", "WV", "WI", "WY", "DC"]
}

#Preview { FestivalCreateView().environmentObject(SessionStore()) }
