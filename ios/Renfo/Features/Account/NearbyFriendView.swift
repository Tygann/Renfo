import SwiftUI
import NearbyInteraction
import UIKit

/// The renderer shows only values supplied by a mutually authorized real
/// Nearby Interaction peer session. No GPS-derived arrow or simulated range.
@MainActor final class NearbyFriendFinder: NSObject, ObservableObject, @preconcurrency NISessionDelegate {
    @Published private(set) var distance: Float?
    @Published private(set) var direction: Double?
    @Published private(set) var message = "Start to find your friend nearby. Both of you must opt in."
    @Published private(set) var running = false
    private var session: NISession?
    private var peerToken: NIDiscoveryToken?
    private var task: Task<Void, Never>?
    private var watchdog: Task<Void, Never>?
    private var freshness: Task<Void, Never>?
    private let clock = ContinuousClock()
    private var authorizationDeadline: ContinuousClock.Instant?
    private var lastUpdate: ContinuousClock.Instant?
    private var near = false
    private var stopRemote: (() -> Void)?
    static var supported: Bool {
        #if targetEnvironment(simulator)
        false
        #else
        NISession.deviceCapabilities.supportsPreciseDistanceMeasurement
        #endif
    }
    func start(store: MeetupStore, peer: MeetupMember) {
        guard !running, Self.supported else { message = "Precision finding is not supported on this device. Use the approximate map instead."; return }
        guard store.sharing else { message = "Start sharing in this party first."; return }
        start(peerName: peer.alias, request: { [weak store] op, token in
            guard let store else { throw APIError.invalidResponse }
            let response = try await store.nearby(op, peer: peer, token: token)
            return NearbyTokenResponse(token: response.token, serverNow: response.serverNow, expiresAt: response.expiresAt)
        }, stopRemote: { [weak store] in store?.stopNearby() })
    }
    func start(people: PeopleStore, id: String, name: String) {
        guard people.canFindNearby(id) else { message = "Both friends must actively share with each other before starting nearby finding."; return }
        start(peerName: name, request: { [weak people] op, token in
            guard let people else { throw APIError.invalidResponse }
            return try await people.nearby(op, id: id, token: token)
        }, stopRemote: { [weak people] in people?.stopNearby(id) })
    }
    private func start(peerName: String, request: @escaping (String, String?) async throws -> NearbyTokenResponse, stopRemote: @escaping () -> Void) {
        guard !running, Self.supported else { message = "Precision finding is not supported on this device. Use the approximate map instead."; return }
        self.stopRemote = stopRemote
        let active = NISession(); active.delegate = self; active.delegateQueue = .main
        guard let token = active.discoveryToken, let data = try? NSKeyedArchiver.archivedData(withRootObject: token, requiringSecureCoding: true) else {
            active.invalidate(); message = "Nearby Interaction is unavailable. Try again."; return
        }
        session = active; running = true; message = "Waiting for \(peerName) to start finding you…"
        task = Task { [weak self, weak active] in
            guard let self, let active else { return }
            let waitDeadline = self.clock.now.advanced(by: .seconds(60))
            var first = true
            do {
                while !Task.isCancelled, self.session === active {
                    if self.peerToken == nil, self.clock.now >= waitDeadline { self.stop(message: "Your friend hasn’t started finding you. Try again."); return }
                    let requested = self.clock.now
                    let result = try await request(first ? "nearby_start" : "nearby_state", first ? data.base64EncodedString() : nil)
                    first = false
                    guard !Task.isCancelled, self.session === active else { return }
                    if let encoded = result.token {
                        guard encoded.count <= 8192, let raw = Data(base64Encoded: encoded),
                              let remote = try NSKeyedUnarchiver.unarchivedObject(ofClass: NIDiscoveryToken.self, from: raw),
                              let server = MeetupService.date(result.serverNow), let expiry = MeetupService.date(result.expiresAt) else { throw APIError.invalidResponse }
                        let duration = Duration.seconds(min(20, expiry.timeIntervalSince(server))) - requested.duration(to: self.clock.now)
                        guard duration > .zero else { throw APIError.invalidResponse }
                        self.authorizationDeadline = self.clock.now.advanced(by: duration)
                        self.watchdog?.cancel()
                        self.watchdog = Task { [weak self] in
                            try? await Task.sleep(for: duration)
                            guard !Task.isCancelled else { return }
                            self?.stop(message: "Nearby sharing ended. Start again together.")
                        }
                        if self.peerToken != remote {
                            self.peerToken = remote; self.distance = nil; self.direction = nil
                            self.message = "Searching nearby. Move slowly and look around."
                            active.run(NINearbyPeerConfiguration(peerToken: remote))
                        }
                    } else if self.peerToken != nil { self.stop(message: "Your friend stopped nearby sharing."); return }
                    try await Task.sleep(for: .seconds(2))
                }
            } catch { if !Task.isCancelled, self.session === active { self.stop(message: "Nearby sharing is unavailable. Use the approximate map or try again together.") } }
        }
        freshness = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(for: .seconds(1)); guard !Task.isCancelled, let self else { return }
                if let last = self.lastUpdate, last.duration(to: self.clock.now) > .seconds(2) {
                    self.distance = nil; self.direction = nil; self.message = "Searching nearby. Move slowly and look around."
                }
            }
        }
    }
    func stop(message: String = "Nearby finding stopped.") {
        let wasRunning = running
        task?.cancel(); task = nil; watchdog?.cancel(); watchdog = nil; freshness?.cancel(); freshness = nil
        let old = session; session = nil; old?.delegate = nil; old?.invalidate(); peerToken = nil
        authorizationDeadline = nil; lastUpdate = nil; distance = nil; direction = nil; near = false; running = false
        self.message = message
        if wasRunning { stopRemote?() }
        stopRemote = nil
    }
    func session(_ session: NISession, didUpdate nearbyObjects: [NINearbyObject]) {
        guard self.session === session, running, let deadline = authorizationDeadline, deadline > clock.now,
              let target = peerToken, let object = nearbyObjects.first(where: { $0.discoveryToken == target }) else { return }
        lastUpdate = clock.now
        distance = object.distance.flatMap { $0.isFinite && $0 >= 0 ? $0 : nil }
        // Apple's standard peer direction is within the device's field of
        // view. A lateral azimuth derived from its actual normalized X vector
        // is valid only when the supported direction is present, not GPS course.
        if NISession.deviceCapabilities.supportsDirectionMeasurement, let vector = object.direction,
           vector.x.isFinite, vector.y.isFinite, vector.z.isFinite, abs(vector.x) <= 1 {
            direction = Double(asin(vector.x))
        } else { direction = nil }
        if let distance {
            message = direction == nil ? "Move slowly and turn to find a direction." : "Follow the direction toward your friend."
            if distance <= 1.2, !near { UIImpactFeedbackGenerator(style: .soft).impactOccurred(); near = true }
            else if distance > 1.8 { near = false }
        } else { direction = nil; message = "Out of range. Move closer using the map." }
    }
    func session(_ session: NISession, didRemove nearbyObjects: [NINearbyObject], reason: NINearbyObject.RemovalReason) {
        guard self.session === session else { return }; stop(message: "Your friend is no longer available nearby. Try again together.")
    }
    func sessionWasSuspended(_ session: NISession) { if self.session === session { stop(message: "Nearby finding paused. Start again together when ready.") } }
    func sessionSuspensionEnded(_ session: NISession) { /* Deliberately never resume without explicit consent. */ }
    func session(_ session: NISession, didInvalidateWith error: Error) { if self.session === session { stop(message: "Nearby Interaction ended or permission is unavailable. Check Settings or use the map.") } }
}

