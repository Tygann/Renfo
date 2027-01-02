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
    let closed: Bool?; let stopped: Bool?; let token: String?; let inviteId: String?
    var meetupID: String? { guard let id, revision != nil, members != nil, serverNow != nil else { return nil }; return id }
}
struct MeetupCommand: Encodable, Sendable {
    let op: String
    var groupId: String? = nil; var name: String? = nil; var targetId: String? = nil; var inviteId: String? = nil; var inviteToken: String? = nil
    var revision: String? = nil; var nearbyRevision: String? = nil; var peerId: String? = nil; var token: String? = nil
    var latitude: Double? = nil; var longitude: Double? = nil; var ageMs: Int? = nil
}
struct PartyInvitationLink: Identifiable {
    let id: String
    let name: String
    let url: URL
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
        default: finish(.failure(APIError.http(statusCode: 403, message: "Location permission is denied. You can still use Renfo without sharing.")))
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
    @Published private(set) var invitationPreview: MeetupResponse?
    @Published private(set) var createdInvitations: [PartyInvitationLink] = []
    private let clock = ContinuousClock()
    private var generation = UUID()
    private var work: Task<Void, Never>?
    private var expiryWork: Task<Void, Never>?
    @Published private var pendingStartGroup: String?
    var hasActiveOrPendingSharing: Bool { sharing || pendingStartGroup != nil }
    private var stopWork: Task<Void, Never>?
    private var pendingParty: (id: UUID, name: String, friends: [(FriendPerson, String)])?
    private var previewDeadline: ContinuousClock.Instant?
    private var previewExpiry: Task<Void, Never>?

