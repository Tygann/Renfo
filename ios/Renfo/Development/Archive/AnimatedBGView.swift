////
////  AnimatedBackgroundView.swift
////  swiftystuff
////
////  Created by Abdulrahim Illo on 05/05/2024.
////
//import SwiftUI
//
//let texts = ["Really Simple", "Animations", "In Swift UI", "With", "Animated Background", "& Animated Text"]
//let phases: [Color] = [.blue, .red, .green, .orange, .yellow, .purple, .mint, .pink]
//
///// Calculates and returns the opacity of a view based on it's index in for-each loop
//func getIndexOpacity(_ index: Int, size: Int) -> Double {
//    return Double(1 - Double(index) / Double(size)) * 0.9
//}
//
///// Calculates and returns  the transition delay of a view based on it's index in for-each loop
//func getIndexTransition(_ index: Int) -> some Transition {
//    return .blurReplace(.upUp).animation(.bouncy.delay(Double(index) * 0.3))
//}
//
//struct AnimatedBackgroundView: View {
//    @State private var isShowAnimation = false
//    var body: some View {
//        GeometryReader { proxy in
//            VStack {
//                VStack(alignment: .leading) {
//                    if isShowAnimation {
//                        ForEach(texts.indices, id: \.self) { index in
//                            Text(texts[index])
//                                .transition(getIndexTransition(index))
//                                .opacity(getIndexOpacity(index, size: texts.count))
//                        }
//                    }
//                }
//                .frame(minHeight: 500)
//                .shadow(color: .black.opacity(0.1), radius: 5, x: 0.0, y: 10)
//                .font(.system(size: 30, weight: .bold))
//                ToggleAnimationButton(isShowAnimation: $isShowAnimation)
//            }
//            .frame(width: proxy.size.width, height: proxy.size.height)
//            .background(AnimatedBackground())
//        }
//        .ignoresSafeArea(edges: .bottom)
//    }
//}
//
//#Preview {
//    AnimatedBackgroundView()
//}
//
///// Animated background based on phases
//private struct AnimatedBackground: View {
//    var body: some View {
//        VStack {
//            Rectangle()
//                .frame(height: 150)
//                .phaseAnimator(phases, content: { content, phase in
//                    content
//                        .overlay(phase)
//                        .blur(radius: 180.0)
//
//                }, animation: { _ in .easeInOut(duration: 3) })
//            Spacer()
//        }
//    }
//}
//
//struct ToggleAnimationButton: View {
//    @Binding var isShowAnimation: Bool
//    @State private var symbolEffectValue = false
//
//    func toggleAnimation() {
//        withAnimation {
//            isShowAnimation.toggle()
//            symbolEffectValue.toggle()
//        }
//    }
//
//    var body: some View {
//        Button { toggleAnimation() } label: {
//            HStack {
//                Image(systemName: isShowAnimation ? "circle.fill" : "circle")
//                    .symbolEffect(.bounce.down, value: symbolEffectValue)
//                    .foregroundStyle(isShowAnimation ? .green : .primary)
//                Text("Toggle animation")
//            }
//        }
//        .foregroundStyle(.primary)
//    }
//}


import SwiftUI

struct AnimatedBlurredBackground: View {
//    let height: CGFloat
    let phases: [Color] = [.blue, .red, .green, .orange, .yellow, .purple, .mint, .pink]
    
    var body: some View {
        VStack {
            Rectangle()
                .frame(height: 150)
//                .frame(height: height)
                .phaseAnimator(phases, content: { content, phase in
                    content
                        .overlay(phase)
                        .blur(radius: 100)
//                        .blur(radius: height)
                }, animation: { _ in .easeInOut(duration: 3) })
            
            Spacer()
        }
    }
}

#Preview {
    VStack {
        AnimatedBlurredBackground()
//        Text("Animated blurred background")
//            .font(.largeTitle)
//            .bold()
//            .multilineTextAlignment(.center)
//        AnimatedBlurredBackground(height: 150)
//        Text("bento.me/codelaby")
//            .foregroundStyle(.blue)
    }
}

//struct ColoredButton: View {
//    let systemImage: String
//    let tint: Color
//    let action: () -> Void
//    
//    var body: some View {
//        Button(action: action) {
//            Image(systemName: systemImage)
//                .resizable()
//                .scaledToFit()
//                .fontWeight(.bold)
//                .padding(2)
//                .frame(width: 18, height: 18)
//                .foregroundStyle(tint)
//        }
//        .tint(tint)
//        .buttonStyle(.bordered)
//        .buttonBorderShape(.circle)
//    }
//}
