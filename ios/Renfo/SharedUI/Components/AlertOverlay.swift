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


// Native, non-interactive confirmation HUD. Keep the legacy AlertOverlay
// above unchanged for its existing consumers. This is the stock SwiftUI
// presentation used for confirmed actions, including Guild preferences.
struct TransientSuccessHUD: View {
    let message: String
    var accessibilityID = "feedback.success"
    @Environment(\.dynamicTypeSize) private var typeSize
    @Environment(\.accessibilityReduceMotion) private var reduceMotion

    private var content: some View {
        let layout = typeSize.isAccessibilitySize
            ? AnyLayout(VStackLayout(spacing: 8))
            : AnyLayout(HStackLayout(spacing: 10))
        return layout {
            Image(systemName: "checkmark.circle.fill")
                .font(.system(size: 24))
                .foregroundStyle(.green)
                .accessibilityHidden(true)
            Text(message)
                .font(.subheadline.weight(.semibold))
                .foregroundStyle(.primary)
                .multilineTextAlignment(typeSize.isAccessibilitySize ? .center : .leading)
                .fixedSize(horizontal: false, vertical: true)
        }
        .padding(.horizontal, 16)
        .padding(.vertical, typeSize.isAccessibilitySize ? 8 : 4)
    }

    var body: some View {
        Group {
            if typeSize.isAccessibilitySize {
                content.glassEffect(.regular, in: .rect(cornerRadius: 22))
            } else {
                content.glassEffect(.regular, in: .capsule)
            }
        }
        .accessibilityElement(children: .combine)
        .accessibilityLabel(message)
        .accessibilityIdentifier(accessibilityID)
        .padding(.horizontal, 16)
        .padding(.bottom, 8)
        .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .bottom)
        .allowsHitTesting(false)
        .transition(reduceMotion ? .opacity : .move(edge: .bottom).combined(with: .opacity))
    }
}