    func setOwner(_ value: String?) {
        guard owner != value else { return }
        stopSharing(); owner = value; generation = UUID(); groups = nil; invitations = []; meetup = nil; inviteLink = nil; clearPreview(); createdInvitations = []; pendingParty = nil; error = nil
    }
    func load() { action(MeetupCommand(op: "list")) { [weak self] response in
        guard let self, let groups = response.groups, let invites = response.invitations else { throw APIError.invalidResponse }
        self.groups = groups; self.invitations = invites
    } }
    func select(_ id: String) {
        guard !busy, !sharing else { return }; if meetup?.id != id { inviteLink = nil; createdInvitations = []; pendingParty = nil }
        action(MeetupCommand(op: "state", groupId: id), assignMeetup)
    }
    func create(_ name: String, id: UUID) { action(MeetupCommand(op: "create", groupId: id.uuidString, name: name), assignMeetup) }
    func previewInvitation(inviteID: String? = nil, token: String? = nil) {
        guard !busy, !sharing else { return }
        clearPreview()
        let sent = clock.now
        action(MeetupCommand(op: "preview", inviteId: inviteID, inviteToken: token)) { [weak self] response in
            guard let self, response.id != nil, response.inviteId != nil, response.name != nil, response.members != nil,
                  let now = MeetupService.date(response.serverNow), let expiry = MeetupService.date(response.expiresAt) else { throw APIError.invalidResponse }
            let remaining = Duration.seconds(min(600, expiry.timeIntervalSince(now))) - sent.duration(to: self.clock.now)
            guard remaining > .zero else { throw APIError.http(statusCode: 410, message: "Invitation expired. Review a fresh invitation.") }
            self.invitationPreview = response; self.previewDeadline = self.clock.now.advanced(by: remaining)
            self.previewExpiry = Task { [weak self] in
                try? await Task.sleep(for: remaining)
                guard !Task.isCancelled, let self else { return }
                self.clearPreview(); self.error = "Invitation expired. Review a fresh invitation."
            }
        }
    }
    func clearPreview() {
        previewExpiry?.cancel(); previewExpiry = nil; previewDeadline = nil; invitationPreview = nil
    }
    func acceptPreview() {
        guard let inviteID = invitationPreview?.inviteId, let deadline = previewDeadline, deadline > clock.now else {
            clearPreview(); error = "Invitation expired. Review a fresh invitation."; return
        }
        join(inviteID: inviteID)
    }
    // Create, then issue one authenticated invitation per selected friend.
    // A retry keeps the same party ID and each random token. Partial completion
    // is truthful and never implicitly starts location sharing.
    func createParty(_ name: String, id: UUID, friends: [(FriendPerson, String)]) {
        guard !busy, !sharing, work == nil, let owner else { return }
        if pendingParty == nil { pendingParty = (id, name, friends); createdInvitations = [] }
        guard let pending = pendingParty, pending.id == id else { return }
        let expected = generation
        busy = true; error = nil
        work = Task { [weak self] in
            guard let self else { return }
            defer { if self.generation == expected { self.busy = false; self.work = nil } }
            do {
                if self.meetup?.meetupID?.lowercased() != pending.id.uuidString.lowercased() {
                    let response = try await MeetupService.execute(MeetupCommand(op: "create", groupId: pending.id.uuidString, name: pending.name), owner: owner)
                    guard !Task.isCancelled, self.generation == expected, self.owner == owner else { return }
                    try self.assignMeetup(response)
                }
                guard let group = self.meetup?.meetupID else { throw APIError.invalidResponse }
                for (friend, token) in pending.friends where !self.createdInvitations.contains(where: { $0.id == friend.id }) {
                    let response = try await MeetupService.execute(MeetupCommand(op: "invite", groupId: group, targetId: friend.id, inviteToken: token), owner: owner)
                    guard !Task.isCancelled, self.generation == expected, self.owner == owner else { return }
                    try self.assignMeetup(response)
                    guard let url = URL(string: "https://web.renfo.app/#meetup=\(token)") else { throw APIError.invalidResponse }
                    self.createdInvitations.append(PartyInvitationLink(id: friend.id, name: friend.username, url: url))
                }
                self.pendingParty = nil
            } catch {
                if !Task.isCancelled, self.generation == expected {
                    self.error = self.meetup?.meetupID?.lowercased() == pending.id.uuidString.lowercased() ? "Party created. Some invitations could not be sent. Retry to finish." : "Could not create your party. Retry safely."
                }
            }
        }
    }
    var hasPendingParty: Bool { pendingParty != nil }
    var hasCreatedPendingParty: Bool { pendingParty?.id.uuidString.lowercased() == meetup?.meetupID?.lowercased() && pendingParty != nil }
    func retryParty() {
        guard let pending = pendingParty else { return }
        createParty(pending.name, id: pending.id, friends: pending.friends)
    }
    func join(inviteID: String? = nil, token: String? = nil) { action(MeetupCommand(op: "join", inviteId: inviteID, inviteToken: token)) { [weak self] response in try self?.assignMeetup(response); self?.clearPreview() } }
    func invite(friend: FriendPerson, token: String) {
        guard let gid = meetup?.meetupID else { return }
        action(MeetupCommand(op: "invite", groupId: gid, targetId: friend.id, inviteToken: token)) { [weak self] response in
            try self?.assignMeetup(response)
            let link = URL(string: "https://web.renfo.app/#meetup=\(token)")
            self?.inviteLink = link
            if let link {
                self?.createdInvitations.removeAll { $0.id == friend.id }
                self?.createdInvitations.append(PartyInvitationLink(id: friend.id, name: friend.username, url: link))
            }
        }
    }
    func remove(_ member: MeetupMember) { guard let gid = meetup?.meetupID else { return }; if sharing { stopSharing() }; action(MeetupCommand(op: "remove", groupId: gid, peerId: member.id), assignMeetup) }
    func leave() {
        guard let current = meetup, let gid = current.meetupID else { return }
        stopSharing(); action(MeetupCommand(op: current.isOwner == true ? "close" : "leave", groupId: gid)) { [weak self] result in
            guard result.closed == true else { throw APIError.invalidResponse }; self?.meetup = nil; self?.groups = nil; self?.inviteLink = nil; self?.createdInvitations = []; self?.pendingParty = nil; self?.loadAfterAction()
        }
    }
    private func loadAfterAction() { Task { @MainActor [weak self] in await Task.yield(); self?.load() } }
    func showList() { stopSharing(); meetup = nil; groups = nil; inviteLink = nil; createdInvitations = []; pendingParty = nil; clearPreview(); load() }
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
        sharing = false; busy = false; markers = []; pendingStartGroup = nil; clearPreview()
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

// Separate private direct-location grants. Incoming and outgoing permissions
// are deliberately independent; an accepted friendship never opts anyone in.
struct PeopleMember: Decodable, Identifiable, Sendable {
    let id: String; let alias: String; let avatarURL: String?
    var sharing: Bool; var location: MeetupLocation?
    let revision: String?; let nearbyRevision: String?; let leaseUntil: String?; let grantUntil: String?
    enum CodingKeys: String, CodingKey { case id, alias, sharing, location, revision, nearbyRevision, leaseUntil, grantUntil; case avatarURL = "avatar_url" }
    var portrait: MeetupMember { MeetupMember(id: id, alias: alias, avatarURL: avatarURL, sharing: sharing, location: location) }
}
struct NearbyTokenResponse: Decodable, Sendable {
    let token: String?; let serverNow: String?; let expiresAt: String?
}
struct PeopleResponse: Decodable, Sendable {
    let members: [PeopleMember]; let serverNow: String
}
struct PeopleCommand: Encodable, Sendable {
    let op: String; var targetId: String? = nil; var revision: String? = nil
    var nearbyRevision: String? = nil; var token: String? = nil
    var latitude: Double? = nil; var longitude: Double? = nil; var ageMs: Int? = nil
}
@MainActor final class PeopleStore: ObservableObject {
    @Published private(set) var owner: String?
    @Published private(set) var members: [PeopleMember]?
    @Published private(set) var markers: [LiveMeetupMarker] = []
    @Published private(set) var sharingIDs: Set<String> = []
    @Published private(set) var busy = false
    @Published private(set) var error: String?
    private var work: Task<Void, Never>?
    private var expiryWork: Task<Void, Never>?
    private var generation = UUID()
    private let clock = ContinuousClock()
    private var locallyRevokedFriends:Set<String> = []
    private var activeRevisions: [String: String] = [:]
    private var pendingID: String?
    private var startSent = false
    private var stopping = false
    var hasActiveOrPendingSharing: Bool { !sharingIDs.isEmpty || pendingID != nil }
    private var deadlines: [String: ContinuousClock.Instant] = [:]
    private var shareError: String?

