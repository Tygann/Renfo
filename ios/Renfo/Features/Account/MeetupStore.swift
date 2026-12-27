import Foundation
import SwiftUI
import CoreLocation
import UIKit
import Supabase

struct MeetupContract: Decodable, Identifiable, Sendable {
    let id: String; let name: String; let expiresAt: String
}
struct MeetupInvitation: Decodable, Identifiable, Sendable {
    let id: String; let groupId: String; let name: String; let invitedBy: String; let expiresAt: String
}
struct MeetupLocation: Decodable, Sendable {
    let latitude: Double; let longitude: Double; let expiresAt: String
}
struct MeetupMember: Decodable, Identifiable, Sendable {
    let id: String; let alias: String; let avatarURL: String?; var sharing: Bool; var location: MeetupLocation?
    enum CodingKeys: String, CodingKey { case id, alias, sharing, location; case avatarURL = "avatar_url" }
    var photoURL: URL? {
        guard let avatarURL, avatarURL.hasPrefix("/api/avatars/"), UUID(uuidString: String(avatarURL.dropFirst(13))) != nil else { return nil }
        return URL(string: avatarURL, relativeTo: RenfoAPIConfig.apiBaseURL)?.absoluteURL
    }
}
struct MeetupResponse: Decodable, Sendable {
    let id: String?; let name: String?; let expiresAt: String?; let isOwner: Bool?; let memberId: String?
    let revision: String?; let nearbyRevision: String?; let leaseUntil: String?; let serverNow: String?
    var members: [MeetupMember]?; let groups: [MeetupContract]?; let invitations: [MeetupInvitation]?
    let closed: Bool?; let stopped: Bool?; let token: String?
    var meetupID: String? { guard let id, revision != nil, members != nil, serverNow != nil else { return nil }; return id }
}
struct MeetupCommand: Encodable, Sendable {
    let op: String
    var groupId: String? = nil; var name: String? = nil; var targetId: String? = nil; var inviteId: String? = nil; var inviteToken: String? = nil
    var revision: String? = nil; var nearbyRevision: String? = nil; var peerId: String? = nil; var token: String? = nil
    var latitude: Double? = nil; var longitude: Double? = nil; var ageMs: Int? = nil
}
struct LiveMeetupMarker: Identifiable {
    let member: MeetupMember; let deadline: ContinuousClock.Instant
    var id: String { member.id }
    var coordinate: CLLocationCoordinate2D? { guard let location = member.location else { return nil }; return CLLocationCoordinate2D(latitude: location.latitude, longitude: location.longitude) }
}
@MainActor enum MeetupService {
    static func execute(_ command: MeetupCommand, owner: String) async throws -> MeetupResponse {
        guard let session = await AuthService.shared.currentSession(), !session.isExpired,
              session.user.id.uuidString == owner else { throw APIError.missingAuthToken }
        let result = try await APIClient.shared.request(url: RenfoAPIConfig.apiBaseURL.appending(path: "api/meetups"), method: "POST",
            headers: ["Authorization": "Bearer \(session.accessToken)", "Cache-Control": "no-store"], body: JSONEncoder().encode(command),
            timeoutInterval: 8, cachePolicy: .reloadIgnoringLocalCacheData)
        return try APIClient.shared.decode(MeetupResponse.self, from: result)
    }
    static func date(_ value: String?) -> Date? {
        guard let value else { return nil }
        return ISO8601DateFormatter().date(from: value) ?? { let format = ISO8601DateFormatter(); format.formatOptions = [.withInternetDateTime, .withFractionalSeconds]; return format.date(from: value) }()
    }
}

