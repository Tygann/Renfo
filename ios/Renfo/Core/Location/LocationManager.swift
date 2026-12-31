//import Foundation
//import CoreLocation
//
//class LocationManager: NSObject, ObservableObject, CLLocationManagerDelegate {
//    private let locationManager = CLLocationManager()
//    @Published var userLocation: CLLocationCoordinate2D?
//
//    override init() {
//        super.init()
//        locationManager.delegate = self
//        locationManager.desiredAccuracy = kCLLocationAccuracyBest
//        locationManager.requestWhenInUseAuthorization()
//        locationManager.startUpdatingLocation()
//    }
//
//    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
//        if let location = locations.first {
//            userLocation = location.coordinate
//        }
//    }
//}

import CoreLocation
import UIKit
import Combine // For ObservableObject

@MainActor
final class LocationManager: NSObject, ObservableObject, @preconcurrency CLLocationManagerDelegate {
    static let shared = LocationManager()
    // The CLLocationManager instance
    private let locationManager = CLLocationManager()
    
    // The variable to store the user's location
    @Published private(set) var userLocation: CLLocation?
    @Published private(set) var requestingLocation = false
    @Published private(set) var mapHeading: MapHeadingReading?
    private var headingActive = false
    private var headingRunning = false
    private var requestTimeout: Task<Void, Never>?
    private var awaitingAuthorization = false
    private var wantsLocation = false
    #if DEBUG && targetEnvironment(simulator)
    private var fixtureMenuHeadingTask: Task<Void, Never>?
    private(set) var fixtureMenuHeadingSamples = 0
    #endif

    // Never present cached data after revocation or a failed lookup.
    var catalogCoordinate: CLLocationCoordinate2D? {
        guard let userLocation, userLocation.horizontalAccuracy >= 0,
              abs(userLocation.timestamp.timeIntervalSinceNow) <= 600,
              CLLocationCoordinate2DIsValid(userLocation.coordinate) else { return nil }
        return userLocation.coordinate
    }
    
    // Initializer
    override init() {
        super.init()
        #if DEBUG && targetEnvironment(simulator)
        // Fixture-driven map tests must not request real location permission.
        if UITestFixtures.enabled { return }
        #endif
        locationManager.delegate = self
        locationManager.headingFilter = kCLHeadingFilterNone
    }

    // Background/list/detail refresh may only use pre-existing authorization.
    // Explicit user actions (Distance sort, retry, center map) may ask.
    func refreshLocation(allowPrompt: Bool = false) {
        wantsLocation = true
        #if DEBUG && targetEnvironment(simulator)
        if UITestFixtures.enabled {
            if UITestFixtures.scenario == "festival-distance" { userLocation = try? UITestFixtures.location() }
            requestingLocation = false
            return
        }
        #endif
        switch locationManager.authorizationStatus {
        case .authorizedWhenInUse, .authorizedAlways:
            if catalogCoordinate == nil && !requestingLocation {
                requestingLocation = true
                requestTimeout?.cancel()
                requestTimeout = Task { [weak self] in
                    try? await Task.sleep(for: .seconds(12))
                    guard !Task.isCancelled else { return }
                    self?.requestingLocation = false
                }
            }
            locationManager.startUpdatingLocation()
        case .notDetermined:
            userLocation = nil
            if allowPrompt, !awaitingAuthorization {
                awaitingAuthorization = true
                requestingLocation = true
                locationManager.requestWhenInUseAuthorization()
            }
        default:
            userLocation = nil
            requestingLocation = false
        }
    }
    