    private func execute(_ command: PeopleCommand, owner: String) async throws -> PeopleResponse {
        guard let session = await AuthService.shared.currentSession(), !session.isExpired, session.user.id.uuidString == owner else { throw APIError.missingAuthToken }
        let result = try await APIClient.shared.request(url: RenfoAPIConfig.apiBaseURL.appending(path: "api/people"), method: "POST",
            headers: ["Authorization": "Bearer \(session.accessToken)", "Cache-Control": "no-store"], body: JSONEncoder().encode(command),
            timeoutInterval: 8, cachePolicy: .reloadIgnoringLocalCacheData)
        return try APIClient.shared.decode(PeopleResponse.self, from: result)
    }
    func setOwner(_ next: String?) {
        guard owner != next else { return }
        suspend(); owner = next; members = nil; error = nil; shareError = nil; locallyRevokedFriends=[]
        if next != nil { refresh() }
    }
    /// No location request is made by passive state refresh.
    func refresh() {
        guard owner != nil, !busy else { return }
        restart()
    }
    func member(_ id: String) -> PeopleMember? { members?.first(where: { $0.id == id }) }
    func marker(_ id: String) -> LiveMeetupMarker? { markers.first { $0.id == id && $0.deadline > clock.now } }
    func invalidateRemovedFriends(_ ids:Set<String>) {
        guard owner != nil,!ids.isEmpty else{return}
        let active=ids.filter{sharingIDs.contains($0) || activeRevisions[$0] != nil || pendingID==$0}
        locallyRevokedFriends.formUnion(ids)
        // The friendship mutation already revoked the relationship server-side.
        // Drop the local marker before another response can be rendered.
        markers.removeAll{ids.contains($0.id)}
        members?.removeAll{ids.contains($0.id)}
        if active.count==1,let id=active.first {stop(id)}
        else if !active.isEmpty {stop()}
        else if !busy {restart()}
    }
    func restoreAcceptedFriends(_ ids:Set<String>) {
        locallyRevokedFriends.subtract(ids)
        refresh()
    }
    private func apply(_ result: PeopleResponse, sent: ContinuousClock.Instant) throws {
        guard let now = MeetupService.date(result.serverNow) else { throw APIError.invalidResponse }
        let elapsed = sent.duration(to: clock.now)
        let authorizedMembers=result.members.filter{!locallyRevokedFriends.contains($0.id)}
        members = authorizedMembers
        markers = authorizedMembers.compactMap { person in
            guard person.sharing, let location = person.location, location.latitude.isFinite, location.longitude.isFinite,
                  abs(location.latitude) <= 90, abs(location.longitude) <= 180, let expiry = MeetupService.date(location.expiresAt) else { return nil }
            let duration = Duration.seconds(min(20, expiry.timeIntervalSince(now))) - elapsed
            guard duration > .zero else { return nil }
            return LiveMeetupMarker(member: person.portrait, deadline: clock.now.advanced(by: duration))
        }
        // Do not silently restore an outgoing lease after reopening. Only
        // explicit in-session start may add an active revision.
        for (id, rev) in activeRevisions {
            guard let person = authorizedMembers.first(where: { $0.id == id }), person.revision == rev,
                  let lease = MeetupService.date(person.leaseUntil), let grant = MeetupService.date(person.grantUntil) else {
                activeRevisions.removeValue(forKey: id); deadlines.removeValue(forKey: id); sharingIDs.remove(id); continue
            }
            let duration = Duration.seconds(min(35, min(lease, grant).timeIntervalSince(now))) - elapsed
            if duration > .zero { deadlines[id] = clock.now.advanced(by: duration) }
            else { activeRevisions.removeValue(forKey: id); deadlines.removeValue(forKey: id); sharingIDs.remove(id) }
        }
        error = shareError
    }
    private func current(_ expected: UUID, _ owner: String) -> Bool {
        !Task.isCancelled && generation == expected && self.owner == owner
    }
    private func locationCommand(_ location: CLLocation, id: String, revision: String) throws -> PeopleCommand {
        let age = max(0, -location.timestamp.timeIntervalSinceNow)
        guard age <= 10, CLLocationCoordinate2DIsValid(location.coordinate), UIApplication.shared.applicationState == .active else { throw APIError.invalidResponse }
        return PeopleCommand(op: "location", targetId: id, revision: revision,
            latitude: (location.coordinate.latitude * 1000).rounded() / 1000, longitude: (location.coordinate.longitude * 1000).rounded() / 1000,
            ageMs: Int((age * 1000).rounded(.up)))
    }
    private func resetWork() -> UUID {
        generation = UUID(); work?.cancel(); work = nil
        return generation
    }
    private func startExpiry() {
        guard expiryWork == nil else { return }
        expiryWork = Task { [weak self] in
            while !Task.isCancelled {
                try? await Task.sleep(for: .milliseconds(500))
                guard !Task.isCancelled, let self else { return }
                let expired = Set(self.markers.filter { $0.deadline <= self.clock.now }.map(\.id))
                if !expired.isEmpty {
                    self.markers.removeAll { expired.contains($0.id) }
                    self.members = self.members?.map { member in
                        guard expired.contains(member.id) else { return member }
                        var cleared = member; cleared.location = nil; cleared.sharing = false; return cleared
                    }
                }
                for (id, deadline) in self.deadlines where deadline <= self.clock.now {
                    self.activeRevisions.removeValue(forKey: id); self.deadlines.removeValue(forKey: id); self.sharingIDs.remove(id)
                }
            }
        }
    }
    private func restart() {
        guard let owner else { return }
        let expected = resetWork()
        startExpiry()
        work = Task { [weak self] in
            guard let self else { return }
            await self.loop(expected: expected, owner: owner)
        }
    }
    private func loop(expected: UUID, owner: String) async {
        while current(expected, owner) {
            do {
                if UIApplication.shared.applicationState != .active {
                    markers = []
                    try await Task.sleep(for: .seconds(1))
                    continue
                }
                let targets = activeRevisions
                if targets.isEmpty {
                    let sent = clock.now
                    let result = try await execute(PeopleCommand(op: "state"), owner: owner)
                    guard current(expected, owner) else { return }; try apply(result, sent: sent)
                } else {
                    let location = try await MeetupLocationProvider().fresh()
                    guard current(expected, owner) else { return }
                    for (id, revision) in targets {
                        guard current(expected, owner), activeRevisions[id] == revision else { continue }
                        let sent = clock.now
                        let response = try await execute(try locationCommand(location, id: id, revision: revision), owner: owner)
                        guard current(expected, owner) else { return }; try apply(response, sent: sent)
                    }
                }
                try await Task.sleep(for: .seconds(4))
            } catch {
                guard current(expected, owner) else { return }
                if case APIError.http(let status, _) = error, status == 401 || status == 403 {
                    setOwner(nil); self.error = "People is unavailable for this account."; return
                }
                failClosed("People unavailable. Sharing stopped here; previous locations expire within 20 seconds.")
                // No automatic resume of outgoing sharing after an interruption.
                try? await Task.sleep(for: .seconds(4))
            }
        }
    }
    func share(with id: String) {
        guard let owner, let person = member(id), !busy, !sharingIDs.contains(id), activeRevisions.count < 8 else { return }
        let expected = resetWork(); busy = true; error = nil; shareError = nil; pendingID = id
        work = Task { [weak self] in
            guard let self else { return }
            do {
                let location = try await MeetupLocationProvider().fresh()
                guard self.current(expected, owner), UIApplication.shared.applicationState == .active else { return }
                self.startSent = true
                let response = try await self.execute(PeopleCommand(op: "start", targetId: id, revision: person.revision), owner: owner)
                guard self.current(expected, owner) else { return }
                guard let revision = response.members.first(where: { $0.id == id })?.revision else { throw APIError.invalidResponse }
                self.activeRevisions[id] = revision
                let sent = self.clock.now
                let sample = try await self.execute(try self.locationCommand(location, id: id, revision: revision), owner: owner)
                guard self.current(expected, owner) else { return }
                try self.apply(sample, sent: sent)
                guard self.activeRevisions[id] != nil else { throw APIError.invalidResponse }
                self.sharingIDs.insert(id); self.pendingID = nil; self.startSent = false; self.busy = false
            } catch {
                guard self.current(expected, owner) else { return }
                self.shareError = String(error.localizedDescription.prefix(200))
                self.failClosed(self.shareError ?? "Could not start sharing. Try again.")
            }
            if self.current(expected, owner) { await self.loop(expected: expected, owner: owner) }
        }
    }
    private func failClosed(_ message: String) {
        let mayHaveShared = !activeRevisions.isEmpty || startSent
        activeRevisions = [:]; deadlines = [:]; sharingIDs = []; pendingID = nil; startSent = false; busy = false; markers = []; error = message
        members = members?.map { var cleared = $0; cleared.location = nil; cleared.sharing = false; return cleared }
        if mayHaveShared, let owner { Task { _ = try? await execute(PeopleCommand(op: "stop_all"), owner: owner) } }
    }
    func stop(_ id: String? = nil) {
        guard !stopping, let owner else { return }
        stopping = true
        let expected = resetWork()
        if let id { activeRevisions.removeValue(forKey: id); deadlines.removeValue(forKey: id); sharingIDs.remove(id) }
        else { activeRevisions = [:]; deadlines = [:]; sharingIDs = [] }
        pendingID = nil; startSent = false; busy = true; markers = []; shareError = nil
        members = members?.map { var cleared = $0; cleared.location = nil; cleared.sharing = false; return cleared }
        work = Task { [weak self] in
            guard let self else { return }
            do {
                let sent = self.clock.now
                let response = try await self.execute(PeopleCommand(op: id == nil ? "stop_all" : "stop", targetId: id), owner: owner)
                guard self.current(expected, owner) else { return }
                try self.apply(response, sent: sent)
            } catch {
                guard self.current(expected, owner) else { return }
                self.shareError = "Sharing stopped here. Server confirmation is unavailable; previous location expires within 20 seconds."
                self.failClosed(self.shareError ?? "Sharing stopped here.")
            }
            guard self.current(expected, owner) else { return }
            self.busy = false; self.stopping = false; await self.loop(expected: expected, owner: owner)
        }
    }
    // Direct nearby token exchange is scoped to this exact friend account.
    // Party membership/peer IDs are never accepted on this endpoint.
    func canFindNearby(_ id: String) -> Bool {
        sharingIDs.contains(id) && marker(id) != nil && member(id)?.nearbyRevision != nil && activeRevisions[id] != nil
    }
    func nearby(_ op: String, id: String, token: String? = nil) async throws -> NearbyTokenResponse {
        guard canFindNearby(id), let owner, let revision = activeRevisions[id], let nearbyRevision = member(id)?.nearbyRevision else { throw APIError.http(statusCode: 409, message: "Both friends must actively share before finding each other nearby.") }
        let expected = generation
        guard let session = await AuthService.shared.currentSession(), !session.isExpired, session.user.id.uuidString == owner else { throw APIError.missingAuthToken }
        let command = PeopleCommand(op: op, targetId: id, revision: revision, nearbyRevision: nearbyRevision, token: token)
        let result = try await APIClient.shared.request(url: RenfoAPIConfig.apiBaseURL.appending(path: "api/people"), method: "POST",
            headers: ["Authorization": "Bearer \(session.accessToken)", "Cache-Control": "no-store"], body: JSONEncoder().encode(command),
            timeoutInterval: 8, cachePolicy: .reloadIgnoringLocalCacheData)
        guard current(expected, owner), canFindNearby(id) else { throw APIError.invalidResponse }
        return try APIClient.shared.decode(NearbyTokenResponse.self, from: result)
    }
    func stopNearby(_ id: String) {
        guard let owner else { return }
        Task {
            // The server revokes the pair even when coarse sharing has ended.
            guard let session = await AuthService.shared.currentSession(), !session.isExpired, session.user.id.uuidString == owner else { return }
            _ = try? await APIClient.shared.request(url: RenfoAPIConfig.apiBaseURL.appending(path: "api/people"), method: "POST",
                headers: ["Authorization": "Bearer \(session.accessToken)", "Cache-Control": "no-store"], body: JSONEncoder().encode(PeopleCommand(op: "nearby_stop", targetId: id)),
                timeoutInterval: 8, cachePolicy: .reloadIgnoringLocalCacheData)
        }
    }
    func suspend() {
        let previous = owner; let needsStop = !activeRevisions.isEmpty || startSent
        _ = resetWork(); expiryWork?.cancel(); expiryWork = nil
        activeRevisions = [:]; deadlines = [:]; sharingIDs = []; pendingID = nil; startSent = false; markers = []; members = nil; busy = false; shareError = nil
        if needsStop, let previous { Task { _ = try? await execute(PeopleCommand(op: "stop_all"), owner: previous) } }
    }
}

// Stationary, user-chosen party coordination is independent from the live
// location lease. No location provider, Nearby token or background upload.
struct PartyRendezvous: Codable, Equatable, Sendable {
    let label: String
    let latitude: Double
    let longitude: Double
    var coordinate: CLLocationCoordinate2D { CLLocationCoordinate2D(latitude: latitude, longitude: longitude) }
}
struct PartyArrival: Decodable, Identifiable, Sendable {
    let id: String
    let alias: String
    let arrived: Bool
}
struct PartyCoordination: Decodable, Sendable {
    let groupId: String
    let memberId: String
    let isOwner: Bool
    let meetingRevision: String
    let arrivalRevision: String
    let rendezvous: PartyRendezvous?
    let members: [PartyArrival]
    let serverNow: String
    let expiresAt: String
    var myArrival: Bool { members.first { $0.id == memberId }?.arrived == true }
}
struct PartyCoordinationCommand: Encodable, Sendable {
    let op: String
    let groupId: String
    var expectedMeetingRevision: String? = nil
    var expectedArrivalRevision: String? = nil
    var label: String? = nil
    var latitude: Double? = nil
    var longitude: Double? = nil
    var arrived: Bool? = nil
}
@MainActor final class PartyCoordinationStore: ObservableObject {
    @Published private(set) var snapshot: PartyCoordination?
    @Published private(set) var error: String?
    @Published private(set) var notice: String?
    @Published private(set) var loading = false
    @Published private(set) var mutating = false
    @Published private(set) var pending: PartyCoordinationCommand?
    private let owner: String
    private let group: String
    private let clock = ContinuousClock()
    private var generation = UUID()
    private var work: Task<Void, Never>?
    private var expiry: Task<Void, Never>?

