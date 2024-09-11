import SwiftUI
import SDWebImageSwiftUI

public struct SwiftUIImageViewer<Content: View>: View {
    let imageView: Content

    @State private var scale: CGFloat = 1
    @State private var lastScale: CGFloat = 1

    @State private var offset: CGPoint = .zero
    @State private var lastTranslation: CGSize = .zero

    @State private var dismissOffset: CGFloat = 0

    public init(imageView: Content) {
        self.imageView = imageView
    }

    public var body: some View {
        GeometryReader { proxy in
            ZStack {
                imageView
                    .scaleEffect(scale)
                    .offset(x: offset.x, y: offset.y + dismissOffset)
                    .gesture(makeDragGesture(size: proxy.size))
                    .gesture(makeMagnificationGesture(size: proxy.size))
                    .gesture(makeDoubleTapGesture())
                    .gesture(makeSwipeToDismissGesture())
            }
            .frame(maxWidth: .infinity, maxHeight: .infinity)
            .edgesIgnoringSafeArea(.all)
        }
    }

    private func makeMagnificationGesture(size: CGSize) -> some Gesture {
        MagnificationGesture()
            .onChanged { value in
                let delta = value / lastScale
                lastScale = value

                if abs(1 - delta) > 0.01 {
                    scale *= delta
                }
            }
            .onEnded { _ in
                lastScale = 1
                if scale < 1 {
                    withAnimation {
                        scale = 1
                    }
                }
                adjustMaxOffset(size: size)
            }
    }

    private func makeDragGesture(size: CGSize) -> some Gesture {
        DragGesture()
            .onChanged { value in
                let diff = CGPoint(
                    x: value.translation.width - lastTranslation.width,
                    y: value.translation.height - lastTranslation.height
                )
                offset = .init(x: offset.x + diff.x, y: offset.y + diff.y)
                lastTranslation = value.translation
            }
            .onEnded { _ in
                adjustMaxOffset(size: size)
            }
    }

    private func makeDoubleTapGesture() -> some Gesture {
        TapGesture(count: 2)
            .onEnded {
                withAnimation {
                    scale = (scale == 1) ? 2 : 1 // Toggle between 1x and 2x zoom
                    offset = .zero // Reset offset on zoom
                }
            }
    }

    private func makeSwipeToDismissGesture() -> some Gesture {
        DragGesture()
            .onChanged { value in
                // Only consider vertical swipes for dismiss
                if abs(value.translation.height) > abs(value.translation.width) {
                    dismissOffset = value.translation.height
                }
            }
            .onEnded { value in
                if abs(value.translation.height) > 100 { // Threshold for swipe-to-dismiss
                    withAnimation {
                        dismissOffset = value.translation.height > 0 ? 1000 : -1000 // Move out of view
                    }
                } else {
                    withAnimation {
                        dismissOffset = 0 // Revert back if swipe wasn't strong enough
                    }
                }
            }
    }

    private func adjustMaxOffset(size: CGSize) {
        let maxOffsetX = (size.width * (scale - 1)) / 2
        let maxOffsetY = (size.height * (scale - 1)) / 2

        var newOffsetX = offset.x
        var newOffsetY = offset.y

        if abs(newOffsetX) > maxOffsetX {
            newOffsetX = maxOffsetX * (abs(newOffsetX) / newOffsetX)
        }
        if abs(newOffsetY) > maxOffsetY {
            newOffsetY = maxOffsetY * (abs(newOffsetY) / newOffsetY)
        }

        let newOffset = CGPoint(x: newOffsetX, y: newOffsetY)
        if newOffset != offset {
            withAnimation {
                offset = newOffset
            }
        }
        self.lastTranslation = .zero
    }
}