/// New location manager exists only during explicit meetup sharing. Neither the
/// festival check-in pipeline nor its proof coordinates are reused or uploaded.
@MainActor final class MeetupLocationProvider: NSObject, @preconcurrency CLLocationManagerDelegate {
    private let manager = CLLocationManager()
    private var continuation: CheckedContinuation<CLLocation, Error>?
    private var timeout: Task<Void, Never>?
    override init() { super.init(); manager.delegate = self; manager.desiredAccuracy = kCLLocationAccuracyHundredMeters }
    func fresh() async throws -> CLLocation {
        #if DEBUG && targetEnvironment(simulator)
        if UITestFixtures.enabled { return try UITestFixtures.location() }
        #endif
        return try await withTaskCancellationHandler {
            try await withCheckedThrowingContinuation { continuation in
                guard self.continuation == nil else { continuation.resume(throwing: APIError.invalidResponse); return }
                self.continuation = continuation
                timeout = Task { [weak self] in
                    try? await Task.sleep(for: .seconds(8)); guard !Task.isCancelled else { return }
                    self?.finish(.failure(APIError.http(statusCode: 408, message: "A fresh location is unavailable. Try again.")))
                }
                request()
            }
        } onCancel: { Task { @MainActor [weak self] in self?.finish(.failure(CancellationError())) } }
    }
    private func request() {
        guard continuation != nil else { return }
        switch manager.authorizationStatus {
        case .authorizedAlways, .authorizedWhenInUse: manager.requestLocation()
        case .notDetermined: manager.requestWhenInUseAuthorization()
        default: finish(.failure(APIError.http(statusCode: 403, message: "Location permission is denied. You can use meetups without sharing.")))
        }
    }
    func locationManagerDidChangeAuthorization(_ manager: CLLocationManager) { request() }
    func locationManager(_ manager: CLLocationManager, didUpdateLocations locations: [CLLocation]) {
        guard let location = locations.last, CLLocationCoordinate2DIsValid(location.coordinate), location.horizontalAccuracy.isFinite, location.horizontalAccuracy >= 0,
              abs(location.timestamp.timeIntervalSinceNow) <= 10 else { finish(.failure(APIError.http(statusCode: 408, message: "A fresh location is unavailable."))); return }
        finish(.success(location))
    }
    func locationManager(_ manager: CLLocationManager, didFailWithError error: Error) { finish(.failure(APIError.http(statusCode: 408, message: "Location is unavailable. Try again."))) }
    private func finish(_ result: Result<CLLocation, Error>) { guard let continuation else { return }; self.continuation = nil; timeout?.cancel(); timeout = nil; manager.stopUpdatingLocation(); continuation.resume(with: result) }
}

@MainActor final class MeetupStore: ObservableObject {
    @Published private(set) var owner: String?
    @Published private(set) var groups: [MeetupContract]?
    @Published private(set) var invitations: [MeetupInvitation] = []
    @Published private(set) var meetup: MeetupResponse?
    @Published private(set) var markers: [LiveMeetupMarker] = []
    @Published private(set) var sharing = false
    @Published private(set) var busy = false
    @Published private(set) var error: String?
    @Published private(set) var inviteLink: URL?
    private let clock = ContinuousClock()
    private var generation = UUID()
    private var work: Task<Void, Never>?
    private var expiryWork: Task<Void, Never>?
    private var pendingStartGroup: String?
    private var stopWork: Task<Void, Never>?

