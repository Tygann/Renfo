import SwiftUI
import MessageUI

struct AboutView: View {
    @State private var showMailView = false
    @State private var mailResult: Result<MFMailComposeResult, Error>? = nil
//    @State private var isSpinning = false
    
    var body: some View {
        List {
            // Header
            Section {
                VStack {
                    Image("RenfoLogo") // Replace "appIcon" with the name of your app's icon asset
                        .resizable()
                        .frame(width: 120, height: 120)
//                        .rotation3DEffect(
//                            .degrees(isSpinning ? 360 : 0),
//                            axis: (x: 0.0, y: 1.0, z: 0.0)
//                        ) // 3D rotation effect for flipping animation
//                        .animation(
//                            .linear(duration: 2).repeatForever(autoreverses: false),
//                            value: isSpinning
//                        ) // Continuous animation
//                        .onAppear {
//                            isSpinning = true // Start the animation when the view appears
//                        }
                    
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
                    self.showMailView.toggle()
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
        .sheet(isPresented: $showMailView) {
            MailView(result: self.$mailResult,
                     recipients: ["support@renfo.com"],
                     subject: "Support Request",
                     body: "Request Details:")
        }
    }
}

// MARK: - Preview Provider
#Preview {
    NavigationStack {
        AboutView()
    }
}
