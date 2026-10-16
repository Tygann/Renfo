import SwiftUI

// MARK: - ImageButton (moved out of ImageManager)
struct ImageButton: View {
    let festival: Festival
    let type: ImageType
    let label: String
    let systemImage: String

    @State private var showImageViewer = false
    @Namespace var animation

    var body: some View {
        Button(action: { self.showImageViewer = true }) {
            Label { Text(label).foregroundColor(.primary) } icon: { Image(systemName: systemImage) }
        }
        .matchedTransitionSource(id: "map", in: animation)
        .fullScreenCover(isPresented: $showImageViewer) {
            NavigationStack {
                SwiftUIImageViewer(imageView: ImageLoader(festival: festival, type: type))
                    .toolbar {
                        ToolbarItem(placement: .navigationBarLeading) {
                            Button(role: .close) { showImageViewer = false }
                        }
                    }
                    .background(Color(UIColor.systemBackground))
            }
            .navigationTransition(.zoom(sourceID: "map", in: animation))
        }
    }
}
