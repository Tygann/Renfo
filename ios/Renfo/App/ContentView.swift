// ContentView.swift

import SwiftUI
import MapKit
import Observation
import UIKit

struct ContentView: View {
    var body: some View {
        if #available(iOS 27.1, *) {
            FestivalAdaptiveContentView()
        } else {
            FestivalContentView(prefersVerticalToolbar: false, usesWidePhoneLayout: false)
        }
    }
}

@available(iOS 27.1, *)
private struct FestivalAdaptiveContentView: View {
    @Environment(\.toolbarVerticalEdge) private var toolbarEdge
    @Environment(\.horizontalSizeClass) private var horizontalSizeClass

    var body: some View {
        FestivalContentView(
            prefersVerticalToolbar: toolbarEdge != nil,
            usesWidePhoneLayout: UIDevice.current.userInterfaceIdiom == .phone && horizontalSizeClass == .regular
        )
    }
}

private struct FestivalContentView: View {
    let prefersVerticalToolbar: Bool
    let usesWidePhoneLayout: Bool

    @EnvironmentObject var dataManager: DataManager
    @EnvironmentObject var appColorManager: AppColorManager

    @AppStorage("defaultView") private var defaultView: Int = 0

    @State private var searchText = ""
    // Map selection survives popping the independent detail route.
    @State private var selectedFestival: Festival?
    @State private var detailFestival: Festival?
    @ScaledMetric(relativeTo: .body) private var regularCompactSheetHeight: CGFloat = 68
    @ScaledMetric(relativeTo: .body) private var verticalToolbarCompactSheetHeight: CGFloat = 80
    // The inner display uses a horizontal sheet toolbar above the native search drawer.
    @ScaledMetric(relativeTo: .body) private var widePhoneCompactSheetHeight: CGFloat = 132

    private var compactSheetHeight: CGFloat {
        if usesWidePhoneLayout {
            // A scaled compact stop must stay below the fixed browsing stop.
            return min(widePhoneCompactSheetHeight, Self.browsingSheetHeight - 1)
        }
        return prefersVerticalToolbar ? verticalToolbarCompactSheetHeight : regularCompactSheetHeight
    }
    private var compactSheetDetent: PresentationDetent { .height(compactSheetHeight) }
    private static let browsingSheetHeight: CGFloat = 285
    @State private var selectedSheetDetent: PresentationDetent?
    // Start compact on either Duo display; preserve explicit detent selection.
    private var sheetDetent: PresentationDetent {
        selectedSheetDetent ?? ((prefersVerticalToolbar || usesWidePhoneLayout)
            ? compactSheetDetent : .height(Self.browsingSheetHeight))
    }
    @State private var mapSheetGeometry = FestivalMapSheetGeometry()
    @State private var mapPosition = MapCameraPosition.automatic
    @State private var selectedTab = 0
    @State private var festivalLink: FestivalLink?

    // MARK: - Body
    var body: some View {
        Group {
            if defaultView == 0 {
                map
                    .sheet(isPresented: .constant(true)) {
                        festivalSheet
                            .background {
                                if #available(iOS 27.1, *) {
                                    FestivalSheetFrameObserver(geometry: mapSheetGeometry)
                                        .allowsHitTesting(false)
                                        .accessibilityHidden(true)
                                }
                            }
                            .presentationDetents([compactSheetDetent, .height(Self.browsingSheetHeight), .large], selection: Binding(get: { sheetDetent }, set: { selectedSheetDetent = $0 }))
                            .presentationDragIndicator(.visible)
                            .presentationBackgroundInteraction(.enabled(upThrough: .height(Self.browsingSheetHeight)))
                            .presentationCompactAdaptation(.none)
                            .interactiveDismissDisabled(true)
                    }
            } else {
                TabView(selection: $selectedTab) {
                    Tab("Festivals", systemImage: "crown.fill", value: 0){
                        FestivalView(
                            searchText: $searchText,
                            detailFestival: $detailFestival,
                            festivalLink: $festivalLink
                        )
                    }
                    
                    Tab("Map", systemImage: "map.fill", value: 1) {
                        MapView(
                            searchText: $searchText,
                            selectedFestival: $selectedFestival,
                            mapPosition: $mapPosition
                        )
                    }
                }
                .tabBarMinimizeBehavior(.onScrollDown)
                .tabViewStyle(.tabBarOnly)
            }
        }
        .onChange(of: compactSheetHeight) { previous, _ in
            if selectedSheetDetent == .height(previous) { selectedSheetDetent = compactSheetDetent }
        }
        .onChange(of: selectedFestival) { _, festival in
            // A marker opens details; clearing the marker does not pop navigation.
            if let festival { detailFestival = festival }
        }
        .onChange(of: detailFestival) { _, festival in
            guard let festival else { return }
            selectedFestival = festival
            if defaultView == 0 { selectedSheetDetent = .large }
        }
        .onOpenURL { handle($0) }
        .onContinueUserActivity(NSUserActivityTypeBrowsingWeb) { activity in
            if let url = activity.webpageURL { handle(url) }
        }
        .accentColor(appColorManager.appColor.color)
    }
    private var festivalBrowser: some View {
        FestivalView(
            searchText: $searchText,
            detailFestival: $detailFestival,
            festivalLink: $festivalLink,
            isMapSheet: true,
            isCompactMapSheet: sheetDetent == compactSheetDetent,
            usesWidePhoneMapSheet: usesWidePhoneLayout,
            mapSheetGeometry: mapSheetGeometry,
            onSearchActivated: {
                if sheetDetent == compactSheetDetent {
                    selectedSheetDetent = .large
                }
            }
        )
    }

    @ViewBuilder private var festivalSheet: some View {
#if compiler(>=6.4)
        if #available(iOS 27.0, *) {
            festivalBrowser
                .presentationPlacement(.leading)
                // Keep the proposed width: fitting a NavigationStack/List can
                // collapse the sheet to its minimum content width.
                .presentationSizing(FestivalSheetSizing())
        } else {
            festivalBrowser
        }
