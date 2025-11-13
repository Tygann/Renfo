import SwiftUI
import SDWebImageSwiftUI

// MARK: - LogoImage (moved out of ImageManager)
struct LogoImage: View {
    let festival: Festival

    var body: some View {
        let url = imageURL(for: festival, type: .logo)
        
        WebImage(url: url) { image in
            image.resizable().scaledToFit()
        } placeholder: {
            Image(systemName: "crown.fill")
                .resizable()
                .scaledToFit()
                .padding(4)
                .opacity(0.1)
        }
    }
}
