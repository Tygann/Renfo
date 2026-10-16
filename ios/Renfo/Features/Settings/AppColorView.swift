import SwiftUI

// MARK: - App Color Selection View
struct AppColorView: View {
    @EnvironmentObject var appColorManager: AppColorManager
    @State private var selectedColor = AppColor.default
    
    var body: some View {
        List {
//            Section(header: Text("App Color")) {
            Section {
                ForEach(AppColor.allCases) { color in
                    Button(action: {
                        selectedColor = color
                        appColorManager.updateColor(to: color) // Update the color in the AppColorManager
                    }) {
                        HStack {
                            Circle()
                                .fill(color.color)
                                .frame(width: 24, height: 24)
                            Text(color.rawValue.capitalized)
                            Spacer()
                            if color == selectedColor {
                                Image(systemName: "checkmark")
                            }
                        }
                        .foregroundColor(.primary)
                    }
                }
            }
        }
        .navigationBarTitle("App Color", displayMode: .inline)
        .onAppear {
            selectedColor = appColorManager.appColor // Initialize with the stored color
        }
    }
}

// MARK: - Preview Provider
#Preview {
    NavigationStack {
        AppColorView()
            .environmentObject(AppColorManager())
    }
}
