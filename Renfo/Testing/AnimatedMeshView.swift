import SwiftUI

struct AnimatedMeshView: View {
    let gradient = Gradient(colors: [.red, .green, .gray, .blue, .purple, .red])

    @State private var start = UnitPoint(x: 0, y: -1)
    @State private var end = UnitPoint(x: 1, y: 0)
    
    var body: some View {
        TimelineView(.animation(minimumInterval: 0.02, paused: false)) { timeline in
            let time = timeline.date.timeIntervalSinceReferenceDate
            
            let animatedStart = UnitPoint(
                x: 0.5 + 0.5 * cos(time),
                y: 0.5 + 0.5 * sin(time)
            )
            let animatedEnd = UnitPoint(
                x: 0.5 + 0.5 * cos(time + .pi),
                y: 0.5 + 0.5 * sin(time + .pi)
            )

            LinearGradient(gradient: gradient, startPoint: animatedStart, endPoint: animatedEnd)
                .blur(radius: 250)
                .onAppear {
                    withAnimation(
                        .linear(duration: 3)
                    ) {
                        self.start = UnitPoint(x: 1, y: 0)
                        self.end = UnitPoint(x: 0, y: 1)
                    }
                }
        }
    }
}

#Preview {
    AnimatedMeshView()
}
