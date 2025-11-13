import SwiftUI
import SDWebImageSwiftUI

// MARK: - ImageLoader (moved out of ImageManager)
struct ImageLoader: View {
    let festival: Festival
    let type: ImageType

    var body: some View {
        let url = imageURL(for: festival, type: type)
        
        WebImage(url: url)
            .resizable()
            .indicator(.activity)
//            .indicator(Indicator.progress)
            .scaledToFit()
    }
}
