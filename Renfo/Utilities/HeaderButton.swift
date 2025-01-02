import SwiftUI

struct HeaderButton: View {
    let systemImage: String
    let name: String
    let padding: CGFloat
    let action: () -> Void
    
    var body: some View {
        Button(action: action) {
            VStack {
                Image(systemName: systemImage)
                    .resizable()
                    .scaledToFit()
                    .padding(.vertical, padding)
                Text(name)
                    .font(.caption2)
                    .fontWeight(.semibold)
                    .fontDesign(.rounded)
            }
            .foregroundStyle(.white)
            .frame(height: 40)
            .frame(maxWidth: .infinity)
        }
        .tint(.secondary)
        .buttonStyle(.bordered)
        .buttonBorderShape(.roundedRectangle)
    }
}

// MARK: - Preview Provider
#Preview {
    // How to use button
    HeaderButton(systemImage: "phone.fill", name: "Call", padding: 2) {
        // Action for the button
        print("Button tapped")
    }
}

