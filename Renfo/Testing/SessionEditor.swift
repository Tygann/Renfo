//
//  SessionEditor.swift
//  Django Files
//
//  Created by Michael on 2/15/25.
//

import SwiftUI
import SwiftData

struct SessionEditor: View {
    @Environment(\.modelContext) private var modelContext
    @Environment(\.dismiss) private var dismiss
//    @Query private var items: [DjangoFilesSession]
//    
//    let session: DjangoFilesSession?
//    var onSessionCreated: ((DjangoFilesSession) -> Void)?
//    
//    private var editorTitle: String {
//        session == nil ? "Add Server" : "Edit Server"
//    }
//    
//    @State private var showDuplicateAlert = false
//    
//    private func save() {
//        if let session {
//            session.url = url?.absoluteString ?? ""
//            session.token = token
//            session.auth = false
//        } else {
//            // Check for duplicate URL
//            if items.contains(where: { $0.url == url?.absoluteString }) {
//                // Set the alert state to true to show the alert
//                showDuplicateAlert = true
//                return
//            }
//            
//            let newSession = DjangoFilesSession()
//            newSession.url = url?.absoluteString ?? ""
//            for item in items {
//                item.defaultSession = false
//            }
//            newSession.defaultSession = true
//            newSession.token = token
//            newSession.auth = false
//            modelContext.insert(newSession)
//            do {
//                try modelContext.save()
//                onSessionCreated?(newSession)
//                dismiss() // Dismiss the editor only after successful save
//            } catch {
//                print("Error saving session: \(error)")
//            }
//        }
//    }
    @State private var protocolOption = "https"
    @State private var url: URL? = nil
    @State private var serverURL = ""
    @State private var token: String = ""
    @State private var badURL = false
    @State private var insecureURL = false
    @FocusState private var isURLFieldFocused: Bool
    @State private var selectedProtocol: String = "https"
    let protocols = ["http", "https"]
    
    // Festival Sort Options
    enum ProtocolOption: String, CaseIterable, Identifiable {
        case http, https
        
        var id: Self { self }
        
        var displayName: String {
            switch self {
            case .http: return "http"
            case .https: return "https"
            }
        }
        
        // UserDefaults key for saving the sort option
//        private static let userDefaultsKey = "sortOption"
        
        // Save the current sort option to UserDefaults
//        func saveToUserDefaults() {
//            UserDefaults.standard.set(self.rawValue, forKey: Self.userDefaultsKey)
//        }
        
        // Load the sort option from UserDefaults, or return a default value
//        static func loadFromUserDefaults() -> SortOption {
//            if let rawValue = UserDefaults.standard.string(forKey: userDefaultsKey),
//               let option = SortOption(rawValue: rawValue) {
//                return option
//            }
//            return .name  // Default value if not found
//        }
    }
    let urlStyle = URL.FormatStyle(path: .omitWhen(.path, matches: ["/"]), query: .omitWhen(.query, matches: [""])) // <- Customise your URL Style Format

