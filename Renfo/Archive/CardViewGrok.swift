import SwiftUI

struct FantasyCardTemplate: View {
    // Customizable properties
    var artwork: Image? = nil
    var description: String = "Card description goes here."
    var might: Int = 10
    var vitality: Int = 10

    // Color scheme
    private let frameColor = LinearGradient(
        gradient: Gradient(colors: [Color.gray, Color.white]),
        startPoint: .top,
        endPoint: .bottom
    )
    private let textBackgroundColor = Color(white: 0.9)
    private let gemColors = [Color.red, Color.orange, Color.yellow, Color.green, Color.blue, Color.purple]

    var body: some View {
        ZStack {
            // Dark background to emphasize the card
            Color.black
                .edgesIgnoringSafeArea(.all)

            // Card frame with metallic texture
            RoundedRectangle(cornerRadius: 10)
                .fill(frameColor)
                .frame(width: 300, height: 420)
                .shadow(color: Color.black.opacity(0.5), radius: 5, x: 0, y: 5)

            // Main content
            VStack(spacing: 10) {
                // Top emblem with ribbon
                ZStack {
                    Circle()
                        .fill(LinearGradient(
                            gradient: Gradient(colors: [.white, .gray]),
                            startPoint: .top,
                            endPoint: .bottom
                        ))
                        .frame(width: 50, height: 50)
                    BannerShape()
                        .fill(Color.red) // Replace with rainbow gradient or image for more flair
                        .frame(width: 60, height: 20)
                        .offset(y: 25)
                }
                .offset(x: -120, y: -190) // Positioned at top-left corner

                // Artwork area
                Group {
                    if let artwork = artwork {
                        artwork
                            .resizable()
                            .scaledToFit()
                    } else {
                        Rectangle()
                            .fill(Color.black)
                    }
                }
                .frame(width: 280, height: 200)

                // Text area with description
                ZStack {
                    Rectangle()
                        .fill(textBackgroundColor)
                        .frame(width: 280, height: 100)
                    Text(description)
                        .font(.body)
                        .multilineTextAlignment(.center)
                        .padding()
                    // Uncomment and replace with your pattern image asset
                    // Image("vine_pattern")
                    //     .opacity(0.3)
                }

                // Attribute section with gem
                HStack {
                    Text("MIGHT: \(might)")
                        .font(.headline)
                        .foregroundColor(.white)
                    Spacer()
                    Circle()
                        .fill(RadialGradient(
                            gradient: Gradient(colors: gemColors),
                            center: .center,
                            startRadius: 0,
                            endRadius: 10
                        ))
                        .frame(width: 20, height: 20)
                    Spacer()
                    Text("VITALITY: \(vitality)")
                        .font(.headline)
                        .foregroundColor(.white)
                }
                .padding(.horizontal)
                .frame(width: 280)
            }
            .frame(width: 300, height: 420)
            .clipped()
        }
    }
}

// Custom shape for the ribbon/banner
struct BannerShape: Shape {
    func path(in rect: CGRect) -> Path {
        var path = Path()
        path.move(to: CGPoint(x: 0, y: 0))
        path.addLine(to: CGPoint(x: rect.width, y: 0))
        path.addLine(to: CGPoint(x: rect.width - 10, y: rect.height / 2))
        path.addLine(to: CGPoint(x: rect.width, y: rect.height))
        path.addLine(to: CGPoint(x: 0, y: rect.height))
        path.addLine(to: CGPoint(x: 10, y: rect.height / 2))
        path.closeSubpath()
        return path
    }
}

// Preview provider
struct FantasyCardTemplate_Previews: PreviewProvider {
    static var previews: some View {
        FantasyCardTemplate()
    }
}