    // Delegate method to update the location when it changes
    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard [.authorizedWhenInUse, .authorizedAlways].contains(manager.authorizationStatus),
              let location = locations.last,
              location.horizontalAccuracy >= 0,
              abs(location.timestamp.timeIntervalSinceNow) <= 600,
              CLLocationCoordinate2DIsValid(location.coordinate) else { return }
        requestTimeout?.cancel()
        userLocation = location
        requestingLocation = false
    }
    
    // Handle authorization changes
    func locationManager(_ manager: CLLocationManager, didChangeAuthorization status: CLAuthorizationStatus) {
        if status != .notDetermined && awaitingAuthorization {
            awaitingAuthorization = false
            requestingLocation = false
        }
        switch status {
        case .authorizedWhenInUse, .authorizedAlways:
            if wantsLocation { refreshLocation() }
            updateHeadingOrientation()
        case .denied, .restricted:
            requestTimeout?.cancel()
            manager.stopUpdatingLocation()
            stopHeading()
            userLocation = nil
            requestingLocation = false
        case .notDetermined:
            userLocation = nil
            manager.stopUpdatingLocation()
            stopHeading()
        @unknown default:
            userLocation = nil
            requestingLocation = false
            stopHeading()
        }
    }

    // Handle location errors
    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        requestTimeout?.cancel()
        userLocation = nil
        requestingLocation = false
        mapHeading = nil
    }

    func setHeadingActive(_ active: Bool) {
        headingActive = active
        #if DEBUG && targetEnvironment(simulator)
        if UITestFixtures.enabled,
           ProcessInfo.processInfo.environment["RENFO_UI_FESTIVAL_MENU_HEADING_NOISE"] == "1" {
            fixtureMenuHeadingTask?.cancel()
            fixtureMenuHeadingTask = nil
            if active {
                fixtureMenuHeadingTask = Task { [weak self] in
                    while !Task.isCancelled {
                        // Model actual 5 Hz compass activity in bounded
                        // bursts, not an endless animation that prevents
                        // XCTest from ever observing a quiescent UI.
                        for _ in 0..<6 {
                            try? await Task.sleep(for: .milliseconds(200))
                            guard !Task.isCancelled, let self else { return }
                            self.fixtureMenuHeadingSamples += 1
                            self.mapHeading = MapHeadingReading(
                                trueHeading: Double(self.fixtureMenuHeadingSamples % 360),
                                accuracy: 5, timestamp: Date())
                        }
                        try? await Task.sleep(for: .seconds(3))
                    }
                }
            } else {
                mapHeading = nil
            }
            return
        }
        #endif
        if active { updateHeadingOrientation() } else { stopHeading() }
    }

    func updateHeadingOrientation() {
        #if DEBUG && targetEnvironment(simulator)
        if UITestFixtures.enabled { return }
        #endif
        guard headingActive, CLLocationManager.headingAvailable(),
              [.authorizedAlways, .authorizedWhenInUse].contains(locationManager.authorizationStatus),
              locationManager.accuracyAuthorization == .fullAccuracy,
              let scene = UIApplication.shared.connectedScenes.compactMap({ $0 as? UIWindowScene }).first(where: { $0.activationState == .foregroundActive }) else { stopHeading(); return }
        let orientation: CLDeviceOrientation
        // Interface landscape labels are opposite the physical device labels.
        switch scene.interfaceOrientation {
        case .portrait: orientation = .portrait
        case .portraitUpsideDown: orientation = .portraitUpsideDown
        case .landscapeLeft: orientation = .landscapeRight
        case .landscapeRight: orientation = .landscapeLeft
        default: stopHeading(); return
        }
        if locationManager.headingOrientation != orientation {
            mapHeading = nil
            locationManager.headingOrientation = orientation
        }
        if !headingRunning {
            headingRunning = true
            locationManager.startUpdatingHeading()
        }
    }

    func locationManager(_ manager: CLLocationManager, didUpdateHeading newHeading: CLHeading) {
        guard headingActive, headingRunning, manager.accuracyAuthorization == .fullAccuracy else { mapHeading = nil; return }
        let reading = MapHeadingReading(trueHeading: newHeading.trueHeading, accuracy: newHeading.headingAccuracy, timestamp: newHeading.timestamp)
        guard reading.relativeAngle(cameraHeading: 0) != nil else { mapHeading = nil; return }
        if let previous = mapHeading, reading.timestamp.timeIntervalSince(previous.timestamp) < 0.2 { return }
        mapHeading = reading
    }

    private func stopHeading() {
        if headingRunning { locationManager.stopUpdatingHeading() }
        headingRunning = false
        mapHeading = nil
    }
}
