import SwiftUI

struct FantasyCardView: View {
    @State private var dynamicColor: Color = .gray // Default color
    
    //    var name: String = "Texas Renaissance Festival"
    var level: Int = 50 // Level Indicator
    var backgroundImage: Image = Image("trfbg")
    //    var logoImage: Image = Image("trflogo")
    var description: String = "The largest renaissance festival in the U.S., featuring over 500,000 visitors annually. Step into an immersive world of knights, artisans, and medieval magic!"
    var specialText: String = "Festival" // Text below the image
    
    let festival: Festival
    
    var body: some View {
        VStack(spacing: 0) {
            // MARK: - Square Image Section
            ZStack {
                // Background Image
                backgroundImage
                    .resizable()
                //                        .scaledToFill() // Ensures zoom effect and fills the frame
                    .frame(height: 300) // Enforce section height
                    .scaledToFit()
                //                        .clipped() // Crops the overflowing sides
                
                // Foreground Image Logo
                //                    logoImage
                LogoImage(festival: festival)
                //                        .resizable()
                //                        .scaledToFill()
                    .frame(width: 160, height: 160)
                    .clipShape(Circle())
                    .shadow(radius: 5)
                    .onAppear {
                        // Fetch the average color of the festival logo
                        if let url = imageURL(for: festival, type: .logo) {
                            averageColorFromURL(url) { color in
                                if let color = color {
                                    dynamicColor = Color(uiColor: color) // Update the dynamic color
                                    //                        print("Fetching color for URL: \(url)")
                                    //                        print("Computed color: \(color)")
                                }
                            }
                        }
                    }
                
            }
            .frame(maxWidth: .infinity)
            .frame(height: 300)
            
            // MARK: - Name Section
            //                Text(name)
            Text(festival.name)
                .frame(maxWidth: .infinity)
                .frame(height: 30)
                .bold()
                .shadow(radius: 10)
                .background(.ultraThinMaterial)
                .blendMode(.overlay)
                .shadow(radius: 5)
                .overlay(
                    RoundedRectangle(cornerRadius: 3)
                        .stroke(lineWidth: 2)
                        .blendMode(.overlay)
                )
            
            // MARK: - Details Section
            VStack {
                // Location
                Text("🏰 Renaissance Faire - Texas, USA")
                Spacer()
                
                // Features
                HStack {
                    Text("⚔️ Jousting")
                    Text("🎭 Acts")
                    Text("🏕️ Camping")
                }
                Spacer()
                
                // Description
                Text(description)
                Spacer()
                
                HStack {
                    Text("RF-1982")
                    Spacer()
                    Text("Renfo 2025")
                }
            }
            .padding(10)
            .frame(maxWidth: .infinity)
            .frame(height: 300)
            .background(
                RadialGradient(
//                    colors: [.primary.opacity(0.2), dynamicColor],
                    colors: [dynamicColor, dynamicColor],
                    center: .center,
                    startRadius: 0,
                    endRadius: max(UIScreen.main.bounds.width, UIScreen.main.bounds.height) / 2
                )
            )
        }
        .overlay(alignment: .topLeading) {
            Circle()
                .fill(Color.brown) // Fantasy-style background
                .frame(width: 40, height: 40)
                .overlay(
                    Circle()
                    //                        .stroke(lineWidth: 2)
                        .stroke(.ultraThinMaterial, lineWidth: 4)
                    //                        .blendMode(.overlay)
                )
                .shadow(radius: 5)
            
            Text("\(level)")
                .bold()
                .blendMode(.overlay)
        }
//        .backgroundStyle(dynamicColor)
        .background(
            RoundedRectangle(cornerRadius: 10)
                .fill(dynamicColor)
        )
//        .background(
//            RadialGradient(
//                colors: [dynamicColor, .primary.opacity(0.2)],
//                center: .center,
//                startRadius: 0,
//                endRadius: max(UIScreen.main.bounds.width, UIScreen.main.bounds.height) / 2
//            )
//        )
        .overlay(
            RoundedRectangle(cornerRadius: 5)
                .stroke(.ultraThinMaterial, lineWidth: 10)
            //                .blendMode(.overlay)
        )
    }
}

struct FantasyCardView_Previews: PreviewProvider {
    static var previews: some View {
        FantasyCardView(festival: .sample)
//            .preferredColorScheme(.dark)
            .padding(.horizontal, 5)
    }
}