    init(owner: String, group: String) { self.owner=owner; self.group=group }
    func reset() {
        generation=UUID(); work?.cancel(); work=nil; expiry?.cancel(); expiry=nil
        snapshot=nil; error=nil; notice=nil; loading=false; mutating=false; pending=nil
    }
    func refresh() async {
        guard work==nil, pending==nil else { return }
        let expected=generation
        loading=snapshot==nil && error==nil
        let task=Task { @MainActor [weak self] in
            guard let self else { return }
            defer { if self.generation==expected { self.work=nil;self.loading=false } }
            do {
                let result=try await self.execute(PartyCoordinationCommand(op:"coordination",groupId:self.group))
                guard !Task.isCancelled,self.generation==expected else { return }
                try self.apply(result)
                self.error=nil
            } catch {
                guard !Task.isCancelled,self.generation==expected else { return }
                self.snapshot=nil;self.error=error.localizedDescription
            }
        }
        work=task;await task.value
    }
    func setPoint(_ point:PartyRendezvous, expected:String) {
        guard snapshot?.isOwner==true else { return }
        mutate(PartyCoordinationCommand(op:"set_rendezvous",groupId:group,expectedMeetingRevision:expected,label:point.label,latitude:point.latitude,longitude:point.longitude))
    }
    func clearPoint() {
        guard let snapshot,snapshot.isOwner else { return }
        mutate(PartyCoordinationCommand(op:"clear_rendezvous",groupId:group,expectedMeetingRevision:snapshot.meetingRevision))
    }
    func setArrival(_ arrived:Bool) {
        guard let snapshot,snapshot.rendezvous != nil else { return }
        mutate(PartyCoordinationCommand(op:"set_arrival",groupId:group,expectedMeetingRevision:snapshot.meetingRevision,expectedArrivalRevision:snapshot.arrivalRevision,arrived:arrived))
    }
    func retry() { if let pending { mutate(pending) } }
    func reload() { pending=nil; Task { await refresh() } }
    private func mutate(_ command:PartyCoordinationCommand) {
        guard !mutating else { return }
        generation=UUID();work?.cancel();let expected=generation
        pending=command;mutating=true;loading=false;error=nil;notice=nil
        work=Task { @MainActor [weak self] in
            guard let self else { return }
            defer { if self.generation==expected { self.work=nil;self.mutating=false } }
            do {
                let result=try await self.execute(command)
                guard !Task.isCancelled,self.generation==expected else { return }
                try self.apply(result);self.pending=nil
                self.notice=command.op=="set_arrival" ? "Arrival status updated." : "Rendezvous updated."
            } catch {
                guard !Task.isCancelled,self.generation==expected else { return }
                self.snapshot=nil;self.error=error.localizedDescription
                if let api=error as? APIError {
                    switch api {
                    case .http(400,_),.http(401,_),.http(403,_),.http(404,_),.http(409,_),.missingAuthToken: self.pending=nil
                    default: break
                    }
                }
            }
        }
    }
    private func execute(_ command:PartyCoordinationCommand) async throws -> (PartyCoordination, ContinuousClock.Instant) {
        let started=clock.now
        guard let session=await AuthService.shared.currentSession(),!session.isExpired,session.user.id.uuidString==owner else { throw APIError.missingAuthToken }
        let response=try await APIClient.shared.request(url:RenfoAPIConfig.apiBaseURL.appending(path:"api/meetups"),
            method:"POST",headers:["Authorization":"Bearer \\(session.accessToken)","Cache-Control":"no-store"],
            body:JSONEncoder().encode(command),timeoutInterval:8,cachePolicy:.reloadIgnoringLocalCacheData)
        return (try APIClient.shared.decode(PartyCoordination.self,from:response),started)
    }
    private func apply(_ value:(PartyCoordination, ContinuousClock.Instant)) throws {
        let (result,started)=value
        guard result.groupId.lowercased()==group.lowercased(),UUID(uuidString:result.memberId) != nil,
              UUID(uuidString:result.meetingRevision) != nil,UUID(uuidString:result.arrivalRevision) != nil,
              result.members.count<=8,Set(result.members.map(\.id)).count==result.members.count,
              result.members.allSatisfy({UUID(uuidString:$0.id) != nil && !$0.alias.contains("@")}),
              result.members.contains(where:{$0.id==result.memberId}),
              let now=MeetupService.date(result.serverNow),let end=MeetupService.date(result.expiresAt) else { throw APIError.invalidResponse }
        if let point=result.rendezvous {
            guard CLLocationCoordinate2DIsValid(point.coordinate),!point.label.isEmpty,point.label.count<=60 else { throw APIError.invalidResponse }
        }
        let remaining=Duration.seconds(min(30,end.timeIntervalSince(now)))-started.duration(to:clock.now)
        guard remaining > .zero else { throw APIError.http(statusCode:410,message:"Party ended or its status expired.") }
        snapshot=result;expiry?.cancel()
        expiry=Task { @MainActor [weak self] in
            try? await Task.sleep(for:remaining)
            guard !Task.isCancelled,let self else { return }
            self.snapshot=nil;self.error="Party status expired. Refresh to check access."
        }
    }
}
