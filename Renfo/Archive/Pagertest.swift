import SwiftUI
import LazyPager

struct Foo {
    let id = UUID()
    var img: String
    let idx: Int
}

struct PagerView: View {
//    @State var data = [ ... ]
    var direction: Direction
    @State var data = [
        Foo(img: "Icon", idx: 0),
        Foo(img: "trfbg", idx: 1),
        Foo(img: "cardbg", idx: 2),
        Foo(img: "nora4", idx: 3),
        Foo(img: "nora5", idx: 4),
        Foo(img: "nora6", idx: 5),
        Foo(img: "nora1", idx: 6),
        Foo(img: "nora2", idx: 7),
        Foo(img: "nora3", idx: 8),
        Foo(img: "nora4", idx: 9),
        Foo(img: "nora5", idx: 10),
        Foo(img: "nora6", idx: 11),
    ]
    
    @Binding var show: Bool
    @State var opacity: CGFloat = 1
    @State var index = 0
    @State var loadPager = false

    
    var body: some View {
        LazyPager(data: data, page: $index, direction: direction) { element in
            ZStack {
                Image(element.img)
                    .resizable()
                    .aspectRatio(contentMode: .fit)
                VStack {
                    Text("\(index) \(element.idx) \(data.count - 1)")
                        .foregroundColor(.black)
                        .background(.white)
                }
            }
        }
        .zoomable(min: 1, max: 5)
        .onDismiss(backgroundOpacity: $opacity) {
            show = false
        }
        .onTap {
            print("tap")
        }
        .onDoubleTap {
            print("double tap")
        }
        .shouldLoadMore(on: .lastElement(minus: 2)) {
            data.append(Foo(img: "nora4", idx: data.count))
        }
        .overscroll { position in
            if position == .beginning {
                print("Swiped past beginning")
            } else {
                print("Swiped past end")
            }
        }
        .background(.black.opacity(opacity))
//        .background(ClearFullScreenBackground())
        .ignoresSafeArea()
    }
}

#Preview {
    PagerView(direction: .horizontal, show: .constant(true))
}
