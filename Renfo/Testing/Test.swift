import SwiftUI

struct ContentView2: View {
    
    @State var toggleOn = false
    
    var body: some View {
        ZStack {
            // Background color changes based on toggle state
            Color(toggleOn ? #colorLiteral(red: 0.9803921569, green: 0.9803921569, blue: 0.9803921569, alpha: 1) : #colorLiteral(red: 0.2235294118, green: 0.2392156863, blue: 0.2784313725, alpha: 1))
                .ignoresSafeArea()
            
            VStack {
                // Logo with flipping animation
                ZStack {
                    Image("RenfoLogo-Gold")
                        .resizable()
                        .opacity(toggleOn ? 1 : 0)
                        .rotation3DEffect(
                            .degrees(toggleOn ? 0 : -180),
                            axis: (x: 0.0, y: 1.0, z: 0.0)
                        )
                    Image("RenfoLogo")
                        .resizable()
                        .opacity(toggleOn ? 0 : 1)
                        .rotation3DEffect(
                            .degrees(toggleOn ? 180 : 0),
                            axis: (x: 0.0, y: 1.0, z: 0.0)
                        )
                }
                .frame(width: 40, height: 40)
                .padding(24)
                
                // Text descriptions
                Text("Customize")
                    .foregroundColor(Color(toggleOn ? #colorLiteral(red: 0.137254902, green: 0.137254902, blue: 0.1411764706, alpha: 1) : #colorLiteral(red: 0.8470588235, green: 0.8549019608, blue: 0.8745098039, alpha: 1)))
                    .font(.title2)
                    .fontWeight(.bold)
                
                Text("Choose your default appearance.")
                    .foregroundColor(Color(toggleOn ? #colorLiteral(red: 0.2196078431, green: 0.2274509804, blue: 0.2549019608, alpha: 1) : #colorLiteral(red: 0.6196078431, green: 0.6470588235, blue: 0.7019607843, alpha: 1)))
                    .font(.body)
                
                Capsule()
//                    .fill(.black.opacity(0.5))
                    .fill(.gray.opacity(0.1))
                    .frame(width: 200, height: 44)
                    .overlay {
                        Capsule()
                            .fill(.black.opacity(0.5))
//                            .fill(.gray.opacity(0.1))
                            .padding(.horizontal, 40)
                            .offset(x: toggleOn ? 60 : -60) // Adjust the offset for the capsule
                            .overlay {
                                HStack {
                                    Text("Light")
                                        .foregroundColor(toggleOn ? .gray : .black)
                                        .frame(maxWidth: .infinity)
                                    
                                    Text("Dark")
                                        .foregroundColor(toggleOn ? .black : .gray)
                                        .frame(maxWidth: .infinity)
                                }
                            }
                        
                    }
                    .onTapGesture {
                        withAnimation {
                            self.toggleOn.toggle()
                        }
                    }
            }
        }
    }
}

struct ContentView2_Previews: PreviewProvider {
    static var previews: some View {
        ContentView2()
    }
}
