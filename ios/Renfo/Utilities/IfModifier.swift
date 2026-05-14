import SwiftUI

// MARK: - If Modifier
extension View {
    @ViewBuilder
    func `if`<Content: View>(_ condition: Bool, transform: (Self) -> Content) -> some View {
        if condition {
            transform(self)
        } else {
            self
        }
    }
}

// Example Usage
// .if(horizontalSizeClass == .compact) { view in
//     view
// }

// MARK: - Glass Effect If Available
struct GlassEffectIfAvailable: ViewModifier {
    func body(content: Content) -> some View {
        if #available(iOS 26.0, *) {
            content.glassEffect()
        } else {
            content
        }
    }
}

// Example Usage
// .modifier(GlassEffectIfAvailable())

// MARK: - Tilt 3D Effect
struct Tilt3DEffect: ViewModifier {
    @State private var rotationX: Double = 0
    @State private var rotationY: Double = 0

    func body(content: Content) -> some View {
        content
            .rotation3DEffect(.degrees(rotationX), axis: (x: 1, y: 0, z: 0), perspective: 0.7)
            .rotation3DEffect(.degrees(rotationY), axis: (x: 0, y: 1, z: 0), perspective: 0.7)
            .gesture(
                DragGesture()
                    .onChanged { value in
                        rotationY = Double(value.translation.width / 10)
                        rotationX = Double(-value.translation.height / 10)
                    }
                    .onEnded { _ in
                        withAnimation(.spring(response: 0.35, dampingFraction: 0.75)) {
                            rotationX = 0
                            rotationY = 0
                        }
                    }
            )
    }
}

extension View {
    func tilt3D() -> some View {
        modifier(Tilt3DEffect())
    }
}