    func setOwner(_ value: String?) {
        guard owner != value else { return }
        stopSharing(); owner = value; generation = UUID(); groups = nil; invitations = []; meetup = nil; inviteLink = nil; error = nil
    }
    func load() { action(MeetupCommand(op: "list")) { [weak self] response in
        guard let self, let groups = response.groups, let invites = response.invitations else { throw APIError.invalidResponse }
        self.groups = groups; self.invitations = invites
    } }
    func select(_ id: String) { action(MeetupCommand(op: "state", groupId: id), assignMeetup) }
    func create(_ name: String, id: UUID) { action(MeetupCommand(op: "create", groupId: id.uuidString, name: name), assignMeetup) }
    func join(inviteID: String? = nil, token: String? = nil) { action(MeetupCommand(op: "join", inviteId: inviteID, inviteToken: token), assignMeetup) }
    func invite(friend: FriendPerson, token: String) {
        guard let gid = meetup?.meetupID else { return }
        action(MeetupCommand(op: "invite", groupId: gid, targetId: friend.id, inviteToken: token)) { [weak self] response in
            try self?.assignMeetup(response)
            self?.inviteLink = URL(string: "https://web.renfo.app/#meetup=\(token)")
        }
    }
    func remove(_ member: MeetupMember) { guard let gid = meetup?.meetupID else { return }; if sharing { stopSharing() }; action(MeetupCommand(op: "remove", groupId: gid, peerId: member.id), assignMeetup) }
    func leave() {
        guard let current = meetup, let gid = current.meetupID else { return }
        stopSharing(); action(MeetupCommand(op: current.isOwner == true ? "close" : "leave", groupId: gid)) { [weak self] result in
            guard result.closed == true else { throw APIError.invalidResponse }; self?.meetup = nil; self?.groups = nil; self?.inviteLink = nil
        }
    }
    func showList() { stopSharing(); meetup = nil; groups = nil; inviteLink = nil; load() }
    func refresh() { if let id = meetup?.meetupID { select(id) } else { load() } }
    func clearInvite() { inviteLink = nil }
    private func assignMeetup(_ result: MeetupResponse) throws { guard result.meetupID != nil else { throw APIError.invalidResponse }; meetup = result; markers = [] }
    private func action(_ command: MeetupCommand, _ apply: @escaping (MeetupResponse) throws -> Void) {
        guard !busy, !sharing, work == nil, let owner else { return }
        let expected = generation; busy = true; error = nil
        work = Task { [weak self] in
            guard let self else { return }
            defer { if self.generation == expected { self.busy = false; self.work = nil } }
            do {
                let response = try await MeetupService.execute(command, owner: owner)
                guard !Task.isCancelled, self.generation == expected, self.owner == owner else { return }
                try apply(response)
            } catch { if !Task.isCancelled, self.generation == expected { self.error = error.localizedDescription } }
        }
    }
    private func sample(_ location: CLLocation, group: String, revision: String) throws -> MeetupCommand {
        let age = max(0, -location.timestamp.timeIntervalSinceNow)
        guard age <= 10, CLLocationCoordinate2DIsValid(location.coordinate) else { throw APIError.invalidResponse }
        return MeetupCommand(op: "location", groupId: group, revision: revision,
            latitude: (location.coordinate.latitude * 1000).rounded() / 1000, longitude: (location.coordinate.longitude * 1000).rounded() / 1000, ageMs: Int((age * 1000).rounded(.up)))
    }
    private func applyLive(_ response: MeetupResponse, started: ContinuousClock.Instant) throws {
        guard response.meetupID != nil, let now = MeetupService.date(response.serverNow), let lease = MeetupService.date(response.leaseUntil), lease > now else { throw APIError.invalidResponse }
        meetup = response
        let elapsed = started.duration(to: clock.now)
        markers = (response.members ?? []).compactMap { member in
            guard member.sharing, let location = member.location, location.latitude.isFinite, location.longitude.isFinite,
                  abs(location.latitude) <= 90, abs(location.longitude) <= 180, let expiry = MeetupService.date(location.expiresAt) else { return nil }
            let duration = Duration.seconds(min(20, expiry.timeIntervalSince(now))) - elapsed
            guard duration > .zero else { return nil }
            return LiveMeetupMarker(member: member, deadline: clock.now.advanced(by: duration))
        }
    }
    func startSharing() {
        guard !busy, !sharing, work == nil, let owner, let current = meetup, let gid = current.meetupID, let revision = current.revision else { return }
        let expected = generation; busy = true; error = nil
        work = Task { [weak self] in
            guard let self else { return }
            let provider = MeetupLocationProvider()
            do {
                var location = try await provider.fresh()
                guard !Task.isCancelled, self.generation == expected else { return }
                guard UIApplication.shared.applicationState == .active else { throw APIError.http(statusCode: 409, message: "Return to Renfo to start sharing.") }
                self.pendingStartGroup = gid
                let begun = try await MeetupService.execute(MeetupCommand(op: "start", groupId: gid, revision: revision), owner: owner)
                guard !Task.isCancelled, self.generation == expected else { return }
                guard let leaseRevision = begun.revision else { throw APIError.invalidResponse }
                if abs(location.timestamp.timeIntervalSinceNow) > 10 { location = try await provider.fresh() }
                var started = self.clock.now
                var response = try await MeetupService.execute(self.sample(location, group: gid, revision: leaseRevision), owner: owner)
                guard !Task.isCancelled, self.generation == expected else { return }
                try self.applyLive(response, started: started)
                self.pendingStartGroup = nil; self.sharing = true; self.busy = false
                self.expiryWork = Task { [weak self] in
                    while !Task.isCancelled { try? await Task.sleep(for: .milliseconds(500)); guard let self, !Task.isCancelled else { return }; self.markers.removeAll { $0.deadline <= self.clock.now } }
                }
                while !Task.isCancelled, self.generation == expected {
                    try await Task.sleep(for: .seconds(4))
                    if UIApplication.shared.applicationState != .active {
                        self.markers = []; continue
                    }
                    location = try await provider.fresh(); guard !Task.isCancelled, self.generation == expected, UIApplication.shared.applicationState == .active else { self.stopSharing(); return }
                    started = self.clock.now
                    response = try await MeetupService.execute(self.sample(location, group: gid, revision: leaseRevision), owner: owner)
                    guard !Task.isCancelled, self.generation == expected else { return }
                    try self.applyLive(response, started: started)
                }
            } catch {
                if !Task.isCancelled, self.generation == expected { self.stopSharing(); self.error = error.localizedDescription }
            }
        }
    }
    func stopSharing() {
        let gid = pendingStartGroup ?? (sharing ? meetup?.meetupID : nil)
        let previous = owner
        generation = UUID(); let expected = generation
        work?.cancel(); work = nil; expiryWork?.cancel(); expiryWork = nil
        sharing = false; busy = false; markers = []; pendingStartGroup = nil
        if var current = meetup { current.members = current.members?.map { var member = $0; member.location = nil; member.sharing = false; return member }; meetup = current }
        guard let gid, let previous else { return }
        stopWork?.cancel()
        stopWork = Task { [weak self] in
            guard let self else { return }
            do {
                let response = try await MeetupService.execute(MeetupCommand(op: "stop", groupId: gid), owner: previous)
                if self.owner == previous, self.generation == expected, self.meetup?.meetupID == gid { try self.assignMeetup(response) }
            } catch {
                if self.owner == previous, self.generation == expected, self.meetup?.meetupID == gid, self.error == nil { self.error = "Sharing stopped here. Server confirmation is unavailable; previous location expires within 20 seconds." }
            }
        }
    }
    func nearby(_ op: String, peer: MeetupMember, token: String? = nil) async throws -> MeetupResponse {
        guard sharing, let owner, let current = meetup, let gid = current.meetupID, let rev = current.revision, let niRev = current.nearbyRevision,
              markers.contains(where: { $0.id == peer.id && $0.deadline > clock.now }) else { throw APIError.http(statusCode: 409, message: "Both friends must be actively sharing.") }
        return try await MeetupService.execute(MeetupCommand(op: op, groupId: gid, revision: rev, nearbyRevision: niRev, peerId: peer.id, token: token), owner: owner)
    }
    func stopNearby() { guard let owner, let gid = meetup?.meetupID else { return }; Task { _ = try? await MeetupService.execute(MeetupCommand(op: "nearby_stop", groupId: gid), owner: owner) } }
}