#else
        festivalBrowser
#endif
    }

    private var map: some View {
        MapView(
            searchText: $searchText,
            selectedFestival: $selectedFestival,
            mapPosition: $mapPosition,
            showsSearch: false,
            mapSheetGeometry: mapSheetGeometry
        )
    }

    private func handle(_ url: URL) {
        guard let link = FestivalLink(url: url) else { return }
        selectedTab = 0
        festivalLink = link
    }
}

@Observable
final class FestivalMapSheetGeometry {
    var frame: CGRect?
    var toolbarEdge: HorizontalEdge?
}

// Keep the native sheet and its gestures. Observe its rendered frame because
// SwiftUI's detent selection describes resting positions, not the live drag.
private struct FestivalSheetFrameObserver: UIViewRepresentable {
    let geometry: FestivalMapSheetGeometry

    func makeUIView(context: Context) -> Probe {
        let probe = Probe()
        probe.geometry = geometry
        probe.isUserInteractionEnabled = false
        return probe
    }

    func updateUIView(_ probe: Probe, context: Context) {
        probe.geometry = geometry
    }

    static func dismantleUIView(_ probe: Probe, coordinator: ()) {
        probe.stop()
    }

    final class Probe: UIView {
        weak var geometry: FestivalMapSheetGeometry?
        private weak var sheetController: UISheetPresentationController?
        private var displayLink: CADisplayLink?

        override func didMoveToWindow() {
            super.didMoveToWindow()
            stop()
            guard let window else { return }
            let link = CADisplayLink(target: self, selector: #selector(sample))
            let fps = Float(window.windowScene?.screen.maximumFramesPerSecond ?? 60)
            link.preferredFrameRateRange = CAFrameRateRange(minimum: min(30, fps), maximum: fps, preferred: fps)
            link.add(to: .main, forMode: .common)
            displayLink = link
        }

        func stop() {
            displayLink?.invalidate()
            displayLink = nil
            sheetController = nil
        }

        @objc private func sample() {
            guard let window, let geometry, window.windowScene?.activationState == .foregroundActive else { return }
            if sheetController == nil {
                var item: UIResponder? = self
                while let candidate = item {
                    if let controller = candidate as? UIViewController {
                        var host: UIViewController? = controller
                        while let viewController = host {
                            if let sheet = viewController.sheetPresentationController,
                               let presented = sheet.presentedView, isDescendant(of: presented) {
                                sheetController = sheet
                                break
                            }
                            host = viewController.parent
                        }
                        if sheetController != nil { break }
                    }
                    item = candidate.next
                }
            }
            guard let sheet = sheetController,
                  let presented = sheet.presentedView,
                  presented.window === window else { return }
            let visibleFrame: CGRect
            if let layer = presented.layer.presentation(),
               let windowLayer = window.layer.presentation() {
                visibleFrame = layer.convert(layer.bounds, to: windowLayer)
            } else {
                visibleFrame = presented.convert(presented.bounds, to: window)
            }
            let frame = visibleFrame
            guard !frame.isEmpty, !frame.isInfinite, !frame.isNull else { return }
            if geometry.frame != frame { geometry.frame = frame }
        }
    }
}

// The system still controls compact-width presentation and detent heights.
private struct FestivalSheetSizing: PresentationSizing {
    func proposedSize(for root: PresentationSizingRoot, context: PresentationSizingContext) -> ProposedViewSize {
        ProposedViewSize(width: 360, height: nil)
    }
}

// MARK: - Preview Provider
#Preview {
    ContentView()
    .environmentObject(DataManager())
    .environmentObject(SessionStore())
    .environmentObject(FestivalBadgeStore())
    .environmentObject(ThemeManager())
    .environmentObject(AppColorManager())
}
