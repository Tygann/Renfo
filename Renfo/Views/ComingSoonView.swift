import Foundation
import SwiftUI

struct ComingSoonView: View {
    var body: some View {
        Image(systemName: "timelapse")
            .font(.system(size: 64))
            .symbolRenderingMode(.multicolor)
//            .symbolEffect(.variableColor)
            .symbolEffect(.variableColor.iterative)
//            .symbolEffect(.variableColor.hideInactiveLayers.reversing)
        Text("Coming Soon")
    }
}

// MARK: - Preview Provider
struct ComingSoonView_Previews: PreviewProvider {
    static var previews: some View {
        NavigationStack {
            ComingSoonView()
        }
    }
}
