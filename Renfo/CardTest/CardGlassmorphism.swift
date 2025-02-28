import SwiftUI

struct Glassmorphism: View {
    var body: some View {
        ZStack() {
            LinearGradient(gradient: Gradient(colors: [.purple, .pink.opacity(0.3), .pink]), startPoint: .topLeading, endPoint: .bottomTrailing).edgesIgnoringSafeArea(.all)
            
//            Image("trfbg")
            
            RoundedRectangle(cornerRadius: 10)
                .foregroundColor(.white).opacity(0.3)
                .frame(width: 380, height: 480)
                .shadow(color: Color.black.opacity(0.05), radius: 10, x: 0, y: 10)
                .blur(radius: 10)
                .overlay(
                    RoundedRectangle(cornerRadius: 10, style: .continuous)
                        .stroke(lineWidth: 3)
                        .blendMode(.overlay)
                )

            VStack{
                Image("RenfoLogo")
                    .resizable()
                    .scaledToFit()
                    .frame(width: 300, height: 100, alignment: .center)
                Text("Texas ren faire")
                    .bold()
            }
            .blendMode(.overlay)
        }
    }
}

#Preview {
    Glassmorphism()
}
