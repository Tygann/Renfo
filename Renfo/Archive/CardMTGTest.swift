import SwiftUI

/// A simplified card layout with minimal styling and no extra options.
public struct CardOneSimplified: View {
    
    public init() {}
    
    public var body: some View {
        ZStack {
            // Outer border
            Rectangle()
                .frame(maxWidth: 420, maxHeight: 650)
                .cornerRadius(15)
                .foregroundColor(.black)
                .shadow(color: .red, radius: 5)
            
            // Card background
            Rectangle()
                .frame(maxWidth: 380, maxHeight: 610)
                .cornerRadius(15)
                .foregroundColor(.gray)
            
            VStack(spacing: 0) {
                // NAME BAR
                ZStack {
                    Rectangle()
                        .frame(maxWidth: 375, maxHeight: 40)
                        .cornerRadius(15)
                        .foregroundColor(.red)
                        .shadow(color: .black, radius: 5)
                    
                    Rectangle()
                        .frame(maxWidth: 365, maxHeight: 30)
                        .cornerRadius(10)
                        .foregroundColor(.white)
                    
                    Text("Card Title")
                        .font(.headline)
                        .foregroundColor(.black)
                }
                
                // ART AREA
                ZStack {
                    Rectangle()
                        .frame(maxWidth: 365, maxHeight: 300)
                        .cornerRadius(15)
                        .foregroundColor(.red)
                        .shadow(color: .black, radius: 5)
                    
                    Rectangle()
                        .frame(maxWidth: 350, maxHeight: 285)
                        .cornerRadius(15)
                        .foregroundColor(.white)
                    
                    Text("Art Placeholder")
                        .foregroundColor(.black)
                }
                
                // TYPE BAR
                ZStack {
                    Rectangle()
                        .frame(maxWidth: 375, maxHeight: 40)
                        .cornerRadius(15)
                        .foregroundColor(.red)
                        .shadow(color: .black, radius: 5)
                    
                    Rectangle()
                        .frame(maxWidth: 365, maxHeight: 30)
                        .cornerRadius(10)
                        .foregroundColor(.white)
                    
                    Text("Type - Subtype")
                        .font(.headline)
                        .foregroundColor(.black)
                }
                
                // TEXT AREA
                ZStack {
                    Rectangle()
                        .frame(maxWidth: 365, maxHeight: 215)
                        .cornerRadius(15)
                        .foregroundColor(.red)
                        .shadow(color: .black, radius: 5)
                    
                    Rectangle()
                        .frame(maxWidth: 350, maxHeight: 200)
                        .cornerRadius(15)
                        .foregroundColor(.white)
                    
                    Text("Card Text")
                        .foregroundColor(.black)
                        .multilineTextAlignment(.center)
                }
            }
            
            // POWER / TOUGHNESS
            ZStack {
                Rectangle()
                    .frame(maxWidth: 60, maxHeight: 35)
                    .cornerRadius(8)
                    .foregroundColor(.red)
                    .shadow(color: .black, radius: 5)
                
                Rectangle()
                    .frame(maxWidth: 55, maxHeight: 30)
                    .cornerRadius(5)
                    .foregroundColor(.white)
                
                Text("1/1")
                    .font(.headline)
                    .foregroundColor(.black)
            }
            .offset(x: 165, y: 295)
            
            // COLLECTOR # / ARTIST
            VStack(alignment: .leading) {
                Text("074/151")
                    .font(.caption2)
                    .foregroundColor(.white)
                Text("Artist: Name")
                    .font(.caption2)
                    .foregroundColor(.white)
            }
            .offset(x: -110, y: 315)
            
            // TRADEMARK / WEBSITE
            VStack(alignment: .trailing) {
                Text("™ & © 2023 CompanyName")
                    .font(.caption2)
                    .foregroundColor(.white)
                Text("website.com")
                    .font(.caption2)
                    .foregroundColor(.white)
            }
            .offset(x: 60, y: 315)
            
            // HOLO STAMP (Placeholder)
            Ellipse()
                .frame(width: 25, height: 16)
                .foregroundColor(.gray)
                .offset(y: 315)
        }
    }
}

// Optional preview
struct CardOneSimplified_Previews: PreviewProvider {
    static var previews: some View {
        CardOneSimplified()
    }
}
