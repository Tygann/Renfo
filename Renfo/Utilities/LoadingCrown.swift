import SwiftUI

struct LoadingCrown: View {
    @State private var isSpinning = false

    var body: some View {
        // Spinning crown animation
        Image(systemName: "crown.fill")
            .frame(maxWidth: .infinity)
            .font(.system(size: 50)) // Adjust the size as needed
            .foregroundStyle(.ultraThinMaterial)
            .rotationEffect(Angle(degrees: isSpinning ? 360 : 0))
            .animation(.linear(duration: 2).repeatForever(autoreverses: false), value: isSpinning)
            .onAppear {
                isSpinning = true
            }
    }
}

// MARK: - Preview Provider
#Preview {
    LoadingCrown()
}
