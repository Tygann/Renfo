import SwiftUI

struct AboutView: View {
    var body: some View {
        List {
            // Header
            Section {
                VStack {
                    Image("RenfoLogo") // Replace "appIcon" with the name of your app's icon asset
                        .resizable()
                        .frame(width: 120, height: 120)
                    
                    Text("Renfo")
                        .font(.largeTitle)
                        .fontWeight(.bold)
                    
                    Text("Version 1.0.0") // Replace with dynamic version if needed
                        .font(.caption)
                        .foregroundColor(.secondary)
                }
            }
            .frame(maxWidth: .infinity)
            .listRowBackground(Color.clear)
            
            // About Description
            Section {
                Text("Renfo is your ultimate companion for exploring the enchanting world of Renaissance Festivals, designed by a passionate fair goer just like yourself.")
                    .multilineTextAlignment(.center)
            }
            .listRowInsets(EdgeInsets())
            .listRowBackground(Color.clear)
            
            Spacer()
                .listRowBackground(Color.clear)
            
            // Email Support Button
            Section {
                Button(action: {
                    print("Email Support action to be implemented.")
                }) {
                    Label {
                        Text("Contact Support")
                            .foregroundColor(.primary)
                    } icon: {
                        Image(systemName: "exclamationmark.bubble")
                    }
                }
            }
            
            // Copyright Section
            Section {
                Text("© 2024 Renfo. All rights reserved.")
                    .font(.footnote)
                    .foregroundColor(.secondary)
            }
            .frame(maxWidth: .infinity)
            .listRowBackground(Color.clear)
        }
        .navigationBarTitle("About", displayMode: .inline)
    }
}

// MARK: - Preview Provider
#Preview {
    NavigationStack {
        AboutView()
    }
}
