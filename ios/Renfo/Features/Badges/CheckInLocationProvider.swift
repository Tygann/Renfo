import CoreLocation

@MainActor
final class CheckInLocationProvider: NSObject, @preconcurrency CLLocationManagerDelegate {
    private let manager = CLLocationManager()
    private var continuation: CheckedContinuation<CLLocation, Error>?
    private var timeout: Task<Void, Never>?

    override init() {
        super.init()
        manager.delegate = self
        manager.desiredAccuracy = kCLLocationAccuracyBest
    }

    func currentLocation() async throws -> CLLocation {
        #if DEBUG && targetEnvironment(simulator)
        if UITestFixtures.enabled {
            if UITestFixtures.scenario.hasPrefix("checkin-nearby-") {
                // Observe genuine loading and cancellation on actual map/detail
                // entry points without requesting physical-device location.
                try await Task.sleep(for:.seconds(5))
            }
            return try UITestFixtures.location()
        }
        #endif
        try Task.checkCancellation()
        return try await withTaskCancellationHandler {
            try await withCheckedThrowingContinuation { continuation in
                guard !Task.isCancelled else {
                    continuation.resume(throwing:CancellationError()); return
                }
                guard self.continuation == nil else {
                    continuation.resume(throwing: LocationFailure("A location request is already running.")); return
                }
                self.continuation = continuation
                timeout = Task { [weak self] in
                    try? await Task.sleep(for: .seconds(15))
                    guard !Task.isCancelled else { return }
                    self?.finish(.failure(LocationFailure("Location took too long. Try again outdoors with Location Services enabled.")))
                }
                switch manager.authorizationStatus {
                case .authorizedAlways, .authorizedWhenInUse: manager.requestLocation()
                case .notDetermined: manager.requestWhenInUseAuthorization()
                default: finish(.failure(LocationFailure("Allow location access for Renfo in Settings to check in.")))
                }
            }
        } onCancel: {
            Task { @MainActor [weak self] in self?.finish(.failure(CancellationError())) }
        }
    }

    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) {
        guard continuation != nil else { return }
        switch manager.authorizationStatus {
        case .authorizedAlways, .authorizedWhenInUse: manager.requestLocation()
        case .denied, .restricted: finish(.failure(LocationFailure("Allow location access for Renfo in Settings to check in.")))
        default: break
        }
    }

    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let location = locations.last, location.horizontalAccuracy.isFinite, location.horizontalAccuracy >= 0,
              CLLocationCoordinate2DIsValid(location.coordinate),
              abs(location.timestamp.timeIntervalSinceNow) < 30 else {
            finish(.failure(LocationFailure("A fresh location is unavailable. Try again."))); return
        }
        finish(.success(location))
    }

    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) {
        finish(.failure(LocationFailure("Location is unavailable. Check Location Services and try again.")))
    }

    private func finish(_ result: Result<CLLocation, Error>) {
        guard let continuation else { return }
        self.continuation = nil; timeout?.cancel(); timeout = nil
        manager.stopUpdatingLocation()
        continuation.resume(with: result)
    }

    private struct LocationFailure: LocalizedError {
        let message: String
        init(_ message: String) { self.message = message }
        var errorDescription: String? { message }
    }
}