struct NearbyFriendView: View {
    @ObservedObject var store: MeetupStore
    let peer: MeetupMember
    var body: some View {
        NearbyFindingView(name: peer.alias, allowed: store.sharing && store.markers.contains(where: { $0.id == peer.id })) { finder in
            finder.start(store: store, peer: peer)
        }
    }
}
struct NearbyPersonView: View {
    @ObservedObject var people: PeopleStore
    let id: String
    let name: String
    var body: some View {
        NearbyFindingView(name: name, allowed: people.canFindNearby(id)) { finder in
            finder.start(people: people, id: id, name: name)
        }
    }
}
private struct NearbyFindingView: View {
    let name: String
    let allowed: Bool
    let begin: (NearbyFriendFinder) -> Void
    @StateObject private var finder = NearbyFriendFinder()
    @Environment(\.dismiss) private var dismiss
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.accessibilityReduceMotion) private var reduceMotion
    private var portrait: Bool {
        UIApplication.shared.connectedScenes.compactMap { $0 as? UIWindowScene }.first(where: { $0.activationState == .foregroundActive })?.interfaceOrientation.isPortrait == true
    }
    var body: some View {
        GeometryReader { geometry in
            ScrollView {
                VStack(spacing: 24) {
                    Text(name).font(.title2.weight(.semibold)).multilineTextAlignment(.center)
                    ZStack {
                        Circle().fill(Color.accentColor.opacity(0.10))
                        Circle().strokeBorder(Color.accentColor.opacity(0.18), lineWidth: 1).padding(12)
                        if let angle = finder.direction, portrait, let distance = finder.distance, distance > 1.2 {
                            Image(systemName: "arrow.up").font(.system(size: 88, weight: .semibold)).foregroundStyle(.tint)
                                .rotationEffect(.radians(angle)).animation(reduceMotion ? nil : .easeInOut(duration: 0.15), value: angle)
                                .accessibilityLabel(angle < -0.15 ? "Turn left" : angle > 0.15 ? "Turn right" : "Ahead")
                        } else if let distance = finder.distance, distance <= 1.2 {
                            Image(systemName: "checkmark.circle.fill").font(.system(size: 80)).foregroundStyle(.tint).accessibilityLabel("Friend is very close")
                        } else { Image(systemName: "location.magnifyingglass").font(.system(size: 58, weight: .medium)).foregroundStyle(.secondary).accessibilityHidden(true) }
                    }.frame(width: min(220, geometry.size.width - 64), height: min(220, geometry.size.width - 64))
                    if let distance = finder.distance { Text(distance.formatted(.number.precision(.fractionLength(1))) + " m").font(.system(.largeTitle, design: .rounded, weight: .semibold)).monospacedDigit() }
                    Text(!portrait && finder.direction != nil ? "Hold your device upright for directional guidance." : finder.message).foregroundStyle(.secondary).multilineTextAlignment(.center)
                    if !finder.running {
                        Button("Start Finding", systemImage: "location.north.line") { begin(finder) }.buttonStyle(.glassProminent).disabled(!NearbyFriendFinder.supported || !allowed)
                        if !NearbyFriendFinder.supported { Text("Precision finding is not available on this device. The approximate map still works.").font(.footnote).foregroundStyle(.secondary).multilineTextAlignment(.center) }
                        else if !allowed { Text("Both friends need fresh, mutual location sharing to find each other nearby.").font(.footnote).foregroundStyle(.secondary).multilineTextAlignment(.center) }
                    } else { Button("Stop Finding") { finder.stop() }.buttonStyle(.glass) }
                }.padding(24).frame(maxWidth: .infinity)
            }
        }.navigationTitle("Find Nearby").navigationBarTitleDisplayMode(.inline)
        .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Close", systemImage: "xmark") { finder.stop(); dismiss() }.tint(.primary) } }
        .onChange(of: scenePhase) { _, phase in if phase == .background { finder.stop() } }
        .onChange(of: allowed) { _, allowed in if !allowed { finder.stop() } }
        .onDisappear { finder.stop() }
    }
}
