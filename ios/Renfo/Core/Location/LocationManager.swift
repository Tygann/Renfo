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
    @Published private(set) var catalogAuthorization: CLAuthorizationStatus = .notDetermined
    @Published private(set) var mapHeading: MapHeadingReading?
    private var headingActive = false
    private var headingRunning = false
    private var requestTimeout: Task<Void, Never>?
    private var awaitingAuthorization = false
    private var wantsLocation = false
    #if DEBUG && targetEnvironment(simulator)
    private var fixtureMenuHeadingTask: Task<Void, Never>?
    private(set) var fixtureMenuHeadingSamples = 0
    @Published private(set) var fixtureCatalogAuthorizationRequests = 0
    @Published private(set) var fixtureCatalogLocationRequests = 0
    #endif

    // Never present cached data after revocation or a failed lookup.
    var catalogCoordinate: CLLocationCoordinate2D? {
        guard [.authorizedWhenInUse,.authorizedAlways].contains(catalogAuthorization),
              let userLocation, userLocation.horizontalAccuracy >= 0,
              abs(userLocation.timestamp.timeIntervalSinceNow) <= 600,
              CLLocationCoordinate2DIsValid(userLocation.coordinate) else { return nil }
        return userLocation.coordinate
    }
    
    // Initializer
    override init() {
        super.init()
        #if DEBUG && targetEnvironment(simulator)
        // Fixture-driven map tests must not request real location permission.
        if UITestFixtures.enabled {
            switch UITestFixtures.scenario {
            case "festival-distance-permission","festival-distance-persisted":
                catalogAuthorization = .notDetermined
            case "festival-distance-restricted":
                catalogAuthorization = .restricted
            default:
                catalogAuthorization = .authorizedWhenInUse
            }
            return
        }
        #endif
        catalogAuthorization = locationManager.authorizationStatus
        locationManager.delegate = self
        locationManager.headingFilter = kCLHeadingFilterNone
    }

    // Background/list/detail refresh may only use pre-existing authorization.
    // Explicit user actions (Distance sort, retry, center map) may ask.
    func refreshLocation(allowPrompt: Bool = false) {
        wantsLocation = true
        #if DEBUG && targetEnvironment(simulator)
        let status = UITestFixtures.enabled ? catalogAuthorization : locationManager.authorizationStatus
        #else
        let status = locationManager.authorizationStatus
        #endif
        if catalogAuthorization != status { catalogAuthorization=status }
        switch status {
        case .authorizedWhenInUse, .authorizedAlways:
            if catalogCoordinate == nil && !requestingLocation {
                requestingLocation = true
                requestTimeout?.cancel()
                // Simulator-only manual fixture completions exercise the
                // actual success/failure transitions deterministically.
                #if DEBUG && targetEnvironment(simulator)
                if !UITestFixtures.enabled {
                    scheduleCatalogTimeout()
                }
                #else
                scheduleCatalogTimeout()
                #endif
            }
            startCatalogLocation()
        case .notDetermined:
            userLocation = nil
            if allowPrompt, !awaitingAuthorization {
                awaitingAuthorization = true
                requestingLocation = true
                requestCatalogAuthorization()
            }
        default:
            userLocation = nil
            requestingLocation = false
        }
    }
    
    private func scheduleCatalogTimeout() {
        requestTimeout=Task { [weak self] in
            try? await Task.sleep(for:.seconds(12))
            guard !Task.isCancelled else{return}
            self?.requestingLocation=false
        }
    }

    private func requestCatalogAuthorization() {
        #if DEBUG && targetEnvironment(simulator)
        if UITestFixtures.enabled { fixtureCatalogAuthorizationRequests += 1; return }
        #endif
        locationManager.requestWhenInUseAuthorization()
    }

    private func startCatalogLocation() {
        #if DEBUG && targetEnvironment(simulator)
        if UITestFixtures.enabled {
            fixtureCatalogLocationRequests += 1
            if UITestFixtures.scenario == "festival-distance" {
                if let location=try? UITestFixtures.location() { acceptCatalogLocation(location) }
            } else if !["festival-distance-permission","festival-distance-persisted"].contains(UITestFixtures.scenario) {
                // Retain earlier unavailable fixtures' deterministic response.
                requestTimeout?.cancel()
                requestingLocation=false
            }
            return
        }
        #endif
        locationManager.startUpdatingLocation()
    }

    // Delegate method to update the location when it changes
    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard [.authorizedWhenInUse,.authorizedAlways].contains(manager.authorizationStatus),
              let location=locations.last else{return}
        acceptCatalogLocation(location)
    }

    private func acceptCatalogLocation(_ location:CLLocation) {
        guard [.authorizedWhenInUse,.authorizedAlways].contains(catalogAuthorization),
              location.horizontalAccuracy >= 0,
              abs(location.timestamp.timeIntervalSinceNow) <= 600,
              CLLocationCoordinate2DIsValid(location.coordinate) else{return}
        requestTimeout?.cancel()
        userLocation=location
        requestingLocation=false
    }

    // Handle authorization changes; fixture callbacks exercise the same
    // transition without requesting a device permission or opening Settings.
    func locationManagerDidChangeAuthorization(_ manager:CLLocationManager) {
        applyCatalogAuthorization(manager.authorizationStatus,manager:manager)
    }

    private func applyCatalogAuthorization(_ status:CLAuthorizationStatus,manager:CLLocationManager?) {
        if catalogAuthorization != status {catalogAuthorization=status}
        if status != .notDetermined && awaitingAuthorization {
            awaitingAuthorization=false
            requestingLocation=false
        }
        switch status {
        case .authorizedWhenInUse,.authorizedAlways:
            if wantsLocation {refreshLocation()}
            updateHeadingOrientation()
        case .denied,.restricted:
            requestTimeout?.cancel()
            manager?.stopUpdatingLocation()
            stopHeading()
            userLocation=nil
            requestingLocation=false
        case .notDetermined:
            userLocation=nil
            manager?.stopUpdatingLocation()
            stopHeading()
        @unknown default:
            userLocation=nil
            requestingLocation=false
            stopHeading()
        }
    }

    #if DEBUG && targetEnvironment(simulator)
    func fixtureSetCatalogAuthorization(_ status:CLAuthorizationStatus) {
        guard UITestFixtures.enabled,["festival-distance-permission","festival-distance-persisted"].contains(UITestFixtures.scenario) else{return}
        applyCatalogAuthorization(status,manager:nil)
    }

    func fixtureDeliverCatalogLocation() {
        guard UITestFixtures.enabled,UITestFixtures.scenario=="festival-distance-permission",
              let location=try? UITestFixtures.location() else{return}
        acceptCatalogLocation(location)
    }

    func fixtureFailCatalogLocation() {
        guard UITestFixtures.enabled,UITestFixtures.scenario=="festival-distance-permission" else{return}
        failCatalogLocation()
    }
    #endif

    // Handle location errors
    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        failCatalogLocation()
    }

    private func failCatalogLocation() {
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