    var body: some View {
        NavigationStack {
            Form {
                // Test field
//                TextField("df.example.com", text: $serverURL)
                
                TextField("URL", value: $url, format: urlStyle, prompt: Text("URL")) // <- use your custom format here// <- use your custom format here
                                .keyboardType(.URL)
                
                // Server URL
                Section(header: Text("URL")) {
                    HStack {
                        if isURLFieldFocused == false && serverURL == "" {
                            Text("https://")
                        }
                        TextField("df.example.com", text: $serverURL)
                            .keyboardType(.URL)
                            .disableAutocorrection(true)
                            .textInputAutocapitalization(.never)
                            .focused($isURLFieldFocused)
                            .onChange(of: isURLFieldFocused) { wasFocused, isFocused in
                                if isFocused && serverURL == "" {
                                    serverURL = "https://"
                                }
                                if isURLFieldFocused == false && serverURL == "https://" {
                                    serverURL = ""
                                }
                            }
                    }
                }
                
                // Test Picker
                Section(header: Text("URL")) {
                    HStack {
                        Picker("", selection: $selectedProtocol) {
                            ForEach(protocols, id: \.self) { protocols in
                                Text(protocols)
                            }
                        }
                        .labelsHidden()
                        .accentColor(.primary)
                        .pickerStyle(.menu) // Use a menu-style picker for compact layout
                        
                        TextField("df.example.com", text: $serverURL)
                            .keyboardType(.URL)
                            .disableAutocorrection(true)
                            .textInputAutocapitalization(.never)
                        Spacer()
                    }
                }
                
                // Test Menu
                Section(header: Text("URL")) {
                    HStack {
                        Menu {
//                            Picker(selection: $protocolOption) {
                                ForEach(ProtocolOption.allCases) { option in
                                    Text(option.displayName)
                                        .tag(option)
                                }
//                            } label: {
//                                Label("\(protocolOption)", systemImage: "rectangle.grid.1x2")
//                                //                            Text(protocolOption)
//                            }
//                            .pickerStyle(.menu)
                        } label: {
//                            Label("\(protocolOption)://", systemImage: "chevron.down")
//                            Image(systemName: "chevron.down")
                            Text("\(protocolOption)://")
                        }
//                        .labelsHidden()
                        
                        TextField("df.example.com", text: $serverURL)
                            .keyboardType(.URL)
                            .disableAutocorrection(true)
                            .textInputAutocapitalization(.never)
                    }
//                    .labelsHidden()
                }
                
                Section(header: Text("URL")) {
                    TextField("", text: Binding(
                        get: {
                            if url?.scheme == nil || url?.scheme == ""{
                                return ""
                            }
                            return url?.absoluteString ?? ""
                        },
                        set: {
                            let temp = URL(string: $0)
                            if temp?.scheme != nil && temp?.scheme != ""{
                                url = temp
                                insecureURL = (url?.scheme?.lowercased()) == ("http")
                            }
                        }
                    ), prompt:
                                Text(verbatim: "https://df.example.com")
                              
                    )
                    .focused($isURLFieldFocused)
                    .onChange(of: isURLFieldFocused) { wasFocused, isFocused in
                        if isFocused && url == nil {
                            url = URL(string: "https://")
                        }
                    }
                    .disableAutocorrection(true)
                    .textInputAutocapitalization(.never)
                    .accessibilityIdentifier("urlTextField")
                    .keyboardType(.URL)
                }
                if insecureURL {
                    let warningMessage = "⚠️ HTTPS strongly recommend."
                    TextField("", text: Binding(
                            get: { warningMessage },
                            set: { _ in } // Prevents user from modifying the text
                        ))
                        .disabled(true) // Prevents user input
                        .foregroundColor(.red)
                }
            }
            .listSectionSpacing(.compact)
//            .padding(.top, -40)
            
            
//            .toolbar {
//                ToolbarItem(placement: .principal) {
////                    Text(editorTitle)
//                }
//                ToolbarItem(placement: .confirmationAction) {
//                    Button(action:{
//                        // Remove trailing slash if present
//                        if var urlString = url?.absoluteString {
//                            if urlString.hasSuffix("/") {
//                                urlString.removeLast()
//                                url = URL(string: urlString)
//                            }
//                        }
//                        if url != nil {
//                            withAnimation {
////                                save()
//                            }
//                        } else {
//                            badURL.toggle()
//                        }
//                    })
//                    {
////                        Text(editorTitle)
//                    }
//                    .accessibilityIdentifier("serverSubmitButton")
//                    .alert(isPresented: $badURL){
//                        Alert(title: Text("Invalid URL"), message: Text("Invalid URL format or scheme (http or https).\nExample: https://df.myserver.com"))
//                    }
//                }
////                if items.count > 0 {
//                    ToolbarItem(placement: .cancellationAction) {
//                        Button("Cancel", role: .cancel) {
//                            dismiss()
//                        }
//                    }
////                }
//            }
            .onAppear {
//                if let session {
//                    // Edit the incoming animal.
//                    url = URL(string: session.url)
//                }
            }
//            .alert(isPresented: $showDuplicateAlert) {
//                Alert(
//                    title: Text("Duplicate URL"),
//                    message: Text("A session with this URL already exists."),
//                    dismissButton: .default(Text("OK"))
//                )
//            }
        }
    }
}

// MARK: - Preview
#Preview {
    NavigationStack {
        SessionEditor()
    }
}
