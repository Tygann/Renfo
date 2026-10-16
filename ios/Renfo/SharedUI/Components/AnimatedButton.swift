import SwiftUI

struct AnimatedButton: View {
    var title: String
    var icon: String
    var color: Color
    var action: () -> Void
    
    var body: some View {
        Button(action: action) {
            Label(title, systemImage: icon)
                .font(.system(size: 20))
                .symbolEffect(.breathe)
        }
        .tint(color)
        .buttonStyle(.bordered)
        .buttonBorderShape(.capsule)
    }
}

struct AnimatedButton_Previews: PreviewProvider {
    static var previews: some View {
        VStack(spacing: 12) {
            // How to use button
            AnimatedButton(title: "Explore", icon: "arrow.up.right.circle", color: .blue) {
                // Action for the button
                print("Button tapped")
            }
            
            // How to use button
            AnimatedButton(title: "Settings", icon: "gearshape", color: .gray) {
                // Action for the button
                print("Button tapped")
            }
            
            // How to use button
            AnimatedButton(title: "Download", icon: "arrow.down.circle", color: .green) {
                // Action for the button
                print("Button tapped")
            }
        }
    }
}
