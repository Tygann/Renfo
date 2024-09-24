import SwiftUI

// Extension to dismiss the keyboard when tapping outside of text fields
extension View {
    func hideKeyboardWhenTappedAround() -> some View {
        self.onTapGesture {
            dismissKeyboard()
        }
    }
    
    // Function to dismiss the keyboard
    func dismissKeyboard() {
        UIApplication.shared.sendAction(#selector(UIResponder.resignFirstResponder), to: nil, from: nil, for: nil)
    }
}
