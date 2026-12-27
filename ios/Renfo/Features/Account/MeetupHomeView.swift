import SwiftUI
import UIKit
import CoreImage.CIFilterBuiltins
import Security

struct MeetupHomeView: View {
    @ObservedObject var store: MeetupStore
    @EnvironmentObject private var sessionStore: SessionStore
    @State private var name = ""
    @State private var code = ""
    @State private var createID = UUID()
    @State private var friends: [FriendPerson] = []
    @State private var friendError: String?
    @State private var inviteTarget: String?
    @State private var inviteToken: String?
    @State private var selectedPeer: MeetupMember?
    @State private var confirmLeave = false
    @State private var removing: MeetupMember?
    @State private var showQR = false
    private var disabled: Bool { store.busy || store.sharing }
    var body: some View {
        List {
            if sessionStore.userID == nil {
                ContentUnavailableView("Sign in to use Friends", systemImage: "person.2", description: Text("Open Account to sign in. Your location is never shared by adding a friend."))
            } else {
                Section { Text("Meetups are private and expire in four hours. Only accepted friends who both actively share see each other’s approximate location. Sharing stops when you leave Renfo or go offline.").font(.footnote).foregroundStyle(.secondary) }
                if let error = store.error { Section { Text(error).foregroundStyle(.secondary); Button("Refresh") { store.refresh() }.disabled(disabled) } }
                if let meetup = store.meetup, meetup.meetupID != nil { activeMeetup(meetup) }
                else { meetupList }
                Section { NavigationLink { FriendsView() } label: { Label("Manage Friends", systemImage: "person.2") } }
            }
        }.navigationTitle("Meetups").navigationBarTitleDisplayMode(.inline)
        .task(id: sessionStore.userID) { store.setOwner(sessionStore.userID); if store.meetup == nil { store.load() } }
        .task(id: store.meetup?.id) { inviteToken = nil; inviteTarget = nil; store.clearInvite(); await loadFriends() }
        .sheet(item: $selectedPeer) { peer in NavigationStack { NearbyFriendView(store: store, peer: peer) } }
        .confirmationDialog(store.meetup?.isOwner == true ? "End meetup for everyone?" : "Leave meetup?", isPresented: $confirmLeave, titleVisibility: .visible) {
            Button(store.meetup?.isOwner == true ? "End Meetup" : "Leave Meetup", role: .destructive) { store.leave() }
        }
        .confirmationDialog("Remove friend from meetup?", isPresented: Binding(get: { removing != nil }, set: { if !$0 { removing = nil } }), titleVisibility: .visible, presenting: removing) { member in
            Button("Remove \(member.alias)", role: .destructive) { store.remove(member); removing = nil }
        }
        .sheet(isPresented: $showQR) {
            if let url = store.inviteLink {
                NavigationStack { VStack(spacing: 16) {
                    if let image = qrImage(url.absoluteString) { Image(uiImage: image).interpolation(.none).resizable().scaledToFit().frame(width: 220, height: 220).accessibilityLabel("Private meetup invitation QR code") }
                    Text("Only the invited, signed-in friend can join. The invitation expires in ten minutes.").foregroundStyle(.secondary).multilineTextAlignment(.center)
                    ShareLink(item: url) { Label("Share Invitation", systemImage: "square.and.arrow.up") }.buttonStyle(.glassProminent)
                }.padding().navigationTitle("Invitation").navigationBarTitleDisplayMode(.inline).toolbar { ToolbarItem(placement: .cancellationAction) { Button("Close", systemImage: "xmark") { showQR = false } } } }
            }
        }
    }
    @ViewBuilder private var meetupList: some View {
        Section("My Meetups") {
            if let groups = store.groups {
                if groups.isEmpty { Text("No active meetups.").foregroundStyle(.secondary) }
                ForEach(groups) { group in Button(group.name) { store.select(group.id) }.disabled(store.busy) }
            } else if store.error == nil { ProgressView("Loading meetups…") }
        }
        if !store.invitations.isEmpty { Section("Invitations") { ForEach(store.invitations) { invite in
            VStack(alignment: .leading, spacing: 8) {
                Text(invite.name).font(.headline); Text("Invited by \(invite.invitedBy)").foregroundStyle(.secondary)
                Button("Join") { store.join(inviteID: invite.id) }.buttonStyle(.borderedProminent).disabled(store.busy).accessibilityLabel("Join \(invite.name)")
            }
        } } }
        Section("New Meetup") {
            TextField("Meetup name", text: $name).onChange(of: name) { _, _ in createID = UUID() }.accessibilityIdentifier("meetups.name")
            Button("Create Meetup") { store.create(String(name.trimmingCharacters(in: .whitespacesAndNewlines).prefix(60)), id: createID) }.disabled(store.busy || name.trimmingCharacters(in: .whitespacesAndNewlines).isEmpty).accessibilityIdentifier("meetups.create")
        }
        Section("Invitation Link") {
            TextField("Invitation link or code", text: $code).textInputAutocapitalization(.never).autocorrectionDisabled()
            Button("Join") { if let token = parsedToken { store.join(token: token) } }.disabled(store.busy || parsedToken == nil)
        }
    }
    @ViewBuilder private func activeMeetup(_ meetup: MeetupResponse) -> some View {
        Section {
            Text(meetup.name ?? "Meetup").font(.headline)
            if let date = MeetupService.date(meetup.expiresAt) { Text("Ends \(date.formatted(date: .omitted, time: .shortened))").foregroundStyle(.secondary) }
            if store.sharing {
                Label("Sharing approximate location", systemImage: "location.fill").foregroundStyle(.tint).accessibilityIdentifier("meetups.sharing")
                Button("Stop Sharing", role: .destructive) { store.stopSharing() }.accessibilityIdentifier("meetups.stop")
            } else {
                Button("Share My Approximate Location") { store.startSharing() }.disabled(store.busy).accessibilityIdentifier("meetups.start")
                if store.busy { ProgressView(); Button("Cancel") { store.stopSharing() } }
            }
            Button("All Meetups") { store.showList() }.disabled(store.busy)
            Button(meetup.isOwner == true ? "End Meetup" : "Leave Meetup", role: .destructive) { confirmLeave = true }.disabled(store.busy)
        }
        Section("Friends in this Meetup") {
            ForEach(meetup.members ?? []) { member in
                VStack(alignment: .leading, spacing: 8) {
                    HStack(spacing: 12) {
                        PersonPortrait(name: member.alias, url: member.photoURL)
                        VStack(alignment: .leading) {
                            Text(member.alias + (member.id == meetup.memberId ? " (You)" : "")).font(.body)
                            Text(member.id == meetup.memberId && store.sharing ? "Sharing" : store.sharing && store.markers.contains(where: {$0.id == member.id}) ? "Approximate location live" : "Location unavailable").font(.caption).foregroundStyle(.secondary)
                        }
                    }
                    if member.id != meetup.memberId {
                        HStack { Button("Find Nearby", systemImage: "location.north.line") { selectedPeer = member }.disabled(!store.sharing || !store.markers.contains(where: { $0.id == member.id }) || !NearbyFriendFinder.supported).accessibilityIdentifier("meetups.find-nearby.\(member.id)")
                            if meetup.isOwner == true { Button("Remove", role: .destructive) { removing = member }.disabled(store.busy) }
                        }.buttonStyle(.bordered)
                        if !NearbyFriendFinder.supported { Text("Precision finding is unavailable on this device.").font(.caption).foregroundStyle(.secondary) }
                    }
                }
            }
        }
        if meetup.isOwner == true { Section("Invite a Friend") {
            if let friendError { Text(friendError).foregroundStyle(.secondary); Button("Retry") { Task { await loadFriends() } } }
            else if friends.isEmpty { Text("Add accepted friends first.").foregroundStyle(.secondary) }
            ForEach(friends) { friend in
                ViewThatFits(in: .horizontal) {
                    HStack { FriendIdentityRow(person: friend); Spacer(); inviteButton(friend) }
                    VStack(alignment: .leading, spacing: 8) { FriendIdentityRow(person: friend); inviteButton(friend) }
                }
            }
            if let url = store.inviteLink { ShareLink(item: url) { Label("Share Invitation", systemImage: "square.and.arrow.up") }; Button("Show QR Code", systemImage: "qrcode") { showQR = true } }
        } }
    }
    private func inviteButton(_ friend: FriendPerson) -> some View {
        Button("Invite") { invite(friend) }
            .buttonStyle(.bordered)
            .disabled(disabled)
            .accessibilityLabel("Invite \(friend.username)")
    }
    private var parsedToken: String? {
        let raw = code.trimmingCharacters(in: .whitespacesAndNewlines)
        let token = raw.components(separatedBy: "#meetup=").last ?? raw
        return token.count == 32 && token.unicodeScalars.allSatisfy { "0123456789abcdefABCDEF".unicodeScalars.contains($0) } ? token.lowercased() : nil
    }
    private func invite(_ friend: FriendPerson) {
        if inviteTarget != friend.id || inviteToken == nil {
            var bytes = [UInt8](repeating: 0, count: 16)
            guard SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes) == errSecSuccess else { friendError = "Could not create an invitation. Try again."; return }
            inviteTarget = friend.id; inviteToken = bytes.map { String(format: "%02x", $0) }.joined()
        }
        guard let inviteToken else { return }; store.invite(friend: friend, token: inviteToken)
    }
    private func loadFriends() async {
        guard store.meetup?.isOwner == true, let owner = sessionStore.userID else { return }
        let group = store.meetup?.id; friendError = nil
        do {
            let response = try await FriendsService.execute(FriendCommand(op: "list"), owner: owner)
            guard !Task.isCancelled, sessionStore.userID == owner, store.meetup?.id == group else { return }
            friends = (response.people ?? []).filter { $0.status == .friend }
        } catch { if !Task.isCancelled, store.meetup?.id == group { friendError = "Friends unavailable. Try again." } }
    }
    private func qrImage(_ value: String) -> UIImage? {
        let filter = CIFilter.qrCodeGenerator(); filter.message = Data(value.utf8)
        guard let output = filter.outputImage?.transformed(by: CGAffineTransform(scaleX: 8, y: 8)), let image = CIContext().createCGImage(output, from: output.extent) else { return nil }
        return UIImage(cgImage: image)
    }
}

struct MeetupPortrait: View {
    let member: MeetupMember
    var body: some View {
        AsyncImage(url: member.photoURL) { phase in
            if let image = phase.image { image.resizable().scaledToFill() }
            else { ZStack { Circle().fill(Color.accentColor); Text(String(member.alias.prefix(1)).uppercased()).foregroundStyle(.white).font(.headline) } }
        }.clipShape(Circle()).accessibilityHidden(true)
    }
}
