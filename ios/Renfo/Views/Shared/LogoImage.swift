import SwiftUI
import SDWebImageSwiftUI

struct LogoImage: View {
    let festival: Festival

    var body: some View {
        let url = imageURL(for: festival, type: .logo)

        WebImage(url: url) { image in
            image.resizable().scaledToFit()
        } placeholder: {
            Image(FestivalAssetService.shared.fallbackLogoAssetName())
                .resizable()
                .scaledToFit()
        }
    }
}
