import SwiftUI
import SDWebImageSwiftUI

struct LogoImage: View {
    let festival: Festival

    var body: some View {
        #if DEBUG && targetEnvironment(simulator)
        if MarketingFestivalFixture.enabled, let real = MarketingFestivalFixture.publishedLogo(for: festival.id) {
            Image(uiImage: real).resizable().scaledToFit()
                .onAppear { UITestFixtures.recordPublishedLogo(festival.id) }
        } else { normalArtwork }
        #else
        normalArtwork
        #endif
    }

    private var normalArtwork: some View {
        let url = imageURL(for: festival, type: .logo)

        return WebImage(url: url) { image in
            image.resizable().scaledToFit()
        } placeholder: {
            Image(FestivalAssetService.shared.fallbackLogoAssetName())
                .resizable()
                .scaledToFit()
        }
    }
}
