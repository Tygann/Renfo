import SwiftUI
//import MessageUI

struct AboutView: View {
    @State private var showMailView = false
//    @State private var isSpinning = false
    let version = Bundle.main.infoDictionary?["CFBundleShortVersionString"] as! String
    let build = Bundle.main.infoDictionary?["CFBundleVersion"] as! String
        
    var body: some View {
        List {
            // Header
            Section {
                VStack {
                    Image("RenfoLogo") // Replace "appIcon" with the name of your app's icon asset
                        .resizable()
                        .frame(width: 120, height: 120)
//                        .foregroundStyle(.purple.gradient)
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
                    
                    Text("Version \(version)")
                        .font(.caption)
                        .foregroundColor(.secondary)
                }
            }
            .frame(maxWidth: .infinity)
            .listRowBackground(Color.clear)
            
//            Spacer()
//                .listRowBackground(Color.clear)
            
            // About Description
            Section {
                HStack {
                    Spacer()
                    
                    Text("Renfo is your ultimate companion for exploring the enchanting world of Renaissance Festivals, designed by a passionate fair goer just like yourself.")
                        .multilineTextAlignment(.center)
                    
                    Spacer()
                }
            }
//            .listRowInsets(EdgeInsets())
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
            
            // Footer Section
            Section {
                // Social Buttons
                HStack {
                    Button(action: {
                        if let url = URL(string: "https://renfo.framer.website") {
                            UIApplication.shared.open(url)
                        }
                    }) {
                        Label {
                            Text("")
                        } icon: {
                            Image(systemName: "safari")
                        }
                    }
                    
                    Button(action: {
                        if let url = URL(string: "https://www.x.com/RenfoApp") {
                            UIApplication.shared.open(url)
                        }
                    }) {
                        Label {
                            Text("")
                        } icon: {
                            Image("x")
                        }
                    }
                }
                
                VStack {
                    // Apple Weather Attribution
                    HStack {
                        Text("Weather powered by:")
                            .foregroundColor(.secondary)
                        
                        Link(" Weather", destination: URL(string: "https://weatherkit.apple.com/legal-attribution.html")!)
                    }
                    .font(.footnote)
                    
                    // Renfo Copyright
                    Text("© 2025 Renfo. All rights reserved.")
                        .font(.footnote)
                        .foregroundColor(.secondary)
                }
            }
            .frame(maxWidth: .infinity)
            .listRowBackground(Color.clear)
            .listRowSeparator(.hidden)
        }
        .frame(maxHeight: .infinity)
        .navigationBarTitle("About", displayMode: .inline)
        .scrollBounceBehavior(.basedOnSize, axes: [.vertical])
        .sheet(isPresented: $showMailView) {
            MailView(
                recipients: ["support@renfo.app"],
                subject: "Support Request",
                body: """
                Version: \(version)
                Build: \(build)
                Device: \(UIDevice.current.name)
                iOS: \(UIDevice.current.systemVersion)
                
                Please describe your issue or request:
                """
            )
        }
    }
}

// MARK: - Preview Provider
#Preview {
    NavigationStack {
        AboutView()
    }
}

