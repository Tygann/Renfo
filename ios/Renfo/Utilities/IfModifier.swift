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
