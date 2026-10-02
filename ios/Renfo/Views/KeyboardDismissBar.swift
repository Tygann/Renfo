import SwiftUI

// Share focus with descendant inputs while keeping the dismissal bar attached
// to the editor's NavigationStack, including pushed opening-day forms.
private struct KeyboardDismissFocusKey: EnvironmentKey {
    static let defaultValue: FocusState<Bool>.Binding? = nil
}
extension EnvironmentValues {
    var keyboardDismissFocus: FocusState<Bool>.Binding? {
        get { self[KeyboardDismissFocusKey.self] }
        set { self[KeyboardDismissFocusKey.self] = newValue }
    }
}
private struct KeyboardDismissBar: ViewModifier {
    let title: String
    let symbol: String?
    @FocusState private var focused: Bool
    func body(content: Content) -> some View {
        content.environment(\.keyboardDismissFocus, $focused)
            .safeAreaBar(edge: .bottom, spacing: 0) {
                if focused {
                    HStack {
                        Spacer()
                        Button { focused = false } label: {
                            Group {
                                if let symbol { Label(title, systemImage: symbol) }
                                else { Text(title) }
                            }
                            .frame(minWidth: 44, minHeight: 44).contentShape(Rectangle())
                        }.buttonStyle(.borderless)
                    }.padding(.horizontal)
                }
            }
    }
}
private struct KeyboardDismissInput: ViewModifier {
    @Environment(\.keyboardDismissFocus) private var focus
    @ViewBuilder func body(content: Content) -> some View {
        if let focus { content.focused(focus) }
        else { content }
    }
}
extension View {
    func keyboardDismissBar(_ title: String = "Done", symbol: String? = nil) -> some View {
        modifier(KeyboardDismissBar(title: title, symbol: symbol))
    }
    func keyboardDismissInput() -> some View { modifier(KeyboardDismissInput()) }
}
