import SwiftUI

// MARK: - Festival Edit View
struct FestivalEditView: View {
    @EnvironmentObject var dataManager: DataManager
    @Environment(\.dismiss) var dismiss

    @State private var editedName: String = ""
    @State private var editedPhone: String = ""
    @State private var editedEmail: String = ""
    @State private var editedWebsite: String = ""
    @State private var editedStartDate: Date = Date()
    @State private var editedEndDate: Date = Date()
    @State private var editedStartTime: Date = Date()
    @State private var editedEndTime: Date = Date()
    @State private var editedAttendance: String = ""
    @State private var editedAddress: String = ""
    @State private var editedCity: String = ""
    @State private var editedState: String = ""
    @State private var editedZIP: String = ""
    @State private var editedTickets: String = ""
    @State private var editedLostAndFound: String = ""
    @State private var editedFacebook: String = ""
    @State private var editedInstagram: String = ""
    @State private var editedX: String = ""
    @State private var editedYouTube: String = ""

    @State private var showUnsavedChangesSheet = false

    let festival: Festival

    private let states = ["AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "FL", "GA", "HI", "ID", "IL", "IN", "IA", "KS", "KY", "LA", "ME", "MD", "MA", "MI", "MN", "MS", "MO", "MT", "NE", "NV", "NH", "NJ", "NM", "NY", "NC", "ND", "OH", "OK", "OR", "PA", "RI", "SC", "SD", "TN", "TX", "UT", "VT", "VA", "WA", "WV", "WI", "WY"]

    private var hasChanges: Bool {
        !calculateChanges().isEmpty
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
                            showUnsavedChangesSheet = true  // Show alert if there are changes
                        } else {
                            dismiss()
                        }
                    }
                }
                
                ToolbarItem(placement: .confirmationAction) {
                    Button("Done") {
                        updateField()
                    }
                    .disabled(!hasChanges)  // Disable "Done" if no changes
                }
                
                ToolbarItemGroup(placement: .keyboard) {
                    Spacer() // Pushes the button to the right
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
            .onAppear {
                // Initialize the edited fields with current values when entering edit mode
                initializeFields()
            }
            .hideKeyboardWhenTappedAround() // Dismiss keyboard when tapping outside fields
        }
    }
    
    // MARK: - Fields
    private var fieldsView: some View {
        Group {
            textFieldRow("Name", text: $editedName, prompt: "enter name")

            // MARK: - Contact Section
            Section(header: Text("Contact")) {
                textFieldRow("Phone", text: $editedPhone, keyboardType: .numberPad)
                textFieldRow("Email", text: $editedEmail)
                textFieldRow("Website", text: $editedWebsite)
            }

            // MARK: - Details Section
            Section(header: Text("Details")) {
                datePickerRow("Start Date", selection: $editedStartDate, displayedComponents: .date)
                datePickerRow("End Date", selection: $editedEndDate, displayedComponents: .date)
                datePickerRow("Start Time", selection: $editedStartTime, displayedComponents: .hourAndMinute)
                datePickerRow("End Time", selection: $editedEndTime, displayedComponents: .hourAndMinute)
                textFieldRow("Attendance", text: $editedAttendance, keyboardType: .numberPad)
            }

            // MARK: - Address Section
            Section(header: Text("Address")) {
                textFieldRow("Street", text: $editedAddress, prompt: "123 Festival Rd")
                textFieldRow("City", text: $editedCity, prompt: "Houston")
                statePickerRow
                textFieldRow("ZIP", text: $editedZIP, prompt: "77363", keyboardType: .numberPad)
            }

            // MARK: - Resources Section
            Section(header: Text("Resources")) {
                textFieldRow("Tickets", text: $editedTickets, prompt: "URL")
                textFieldRow("Lost & Found", text: $editedLostAndFound, prompt: "URL")
            }

            // MARK: - Social Section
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
    
    // MARK: - Initialize Fields
    private func initializeFields() {
        editedName = festival.name
        editedPhone = festival.phone ?? ""
        editedEmail = festival.email ?? ""
        editedWebsite = festival.website ?? ""
        editedStartDate = festival.dateBeginDate ?? Date()
        editedEndDate = festival.dateEndDate ?? Date()
        editedStartTime = festival.timeBeginDate ?? Date()
        editedEndTime = festival.timeEndDate ?? Date()
        editedAttendance = festival.attendance.map { String($0) } ?? ""
        editedAddress = festival.address ?? ""
        editedCity = festival.city ?? ""
        editedState = festival.state
        editedZIP = festival.zip.map { String($0) } ?? ""
        editedTickets = festival.tickets ?? ""
        editedLostAndFound = festival.lostAndFound ?? ""
        editedFacebook = festival.facebook ?? ""
        editedInstagram = festival.instagram ?? ""
        editedX = festival.x ?? ""
        editedYouTube = festival.youtube ?? ""
    }
    
    // MARK: - Calculate Changes
    private func calculateChanges() -> [String: String] {
        var changes = [String: String]()
        
        // Helper function to compare optional strings
        func compareField(_ original: String?, _ edited: String, fieldName: String) {
            if (original ?? "") != edited {
                changes[fieldName] = edited
            }
        }

        // Compare string fields
        compareField(festival.name, editedName, fieldName: "name")
        compareField(festival.phone, editedPhone, fieldName: "phone")
        compareField(festival.email, editedEmail, fieldName: "email")
        compareField(festival.website, editedWebsite, fieldName: "website")
        compareField(festival.address, editedAddress, fieldName: "address")
        compareField(festival.city, editedCity, fieldName: "city")
        compareField(festival.state, editedState, fieldName: "state")
        compareField(festival.zip.map { String($0) }, editedZIP, fieldName: "zip")
        compareField(festival.attendance.map { String($0) }, editedAttendance, fieldName: "attendance")
        compareField(festival.tickets, editedTickets, fieldName: "tickets")
        compareField(festival.lostAndFound, editedLostAndFound, fieldName: "lostAndFound")
        compareField(festival.facebook, editedFacebook, fieldName: "facebook")
        compareField(festival.instagram, editedInstagram, fieldName: "instagram")
        compareField(festival.x, editedX, fieldName: "x")
        compareField(festival.youtube, editedYouTube, fieldName: "youtube")

        // Date comparison
        let isoFormatter = ISO8601DateFormatter()
        if editedStartDate != festival.dateBeginDate {
            changes["dateBegin"] = isoFormatter.string(from: editedStartDate)
        }
        if editedEndDate != festival.dateEndDate {
            changes["dateEnd"] = isoFormatter.string(from: editedEndDate)
        }

        // Time comparison
        let timeFormatter = DateFormatter()
        timeFormatter.dateFormat = "HH:mm:ss"
        if editedStartTime != festival.timeBeginDate {
            changes["timeBegin"] = timeFormatter.string(from: editedStartTime)
        }
        if editedEndTime != festival.timeEndDate {
            changes["timeEnd"] = timeFormatter.string(from: editedEndTime)
        }

        return changes
    }

    // MARK: - Update Festival Function
    private func updateField() {
        let changes = calculateChanges()

        // If there are any changes, send the update to Supabase
        if !changes.isEmpty {
            let isoFormatter = ISO8601DateFormatter()
            let currentDate = isoFormatter.string(from: Date())
            var finalChanges = changes
            finalChanges["modified"] = currentDate  // Update the 'modified' field

            Task {
                for (field, value) in finalChanges {
                    do {
                        try await updateFestival(id: festival.id, field: field, value: value)
                        print("Updated \(field) successfully")
                    } catch {
                        print("Failed to update \(field): \(error)")
                    }
                }
                await dataManager.loadFestivals()  // Refresh the festivals list
                dismiss()  // Dismiss the view after updating
            }
        } else {
            print("No changes detected. No updates were made.")
        }
    }
}

// MARK: - Preview Provider
#Preview {
    @Previewable @State var isPresenting = true  // Create a temporary state for the preview

    NavigationStack {
        FestivalEditView(festival: .sample)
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
