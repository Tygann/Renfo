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
    
    let states = ["AL", "AK", "AZ", "AR", "CA", "CO", "CT", "DE", "FL", "GA", "HI", "ID", "IL", "IN", "IA", "KS", "KY", "LA", "ME", "MD", "MA", "MI", "MN", "MS", "MO", "MT", "NE", "NV", "NH", "NJ", "NM", "NY", "NC", "ND", "OH", "OK", "OR", "PA", "RI", "SC", "SD", "TN", "TX", "UT", "VT", "VA", "WA", "WV", "WI", "WY"]
    
    let festival: Festival
    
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
                        if !calculateChanges().isEmpty {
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
                    .disabled(calculateChanges().isEmpty)  // Disable "Done" if no changes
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
            HStack {
                Text("Name")
                    .foregroundColor(.gray)
                Spacer()
                TextField("enter name", text: $editedName)
                    .multilineTextAlignment(.trailing)
            }
            
            // MARK: - Contact Section
            Section(header: Text("Contact")) {
                HStack {
                    Text("Phone")
                        .foregroundColor(.gray)
                    Spacer()
                    TextField("", text: $editedPhone)
                        .multilineTextAlignment(.trailing)
                        .keyboardType(.numberPad)
                }
                
                HStack {
                    Text("Email")
                        .foregroundColor(.gray)
                    Spacer()
                    TextField("", text: $editedEmail)
                        .multilineTextAlignment(.trailing)
                }
                
                HStack {
                    Text("Website")
                        .foregroundColor(.gray)
                    Spacer()
                    TextField("", text: $editedWebsite)
                        .multilineTextAlignment(.trailing)
                }
            }
            
            // MARK: - Details Section
            Section(header: Text("Details")) {
                DatePicker("Start Date", selection: $editedStartDate, displayedComponents: .date)
                    .foregroundColor(.gray)
                
                DatePicker("End Date", selection: $editedEndDate, displayedComponents: .date)
                    .foregroundColor(.gray)
                
                DatePicker("Start Time", selection: $editedStartTime, displayedComponents: .hourAndMinute)
                    .foregroundColor(.gray)
                
                DatePicker("End Time", selection: $editedEndTime, displayedComponents: .hourAndMinute)
                    .foregroundColor(.gray)
                
                HStack {
                    Text("Attendance")
                        .foregroundColor(.gray)
                    Spacer()
                    TextField("", text: $editedAttendance)
                        .multilineTextAlignment(.trailing)
                        .keyboardType(.numberPad)
                }
            }
            
            // MARK: - Address Section
            Section(header: Text("Address")) {
                HStack {
                    Text("Street")
                        .foregroundColor(.gray)
                    Spacer()
                    TextField("123 Festival Rd", text: $editedAddress)
                        .multilineTextAlignment(.trailing)
                }
                
                HStack {
                    Text("City")
                        .foregroundColor(.gray)
                    Spacer()
                    TextField("Houston", text: $editedCity)
                        .multilineTextAlignment(.trailing)
                }
                
                HStack {
                    Picker("State", selection: $editedState) {
                        ForEach(states, id: \.self) { state in
                            Text(state)
                        }
                    }
                    .foregroundColor(.gray)
                    .accentColor(.primary)
//                    .pickerStyle(MenuPickerStyle()) // Use a menu-style picker for compact layout
                }
                
                HStack {
                    Text("ZIP")
                        .foregroundColor(.gray)
                    Spacer()
                    TextField("77363", text: $editedZIP)
                        .multilineTextAlignment(.trailing)
                        .keyboardType(.numberPad)
                }
            }
            
            // MARK: - Resources Section
            Section(header: Text("Resources")) {
                HStack {
                    Text("Tickets")
                        .foregroundColor(.gray)
                    Spacer()
                    TextField("URL", text: $editedTickets)
                        .multilineTextAlignment(.trailing)
                }
                
                HStack {
                    Text("Lost & Found")
                        .foregroundColor(.gray)
                    Spacer()
                    TextField("URL", text: $editedLostAndFound)
                        .multilineTextAlignment(.trailing)
                }
            }
            
            // MARK: - Social Section
            Section(header: Text("Social")) {
                HStack {
                    Text("Facebook")
                        .foregroundColor(.gray)
                    Spacer()
                    TextField("", text: $editedFacebook)
                        .multilineTextAlignment(.trailing)
                }
                
                HStack {
                    Text("Instagram")
                        .foregroundColor(.gray)
                    Spacer()
                    TextField("", text: $editedInstagram)
                        .multilineTextAlignment(.trailing)
                }
                
                HStack {
                    Text("X")
                        .foregroundColor(.gray)
                    Spacer()
                    TextField("", text: $editedX)
                        .multilineTextAlignment(.trailing)
                }
                
                HStack {
                    Text("YouTube")
                        .foregroundColor(.gray)
                    Spacer()
                    TextField("", text: $editedYouTube)
                        .multilineTextAlignment(.trailing)
                }
            }
        }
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

//// Bulk update example
//if !changes.isEmpty {
//    let formatter = ISO8601DateFormatter()
//    let currentDate = formatter.string(from: Date())
//    changes["modified"] = currentDate  // Update the 'modified' field
//    
//    // Proceed to update only if there are changes
//    Task {
//        do {
//            // Update all changes at once
//            try await supabase
//                .from("festivals")
//                .update(changes)  // Pass the entire changes dictionary
//                .eq("id", festival.id)
//                .execute()
//            
//            print("Festival updated successfully")
//            // Once the update is done, trigger a refresh of the festivals list
//            await dataManager.loadFestivals()
//            dismiss()
//        } catch {
//            print("Failed to update festival: \(error)")
//        }
//    }
//} else {
//    print("No changes detected. No updates were made.")
//}



//// Original single update code, this works
//// If there are any changes, send the update to Supabase
//if !changes.isEmpty {
//    let formatter = ISO8601DateFormatter()
//    let currentDate = formatter.string(from: Date())
//    changes["modified"] = currentDate  // Update the 'modified' field
//
//    // Proceed to update only if there are changes
//    Task {
//        for (field, value) in changes {
//            do {
//                // Update each field individually in Supabase
//                try await updateFestival(id: festival.id, field: field, value: value as! String)
//                print("Updated \(field) successfully")
//            } catch {
//                print("Failed to update \(field): \(error)")
//            }
//        }
//        // Once all updates are done, trigger a refresh of the festivals list
//        await dataManager.loadFestivals()
//        dismiss() // Dismiss the view after updating
//    }
//} else {
//    print("No changes detected. No updates were made.")
//}
