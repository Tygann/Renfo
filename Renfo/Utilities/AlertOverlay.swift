import SwiftUI

// MARK: - AlertOverlay View
struct AlertOverlay: View {
    let message: String
    
    var body: some View {
        Text(message)
            .font(.system(.body, design: .rounded, weight: .semibold))
            .padding()
            .background(.ultraThinMaterial)
            .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
            .padding(.bottom)
            .shadow(radius: 5)
            .transition(.move(edge: .bottom))
            .frame(maxHeight: .infinity, alignment: .bottom)
    }
}
