import SwiftUI
import UIKit
import CoreLocation
import MapKit
import CoreImage.CIFilterBuiltins
import Security
import VisionKit
import AVFoundation

/// The sheet and its initial destination are one value, avoiding a race
/// between presenting a boolean sheet and capturing its selected avatar.
enum PeoplePresentation: Identifiable {
    case home, person(String), partyPerson(String)
    var id: String {
        switch self {
        case .home: "home"
        case .person(let id): "person:\(id)"
        case .partyPerson(let id): "partyPerson:\(id)"
        }
    }
}

/// The same People navigation works as a map sheet or a first-class tab.
/// Parties are separate navigable actions and never imply location consent.
struct MeetupHomeView: View {
    @ObservedObject var store: MeetupStore
    @ObservedObject var people: PeopleStore
    @Environment(\.dismiss) private var dismiss
    @EnvironmentObject private var sessionStore: SessionStore
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.dynamicTypeSize) private var dynamicType
    @StateObject private var friends:FriendsScreenStore
    @State private var showAddFriend=false
    @State private var path: [PeopleRoute]
    private let embedded: Bool
    private let managesOwner: Bool
    private let openAccount: (() -> Void)?
    private let locateOnMap: ((String) -> Void)?
    init(store: MeetupStore, people: PeopleStore, presentation: PeoplePresentation,
         embedded: Bool = false, managesOwner: Bool = true,
         friendsStore:FriendsScreenStore?=nil, openAccount: (() -> Void)? = nil, locateOnMap: ((String) -> Void)? = nil) {
        self.store = store
        self.people = people
        self.embedded = embedded
        self.managesOwner = managesOwner
        _friends=StateObject(wrappedValue:friendsStore ?? FriendsScreenStore())
        _showAddFriend=State(initialValue:embedded && friendsStore?.searchPresented == true)
        self.openAccount = openAccount
        self.locateOnMap = locateOnMap
        switch presentation {
        case .home: _path = State(initialValue: [])
        case .person(let id): _path = State(initialValue: [.person(id)])
        case .partyPerson(let id): _path = State(initialValue: [.partyPerson(id)])
        }
    }
    var body: some View {
        NavigationStack(path: $path) {
        List {
            if sessionStore.userID == nil {
                ContentUnavailableView("Sign in to use People", systemImage: "person.2", description: Text("Adding friends never shares your location."))
            } else {
                if embedded {
                    embeddedFriendSections
                } else {
                    legacyFriendSections
                }
                if let owner=sessionStore.userID {
                    Section {
                        NavigationLink { MessageInboxView(owner:owner) } label: { Label("Messages",systemImage:"message") }
                            .accessibilityIdentifier("messages.inbox.open")
                    }
                }
                if embedded, people.hasActiveOrPendingSharing {
                    Section { Button("Stop Sharing", systemImage: "location.slash", role: .destructive) { people.stop() } }
                }
                partiesSections
            }
        }
        .listStyle(.insetGrouped)
        .accessibilityHidden(embedded && showAddFriend)
        .navigationTitle("People").navigationBarTitleDisplayMode(embedded ? .large : .inline)
        .toolbar {
            if embedded, let openAccount {
                if #available(iOS 27.1,*) {addFriendToolbarItem.axisBehavior(.verticalPreferred)} else {addFriendToolbarItem}
                ToolbarSpacer(.fixed,placement:.primaryAction)
                RenfoTabAccountToolbarItem(action: openAccount)
            } else if !embedded {
                ToolbarItem(placement: .cancellationAction) {
                    Button("Close", systemImage: "xmark") { dismiss() }.labelStyle(.iconOnly).tint(.primary).accessibilityIdentifier("people.close")
                }
            }
        }
        .sheet(isPresented:$showAddFriend,onDismiss:{if scenePhase != .background {friends.clearSearch()}}) {
            NavigationStack { AddFriendSheet(store:friends) }
        }
        .task(id:"\(sessionStore.userID ?? "guest"):\(scenePhase == .background)") {
            guard embedded else{return}
            guard scenePhase != .background else{return}
            await friends.syncOwner(sessionStore.userID)
        }
        .onChange(of:sessionStore.userID) {_,owner in
            guard embedded else{return}
            showAddFriend=false;path=[]
            if friends.owner != owner {friends.reset()}
        }
        .onChange(of:scenePhase) {_,phase in
            if embedded,phase == .background {path=[];if !friends.searchPresented {showAddFriend=false}}
        }
        .onChange(of:friends.searchPresented) {_,shown in
            if !shown && scenePhase != .background {showAddFriend=false}
        }
        .onChange(of:acceptedFriendIDs) {old,new in
            guard embedded,let old,let new,let owner=sessionStore.userID,people.owner==owner else{return}
            let removed=old.subtracting(new)
            if !removed.isEmpty {people.invalidateRemovedFriends(removed)}
            let added=new.subtracting(old)
            if !added.isEmpty {people.restoreAcceptedFriends(added)}
        }
        .task(id: sessionStore.userID) {
            if managesOwner { store.setOwner(sessionStore.userID) }
            if store.owner != nil, store.owner == sessionStore.userID,
               store.meetup == nil, store.groups == nil, !store.busy { store.load() }
        }
        .refreshable {
            guard let owner = sessionStore.userID, store.owner == owner else { return }
            store.refresh()
            if people.owner == owner { people.refresh() }
            if embedded,friends.owner==owner {await friends.refresh()}
        }
        .navigationDestination(for: PeopleRoute.self) { route in
            destination(for: route)
        }
        }
        .interactiveDismissDisabled(store.busy)
    }

    @ViewBuilder private func destination(for route: PeopleRoute) -> some View {
        switch route {
        case .person(let id): PersonLocationView(people: people, id: id, locateOnMap: locateOnMap)
        case .friend(let id): FriendDetailView(store:friends,id:id,locationStore:people,locateOnMap:locateOnMap)
        case .party: PartyDetailView(store: store)
        case .partyPerson(let id): PartyPeerLocationView(store: store, id: id)
        case .create: CreatePartyView(store: store) { path = [.party] }
        case .join: JoinPartyView(store: store) { path = [.party] }
        }
    }

    @ViewBuilder private var legacyFriendSections: some View {
        if let error = people.error {
            Section { Label(error, systemImage: "exclamationmark.circle").foregroundStyle(.secondary); Button("Refresh People") { people.refresh() }.disabled(people.busy) }
        }
        if let members = people.members, !members.isEmpty {
            Section("Friends") {
                ForEach(members) { person in
                    Button { path.append(.person(person.id)) } label: {
                        HStack {
                            PersonPortrait(name: person.alias, url: person.portrait.photoURL)
                            VStack(alignment: .leading, spacing: 3) {
                                Text(person.alias).foregroundStyle(.primary)
                                Text(people.marker(person.id) != nil ? "Approximate location live" : "Location unavailable")
                                    .font(.caption).foregroundStyle(.secondary)
                            }
                            Spacer()
                            if people.sharingIDs.contains(person.id) { Image(systemName: "location.fill").foregroundStyle(.tint).accessibilityLabel("Sharing with this friend") }
                        }
                        .contentShape(Rectangle())
                    }.buttonStyle(.plain).accessibilityIdentifier("people.person.\(person.id)")
                }
            }
        } else if people.owner != nil && people.members == nil && people.error == nil {
            Section { ProgressView("Loading People…") }
        } else {
            Section {
                Label(people.owner == nil ? "Live friend locations are unavailable" : "No friends sharing location", systemImage: "person.2").foregroundStyle(.secondary)
            }
        }
        Section {
            NavigationLink { FriendsView() } label: { Label("Manage Friends", systemImage: "person.2") }
            if people.hasActiveOrPendingSharing {
                Button("Stop Sharing", systemImage: "location.slash", role: .destructive) { people.stop() }
            }
        }
    }

    @ViewBuilder private var partiesSections: some View {
        Section("Parties") {
            if let meetup = store.meetup, meetup.meetupID != nil {
                Button { path.append(.party) } label: {
                    if embedded {
                        HStack(spacing:12) {
                            Image(systemName:"person.3.fill").font(.title2).foregroundStyle(.tint)
                            VStack(alignment:.leading,spacing:3) {
                                Text(meetup.name ?? "Party").font(.body.weight(.semibold)).foregroundStyle(.primary)
                                Text("Active Party").font(.caption).foregroundStyle(.secondary)
                            }
                            Spacer(minLength:8)
                            Image(systemName:"chevron.right").font(.footnote.weight(.semibold)).foregroundStyle(.tertiary).accessibilityHidden(true)
                        }
                    } else { Label(meetup.name ?? "Party", systemImage: "person.3").foregroundStyle(.primary) }
                }
                .accessibilityIdentifier("parties.active")
            } else {
                ForEach(store.groups ?? []) { group in
                    Button { store.select(group.id); path.append(.party) } label: { Label(group.name, systemImage: "person.3") }.disabled(store.busy)
                }
            }
            Button { path.append(.create) } label: { Label("Create Party", systemImage: "plus.circle") }
                .disabled(store.busy || store.sharing).accessibilityIdentifier("parties.create.open")
            Button { path.append(.join) } label: {
                HStack { Label("Join Party", systemImage: "qrcode.viewfinder"); Spacer(); if !store.invitations.isEmpty { Text("\(store.invitations.count)").foregroundStyle(.secondary) } }
            }.disabled(store.busy || store.sharing || people.owner == nil).accessibilityIdentifier("parties.join.open")
        }
        if let error = store.error {
            Section { Label(error, systemImage: "exclamationmark.circle").foregroundStyle(.secondary); Button("Refresh Parties") { store.refresh() }.disabled(store.busy || store.sharing) }
        }
    }

    private var addFriendToolbarItem:some ToolbarContent {
        ToolbarItem(placement:.primaryAction) {
            Button("Add Friend",systemImage:"plus"){openAddFriend()}
                .labelStyle(.iconOnly).tint(.primary).disabled(!canAddFriend).accessibilityIdentifier("friends.add")
        }
    }
    private var currentFriendsOwner:Bool {sessionStore.userID != nil && friends.owner==sessionStore.userID}
    private var canAddFriend:Bool {currentFriendsOwner && friends.people != nil && friends.canAct}
    private var acceptedFriendIDs:Set<String>? {
        guard currentFriendsOwner,let roster=friends.people else{return nil}
        return Set(roster.filter{$0.status == .friend}.map(\.id))
    }
    private func openAddFriend() {
        guard canAddFriend else{return}
        friends.beginSearch();showAddFriend=true
    }
    @ViewBuilder private var embeddedFriendSections:some View {
        if currentFriendsOwner,let error=friends.error {
            Section {
                Text(error).foregroundStyle(.secondary)
                Button("Retry") {if friends.retry != nil {friends.retryCommand()} else {friends.reload()}}
                    .disabled(friends.busy).accessibilityIdentifier("friends.retry")
            }
        }
        if currentFriendsOwner,let notice=friends.notice,!showAddFriend {
            Section {Label(notice,systemImage:"checkmark.circle").foregroundStyle(.secondary).accessibilityIdentifier("friends.notice")}
        }
        if currentFriendsOwner,let roster=friends.people {
            let accepted=roster.filter{$0.status == .friend}
            let incoming=roster.filter{$0.status == .incoming}
            let outgoing=roster.filter{$0.status == .outgoing}
            if !incoming.isEmpty {
                Section("Friend Requests") {
                    ForEach(incoming) {p in hubPendingRow(p)}
                }
            }
            Section("Friends") {
                if accepted.isEmpty {
                    ContentUnavailableView {
                        Label("No Friends Yet",systemImage:"person.2")
                    } description: {Text("Find friends by username. Friendship never shares your location automatically.")} actions: {
                        Button("Add Friend") {openAddFriend()}
                            .buttonStyle(.glassProminent).disabled(!canAddFriend)
                            .accessibilityIdentifier("friends.empty.add")
                    }.listRowBackground(Color.clear).listRowSeparator(.hidden)
                } else {
                    ForEach(accepted) {p in
                        NavigationLink(value:PeopleRoute.friend(p.id)) {
                            HStack(spacing:12) {
                                PersonPortrait(name:p.username,url:p.photoURL)
                                VStack(alignment:.leading,spacing:3) {
                                    ViewThatFits(in:.horizontal) {
                                        HStack(spacing:5) {
                                            Text(p.username).foregroundStyle(.primary)
                                            if let badge=p.guildBadge {GuildBadgeView(badge:badge)}
                                        }
                                        VStack(alignment:.leading,spacing:3) {
                                            Text(p.username).foregroundStyle(.primary)
                                            if let badge=p.guildBadge {GuildBadgeView(badge:badge)}
                                        }
                                    }
                                    Text(friendLocationStatus(p.id)).font(.caption).foregroundStyle(.secondary)
                                }
                                Spacer(minLength:0)
                                if people.owner==sessionStore.userID && people.sharingIDs.contains(p.id) {
                                    Image(systemName:"location.fill").foregroundStyle(.tint).accessibilityLabel("Sharing with this friend")
                                }
                            }
                        }.accessibilityIdentifier("people.person.\(p.id)")
                    }
                }
            }
            if !outgoing.isEmpty {Section("Sent Requests") {ForEach(outgoing){p in hubPendingRow(p)}}}
            if !friends.blocked.isEmpty {Section("Blocked") {ForEach(friends.blocked) {p in NavigationLink(value:PeopleRoute.friend(p.id)){FriendIdentityRow(person:p)}}}}
        } else if currentFriendsOwner,friends.unavailable {
            Section("Friends"){ContentUnavailableView("Friends Unavailable",systemImage:"person.2").listRowBackground(Color.clear)}
        } else if friends.error == nil {
            Section("Friends"){ProgressView("Loading Friends…")}
        }
    }
    private func friendLocationStatus(_ id:String)->String {
        guard people.owner==sessionStore.userID,people.members != nil else{return "Location unavailable"}
        if people.marker(id) != nil {return "Approximate location live"}
        return people.member(id)==nil ? "Location unavailable" : "Not sharing location"
    }
    @ViewBuilder private func hubPendingRow(_ person:FriendPerson)->some View {
        let identity=NavigationLink(value:PeopleRoute.friend(person.id)){FriendIdentityRow(person:person)}
            .accessibilityIdentifier("friends.person.\(person.id)")
        if dynamicType.isAccessibilitySize {
            VStack(alignment:.leading,spacing:6){identity;hubPendingAction(person)}
        } else {
            ViewThatFits(in:.horizontal) {
                HStack(spacing:8){identity;hubPendingAction(person)}
                VStack(alignment:.leading,spacing:6){identity;hubPendingAction(person)}
            }
        }
    }
    @ViewBuilder private func hubPendingAction(_ person:FriendPerson)->some View {
        if person.status == .incoming {
            Button("Accept") {friends.action("accept",person)}.buttonStyle(.borderedProminent)
                .disabled(!friends.canAct).accessibilityLabel("Accept \(person.username)").accessibilityIdentifier("friends.accept.\(person.id)")
        } else {
            Button("Cancel Request") {friends.action("cancel",person)}.buttonStyle(.bordered)
                .disabled(!friends.canAct).accessibilityLabel("Cancel request \(person.username)").accessibilityIdentifier("friends.cancel.\(person.id)")
        }
    }
}

private enum PeopleRoute: Hashable { case person(String), friend(String), party, partyPerson(String), create, join }

private struct PersonLocationView: View {
    @ObservedObject var people: PeopleStore
    @ObservedObject private var locationManager = LocationManager.shared
    @Environment(\.locale) private var locale
    let id: String
    var locateOnMap: ((String) -> Void)? = nil

    var body: some View {
        List {
            if let member = people.member(id) {
                Section {
                    VStack(spacing: 10) {
                        PersonPortrait(name: member.alias, url: member.portrait.photoURL, size: 76)
                        Text(member.alias).font(.title2.weight(.semibold))
                        Text(people.marker(id) != nil ? "Approximate location live" : "Location unavailable").font(.subheadline).foregroundStyle(.secondary)
                        if let marker = people.marker(id), let local = locationManager.userLocation,
                           abs(local.timestamp.timeIntervalSinceNow) <= 30,
                           let distance = FestivalDistance.label(miles: FestivalDistance.miles(from: local.coordinate, to: marker.coordinate), locale: locale) {
                            Text("About \(distance) away").foregroundStyle(.secondary)
                        }
                    }.frame(maxWidth: .infinity).padding(.vertical, 12)
                }
                FriendLocationActions(people:people,id:id,locateOnMap:locateOnMap)
            } else {
                ContentUnavailableView("Friend Unavailable", systemImage: "person.crop.circle.badge.questionmark", description: Text("The location may have expired or access changed."))
            }
        }
        .navigationTitle("Friend").navigationBarTitleDisplayMode(.inline)
    }
}

struct FriendLocationActions:View {
    @ObservedObject var people:PeopleStore
    @ObservedObject private var locationManager=LocationManager.shared
    @EnvironmentObject private var sessionStore:SessionStore
    @Environment(\.locale) private var locale
    let id:String
    var locateOnMap:((String)->Void)? = nil
    var showSummary=false
    @State private var confirmShare=false
    @State private var findNearby=false
    private var current:Bool {sessionStore.userID != nil && people.owner==sessionStore.userID && people.member(id) != nil}
    var body:some View {
        Group {
            if current {
                Section {
                    if showSummary {
                        Label(people.marker(id) != nil ? "Approximate location live" : "Not sharing location",systemImage:"location")
                            .foregroundStyle(.secondary)
                        if let marker=people.marker(id),let local=locationManager.userLocation,
                           abs(local.timestamp.timeIntervalSinceNow)<=30,
                           let distance=FestivalDistance.label(miles:FestivalDistance.miles(from:local.coordinate,to:marker.coordinate),locale:locale) {
                            Text("About \(distance) away").foregroundStyle(.secondary)
                        }
                    }
                    if let error=people.error {
                        Text(error).foregroundStyle(.secondary).accessibilityIdentifier("people.error")
                        Button("Refresh") {people.refresh()}.disabled(people.busy)
                    }
                    if people.sharingIDs.contains(id) {
                        Button("Stop Sharing",systemImage:"location.slash",role:.destructive){people.stop(id)}.accessibilityIdentifier("people.stop")
                    } else {
                        Button("Share My Location",systemImage:"location.fill"){confirmShare=true}
                            .disabled(people.busy).accessibilityIdentifier("people.share")
                        if people.busy {ProgressView("Updating…")}
                    }
                } footer: {Text("Only this friend can receive your approximate location while Renfo is open, for up to four hours. You can stop at any time.")}
                Section {
                    if let locateOnMap {
                        Button("Show on Map",systemImage:"map"){if current {locateOnMap(id)}}
                            .disabled(people.marker(id)==nil).accessibilityIdentifier("people.show-on-map")
                    }
                    Button("Find Nearby",systemImage:"location.north.line"){findNearby=true}
                        .disabled(!NearbyFriendFinder.supported || !people.canFindNearby(id))
                        .accessibilityIdentifier("people.find-nearby")
                } footer: {
                    Text(NearbyFriendFinder.supported ? "Both friends must actively share and independently start Find Nearby." : "Precision finding is not available on this device.")
                }
            } else {
                Section {Label("Location unavailable",systemImage:"location.slash").foregroundStyle(.secondary)
                    if people.owner==sessionStore.userID {
                        Button("Refresh Location") {people.refresh()}.disabled(people.busy)
                    }
                } footer:{Text("Being friends never shares your location automatically.")}
            }
        }
        .alert("Share your location?",isPresented:$confirmShare) {
            Button("Share Location"){if current {people.share(with:id)}}
            Button("Cancel",role:.cancel){}
        } message:{Text("Share your approximate location with this friend while Renfo is open, for up to four hours. Joining a party or being friends does not share it automatically.")}
        .sheet(isPresented:$findNearby) {
            NavigationStack {NearbyPersonView(people:people,id:id,name:people.member(id)?.alias ?? "Friend")}
        }
        .onChange(of:current){_,allowed in if !allowed {confirmShare=false;findNearby=false}}
    }
}

private struct CreatePartyView: View {
    @ObservedObject var store: MeetupStore
    @EnvironmentObject private var session: SessionStore
    let finish: () -> Void
    @State private var name = ""
    @FocusState private var nameFocused: Bool
    @State private var partyID = UUID()
    @State private var friends: [FriendPerson]?
    @State private var selected: Set<String> = []
    @State private var error: String?
    @State private var submitting = false
    var body: some View {
        List {
            Section {
                TextField("Party name (optional)", text: $name).accessibilityIdentifier("meetups.name")
                    .focused($nameFocused).submitLabel(.done).onSubmit { nameFocused = false }
                    .disabled(store.hasPendingParty || store.busy)
            }
            Section("Choose Friends") {
                if let friends {
                    if friends.isEmpty { Text("Add an accepted friend first.").foregroundStyle(.secondary) }
                    ForEach(friends) { friend in
                        Button {
                            if selected.contains(friend.id) { selected.remove(friend.id) }
                            else if selected.count < 7 { selected.insert(friend.id) }
                        } label: {
                            HStack { FriendIdentityRow(person: friend); Spacer(); Image(systemName: selected.contains(friend.id) ? "checkmark.circle.fill" : "circle").foregroundStyle(selected.contains(friend.id) ? Color.accentColor : .secondary) }
                        }.buttonStyle(.plain)
                            .disabled(store.hasPendingParty || store.busy || (!selected.contains(friend.id) && selected.count >= 7))
                            .accessibilityIdentifier("parties.select.\(friend.id)")
                            .accessibilityAddTraits(selected.contains(friend.id) ? .isSelected : [])
                    }
                } else if error == nil { ProgressView("Loading Friends…") }
                if let error { Text(error).foregroundStyle(.secondary); Button("Retry") { Task { await load() } } }
            }
            Section {
                Button(store.hasPendingParty ? "Retry Invitations" : "Create Party") { create() }
                    .buttonStyle(.borderedProminent).frame(maxWidth: .infinity)
                    .disabled(store.busy || (!store.hasPendingParty && selected.isEmpty))
                    .accessibilityIdentifier("meetups.create")
                if store.busy { ProgressView("Creating Party…") }
                if let error = store.error { Text(error).foregroundStyle(.secondary) }
                if store.hasCreatedPendingParty, !store.busy { Button("View Party") { finish() } }
            } footer: { Text("Friends must accept their own invitations. Parties expire after four hours. Joining never starts location sharing.") }
        }
        .scrollDismissesKeyboard(.interactively)
        .navigationTitle("Create Party").navigationBarTitleDisplayMode(.inline)
        .task(id: session.userID) { await load() }
        .onChange(of: store.busy) { _, value in
            if submitting && !value && store.meetup != nil && !store.hasPendingParty && store.error == nil { finish() }
        }
        .navigationBarBackButtonHidden(store.busy)
    }
    private func load() async {
        guard let owner = session.userID else { return }
        error = nil
        do {
            let response = try await FriendsService.execute(FriendCommand(op: "list"), owner: owner)
            guard !Task.isCancelled, session.userID == owner else { return }
            friends = (response.people ?? []).filter { $0.status == .friend }
        } catch {
            if !Task.isCancelled, session.userID == owner { self.error = "Friends unavailable. Try again." }
        }
    }
    private func create() {
        guard !store.busy else { return }
        nameFocused = false
        submitting = true
        if store.hasPendingParty { store.retryParty(); return }
        let chosen = (friends ?? []).filter { selected.contains($0.id) }
        guard !chosen.isEmpty else { return }
        var invitations: [(FriendPerson, String)] = []
        for friend in chosen {
            guard let token = partyInviteToken() else { error = "Could not prepare invitations. Try again."; return }
            invitations.append((friend, token))
        }
        let clean = String(name.trimmingCharacters(in: .whitespacesAndNewlines).prefix(60))
        store.createParty(clean.isEmpty ? "Faire Party" : clean, id: partyID, friends: invitations)
    }
}

private struct JoinPartyView: View {
    @ObservedObject var store: MeetupStore
    let finish: () -> Void
    @Environment(\.scenePhase) private var scenePhase
    @State private var link = ""
    @State private var scanner = false
    @State private var scanError: String?
    @State private var accepting = false
    var body: some View {
        List {
            if let preview = store.invitationPreview {
                Section {
                    Text(preview.name ?? "Party").font(.title2.weight(.semibold))
                    if let date = MeetupService.date(preview.expiresAt) { Text("Ends \(date.formatted(date: .omitted, time: .shortened))").foregroundStyle(.secondary) }
                }
                Section("Members") {
                    ForEach(preview.members ?? []) { member in
                        HStack { PersonPortrait(name: member.alias, url: member.photoURL); Text(member.alias) }
                    }
                }
                Section {
                    Button("Join Party") { accepting = true; store.acceptPreview() }.buttonStyle(.borderedProminent)
                        .disabled(store.busy).accessibilityIdentifier("parties.join.confirm")
                    Button("Use Another Invitation") { store.clearPreview() }.disabled(store.busy)
                } footer: { Text("Joining does not share your location. Choose whether to share after joining.") }
            } else {
                if !store.invitations.isEmpty {
                    Section("Invitations") {
                        ForEach(store.invitations) { invite in
                            Button { store.previewInvitation(inviteID: invite.id) } label: {
                                VStack(alignment: .leading) { Text(invite.name); Text("From \(invite.invitedBy)").font(.caption).foregroundStyle(.secondary) }
                            }.disabled(store.busy).accessibilityIdentifier("parties.preview.\(invite.id)")
                        }
                    }
                }
                Section {
                    TextField("Invitation link or code", text: $link).textInputAutocapitalization(.never).autocorrectionDisabled()
                        .accessibilityIdentifier("parties.join.link")
                    Button("Preview Invitation") { if let token = partyToken(from: link) { store.previewInvitation(token: token) } }
                        .disabled(store.busy || partyToken(from: link) == nil).accessibilityIdentifier("parties.join.preview")
                    Button("Scan QR Code", systemImage: "qrcode.viewfinder") { requestScanner() }.disabled(store.busy)
                    if let scanError { Text(scanError).foregroundStyle(.secondary) }
                }
            }
            if store.busy { ProgressView(accepting ? "Joining…" : "Checking Invitation…") }
            if let error = store.error { Text(error).foregroundStyle(.secondary) }
        }
        .navigationTitle("Join Party").navigationBarTitleDisplayMode(.inline)
        .task { store.clearPreview(); if store.groups == nil && store.meetup == nil { store.load() } }
        .onChange(of: store.busy) { _, value in
            if accepting && !value && store.meetup != nil && store.invitationPreview == nil && store.error == nil { finish() }
        }
        .onDisappear { if !store.busy { store.clearPreview() } }
        .onChange(of: scenePhase) { _, phase in if phase == .background { scanner = false; link = ""; store.clearPreview() } }
        .navigationBarBackButtonHidden(store.busy)
        .sheet(isPresented: $scanner) {
            NavigationStack {
                PartyScanner { payload in
                    scanner = false
                    guard let token = partyToken(from: payload) else { scanError = "This is not a Renfo party invitation."; return }
                    link = payload; store.previewInvitation(token: token)
                } unavailable: { scanner = false; scanError = "Camera unavailable. Paste the invitation link instead." }
                    .navigationTitle("Scan Invitation").navigationBarTitleDisplayMode(.inline)
                    .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Close", systemImage: "xmark") { scanner = false }.labelStyle(.iconOnly).tint(.primary) } }
            }
        }
    }
    private func requestScanner() {
        guard DataScannerViewController.isSupported else { scanError = "QR scanning is unavailable. Paste the invitation link instead."; return }
        Task { @MainActor in
            let allowed: Bool
            switch AVCaptureDevice.authorizationStatus(for: .video) {
            case .authorized: allowed = true
            case .notDetermined: allowed = await AVCaptureDevice.requestAccess(for: .video)
            default: allowed = false
            }
            if allowed && DataScannerViewController.isAvailable { scanner = true; scanError = nil }
            else { scanError = "Camera access unavailable. Paste the invitation link instead." }
        }
    }
}

struct PartyScanner: UIViewControllerRepresentable {
    let onCode: (String) -> Void
    let unavailable: () -> Void
    func makeCoordinator() -> Coordinator { Coordinator(onCode: onCode, unavailable: unavailable) }
    func makeUIViewController(context: Context) -> ScannerHost {
        let scanner = DataScannerViewController(recognizedDataTypes: [.barcode(symbologies: [.qr])], qualityLevel: .balanced,
                                               recognizesMultipleItems: false, isGuidanceEnabled: true, isHighlightingEnabled: true)
        scanner.delegate = context.coordinator
        return ScannerHost(scanner: scanner, failed: unavailable)
    }
    func updateUIViewController(_ uiViewController: ScannerHost, context: Context) {}
    static func dismantleUIViewController(_ controller: ScannerHost, coordinator: Coordinator) {
        controller.scanner.stopScanning(); controller.scanner.delegate = nil
    }
    // Start only after the real camera view is visible. Do not start in
    // makeUIViewController before UIKit has attached the view to its window.
    @MainActor final class ScannerHost: UIViewController {
        let scanner: DataScannerViewController
        let failed: () -> Void
        init(scanner: DataScannerViewController, failed: @escaping () -> Void) {
            self.scanner = scanner; self.failed = failed; super.init(nibName: nil, bundle: nil)
        }
        @available(*, unavailable) required init?(coder: NSCoder) { fatalError("Use init(scanner:failed:)") }
        override func viewDidLoad() {
            super.viewDidLoad()
            addChild(scanner)
            scanner.view.translatesAutoresizingMaskIntoConstraints = false
            view.addSubview(scanner.view)
            NSLayoutConstraint.activate([
                scanner.view.leadingAnchor.constraint(equalTo: view.leadingAnchor),
                scanner.view.trailingAnchor.constraint(equalTo: view.trailingAnchor),
                scanner.view.topAnchor.constraint(equalTo: view.topAnchor),
                scanner.view.bottomAnchor.constraint(equalTo: view.bottomAnchor)
            ])
            scanner.didMove(toParent: self)
        }
        override func viewDidAppear(_ animated: Bool) {
            super.viewDidAppear(animated)
            do { try scanner.startScanning() } catch { failed() }
        }
        override func viewWillDisappear(_ animated: Bool) {
            scanner.stopScanning(); super.viewWillDisappear(animated)
        }
    }
    @MainActor final class Coordinator: NSObject, DataScannerViewControllerDelegate {
        let onCode: (String) -> Void; let unavailable: () -> Void
        private var handled = false
        init(onCode: @escaping (String) -> Void, unavailable: @escaping () -> Void) { self.onCode = onCode; self.unavailable = unavailable }
        func dataScanner(_ dataScanner: DataScannerViewController, didTapOn item: RecognizedItem) {
            guard !handled, case .barcode(let barcode) = item, let payload = barcode.payloadStringValue else { return }
            handled = true; dataScanner.stopScanning(); onCode(payload)
        }
        func dataScanner(_ dataScanner: DataScannerViewController, becameUnavailableWithError error: DataScannerViewController.ScanningUnavailable) {
            guard !handled else { return }; handled = true; unavailable()
        }
    }
}

private struct PartyDetailView: View {
    @ObservedObject var store:MeetupStore
    @Environment(\.dismiss) private var dismiss
    var body:some View {
        Group {
            if let party=store.meetup,let owner=store.owner,let group=party.meetupID {
                PartyDetailContent(store:store,owner:owner,group:group).id(owner+":"+group)
            } else {
                List {
                    if store.busy {ProgressView("Loading Party…")}
                    else {ContentUnavailableView("Party Unavailable",systemImage:"person.3",description:Text("Return to People to try again."))}
                    if let error=store.error {Text(error).foregroundStyle(.secondary)}
                }
                .navigationTitle("Party").navigationBarTitleDisplayMode(.inline)
            }
        }
        .onChange(of:store.meetup?.id) {old,new in if old != nil && new==nil {dismiss()}}
    }
}

private enum PartyDetailSheet:Identifiable {
    case invitation(PartyInvitationLink)
    case rendezvous(RendezvousDraft)
    var id:String {
        switch self {
        case .invitation(let invite):"invite:"+invite.id
        case .rendezvous(let draft):"rendezvous:"+draft.id.uuidString
        }
    }
}

private struct PartyDetailContent: View {
    @ObservedObject var store: MeetupStore
    @ObservedObject private var locationManager = LocationManager.shared
    @Environment(\.locale) private var locale
    @EnvironmentObject private var sessionStore:SessionStore
    @Environment(\.scenePhase) private var scenePhase
    @StateObject private var model:PartyCoordinationStore
    let owner:String
    let group:String
    @State private var confirmLeave = false
    @State private var presentation: PartyDetailSheet?
    @State private var confirmClear=false
    @State private var confirmShare = false
    init(store:MeetupStore,owner:String,group:String) {
        self.store=store;self.owner=owner;self.group=group
        _model=StateObject(wrappedValue:PartyCoordinationStore(owner:owner,group:group))
    }
    var body: some View {
        List {
            if let party = store.meetup {
                Section {
                    if let date = MeetupService.date(party.expiresAt) { Label("Ends \(date.formatted(date: .omitted, time: .shortened))", systemImage: "clock").foregroundStyle(.secondary) }
                    if store.sharing {
                        Label("Sharing approximate location", systemImage: "location.fill").foregroundStyle(.tint).accessibilityIdentifier("meetups.sharing")
                        Button("Stop Sharing", systemImage: "location.slash", role: .destructive) { store.stopSharing() }.accessibilityIdentifier("meetups.stop")
                    } else {
                        Button("Share My Location", systemImage: "location.fill") { confirmShare = true }.disabled(store.busy).accessibilityIdentifier("meetups.start")
                        if store.busy { ProgressView(); Button("Cancel Sharing") { store.stopSharing() } }
                    }
                }
                Section("Members") {
                    ForEach(party.members ?? []) { member in
                        if member.id == party.memberId {
                            memberRow(member, party: party)
                        } else {
                            NavigationLink { PartyPeerLocationView(store: store, id: member.id) } label: { memberRow(member, party: party) }
                                .accessibilityIdentifier("parties.member.\(member.id)")
                        }
                    }
                }
                rendezvousSection
                if party.isOwner == true {
                    Section {
                        NavigationLink { InviteFriendsView(store: store) } label: { Label("Invite Friends", systemImage: "person.badge.plus") }
                            .disabled(store.busy || store.sharing || store.hasPendingParty)
                    }
                }
                if !store.createdInvitations.isEmpty {
                    Section("Invitations") {
                        ForEach(store.createdInvitations) { invite in
                            Button { presentation = .invitation(invite) } label: { Label("Invite \(invite.name)", systemImage: "qrcode") }
                        }
                    }
                }
                if store.hasPendingParty {
                    Button("Retry Invitations") { store.retryParty() }.disabled(store.busy)
                }
                Section {
                    Button(party.isOwner == true ? "End Party" : "Leave Party", role: .destructive) { confirmLeave = true }.disabled(store.busy)
                }
            } else if store.busy { ProgressView("Loading Party…") }
            else { ContentUnavailableView("Party Unavailable", systemImage: "person.3", description: Text("Return to People to try again.")) }
            if let error = store.error { Text(error).foregroundStyle(.secondary) }
        }
        .navigationTitle(store.meetup?.name ?? "Party").navigationBarTitleDisplayMode(.inline)
        .alert("Share your location?", isPresented: $confirmShare) {
            Button("Share Location") { store.startSharing() }
            Button("Cancel", role: .cancel) {}
        } message: { Text("Only currently authorized, actively sharing party members can see your approximate location while Renfo is open. You can stop at any time.") }
        .alert(store.meetup?.isOwner == true ? "End party for everyone?" : "Leave party?", isPresented: $confirmLeave) {
            Button(store.meetup?.isOwner == true ? "End Party" : "Leave Party", role: .destructive) { store.leave() }
            Button("Cancel", role: .cancel) {}
        }
        // A native List expands a Section's view modifiers onto its rows.
        // Present exactly one sheet and own private state at the stable screen
        // level instead, not on the scrolling rendezvous rows.
        .sheet(item:$presentation) { value in
            NavigationStack {
                switch value {
                case .invitation(let invite):
                    PartyInvitationView(invite:invite)
                case .rendezvous(let draft):
                    PartyRendezvousMap(draft:draft) {point in
                        guard sessionStore.userID==owner,model.snapshot?.meetingRevision==draft.revision else {
                            presentation=nil;return
                        }
                        model.setPoint(point,expected:draft.revision);presentation=nil
                    }
                }
            }
        }
        .alert("Clear the meeting spot?",isPresented:$confirmClear) {
            Button("Clear",role:.destructive) {model.clearPoint()}
            Button("Cancel",role:.cancel) {}
        } message:{Text("Everyone's arrival status will be reset.")}
        .task(id:scenePhase == .active) {
            guard scenePhase == .active,sessionStore.userID==owner else {model.reset();return}
            await model.refresh()
            while !Task.isCancelled {
                try? await Task.sleep(for:.seconds(15))
                guard !Task.isCancelled,sessionStore.userID==owner else{return}
                await model.refresh()
            }
        }
        .onDisappear {
            // Presenting a child sheet is not leaving the Party route.
            if presentation==nil {model.reset();confirmClear=false}
        }
        .onChange(of:sessionStore.userID) {_,_ in model.reset();presentation=nil;confirmClear=false}
        .onChange(of:scenePhase) {_,phase in if phase == .background {model.reset();presentation=nil;confirmClear=false}}
        .onChange(of:model.snapshot?.meetingRevision) {_,current in
            if case .rendezvous(let draft)?=presentation,draft.revision != current {presentation=nil}
            if current==nil {confirmClear=false}
        }
    }
    private var rendezvousSection: some View {
        Section("Rendezvous") {
            if let state=model.snapshot,sessionStore.userID==owner,scenePhase != .background {
                if let point=state.rendezvous {
                    Label(point.label,systemImage:"mappin.circle")
                        .accessibilityIdentifier("parties.rendezvous.label")
                    Button("View Meeting Spot",systemImage:"map") {
                        presentation = .rendezvous(RendezvousDraft(point:point,revision:state.meetingRevision,editable:false))
                    }.accessibilityIdentifier("parties.rendezvous.map")
                    Button(state.myArrival ? "Undo Arrived" : "I've Arrived",systemImage:state.myArrival ? "arrow.uturn.backward" : "checkmark.circle") {
                        model.setArrival(!state.myArrival)
                    }.disabled(model.mutating).accessibilityIdentifier("parties.arrival.toggle")
                    ForEach(state.members) { member in
                        HStack {
                            Text(member.alias + (member.id==state.memberId ? " (You)" : ""))
                            Spacer()
                            Text(member.arrived ? "Arrived" : "Not marked arrived").font(.caption).foregroundStyle(member.arrived ? Color.green : .secondary)
                        }.accessibilityElement(children:.combine).accessibilityIdentifier("parties.arrival.\(member.id)")
                    }
                } else { Text("No meeting spot yet.").foregroundStyle(.secondary).accessibilityIdentifier("parties.rendezvous.empty") }
                if state.isOwner {
                    Button(state.rendezvous==nil ? "Set Meeting Spot" : "Change Meeting Spot",systemImage:"mappin.and.ellipse") {
                        presentation = .rendezvous(RendezvousDraft(point:state.rendezvous,revision:state.meetingRevision,editable:true))
                    }.disabled(model.mutating).accessibilityIdentifier("parties.rendezvous.edit")
                    if state.rendezvous != nil {
                        Button("Clear Meeting Spot",systemImage:"xmark.circle",role:.destructive) {confirmClear=true}
                            .disabled(model.mutating).accessibilityIdentifier("parties.rendezvous.clear")
                    }
                }
                Text("Arrival is self-reported. This meeting spot is shared with the party, not your live location.").font(.footnote).foregroundStyle(.secondary)
            }
            if model.loading || model.mutating { ProgressView("Updating rendezvous…").accessibilityIdentifier("parties.rendezvous.loading") }
            if let error=model.error {
                Text(error).foregroundStyle(.secondary).accessibilityIdentifier("parties.rendezvous.error")
                if model.pending != nil {
                    Button("Retry") {model.retry()}.disabled(model.mutating).accessibilityIdentifier("parties.rendezvous.retry")
                }
                Button("Refresh Rendezvous") {model.reload()}.disabled(model.mutating).accessibilityIdentifier("parties.rendezvous.refresh")
            }
            if let notice=model.notice {Label(notice,systemImage:"checkmark.circle").foregroundStyle(.secondary).accessibilityIdentifier("parties.rendezvous.notice")}
        }
    }
    private func memberRow(_ member: MeetupMember, party: MeetupResponse) -> some View {
        HStack {
            PersonPortrait(name: member.alias, url: member.photoURL)
            VStack(alignment: .leading, spacing: 3) {
                Text(member.alias + (member.id == party.memberId ? " (You)" : "")).foregroundStyle(.primary)
                Text(status(member, party: party)).font(.caption).foregroundStyle(.secondary)
            }
            Spacer()
        }
    }
    private func status(_ member: MeetupMember, party: MeetupResponse) -> String {
        if member.id == party.memberId { return store.sharing ? "Sharing" : "Not sharing" }
        guard let marker = store.markers.first(where: { $0.id == member.id }) else { return "Location unavailable" }
        if let origin = locationManager.userLocation, abs(origin.timestamp.timeIntervalSinceNow) <= 30,
           let label = FestivalDistance.label(miles: FestivalDistance.miles(from: origin.coordinate, to: marker.coordinate), locale: locale) { return "About \(label) away" }
        return "Approximate location live"
    }
}

private struct RendezvousDraft: Identifiable {
    let id=UUID()
    let point:PartyRendezvous?
    let revision:String
    let editable:Bool
}

private struct PartyRendezvousMap: View {
    @Environment(\.dismiss) private var dismiss
    @Environment(\.dynamicTypeSize) private var dynamicType
    let draft:RendezvousDraft
    let save:(PartyRendezvous)->Void
    @State private var label:String
    @FocusState private var labelFocused:Bool
    @State private var selected:CLLocationCoordinate2D?
    @State private var center:CLLocationCoordinate2D
    @State private var position:MapCameraPosition
    init(draft:RendezvousDraft,save:@escaping(PartyRendezvous)->Void) {
        self.draft=draft;self.save=save
        let local=LocationManager.shared.userLocation?.coordinate
        let initial=draft.point?.coordinate ?? local ?? CLLocationCoordinate2D(latitude:39.83,longitude:-98.58)
        let span=(draft.point != nil || local != nil) ? 0.025 : 35.0
        _center=State(initialValue:initial);_position=State(initialValue:.region(MKCoordinateRegion(center:initial,span:MKCoordinateSpan(latitudeDelta:span,longitudeDelta:span))))
        _selected=State(initialValue:draft.point?.coordinate);_label=State(initialValue:draft.point?.label ?? "")
    }
    private var valid:Bool {
        guard let selected else{return false}
        let clean=label.trimmingCharacters(in:.whitespacesAndNewlines)
        return CLLocationCoordinate2DIsValid(selected) && !clean.isEmpty && clean.count<=60 && clean.rangeOfCharacter(from:.controlCharacters)==nil
    }
    var body:some View {
        VStack(spacing:0) {
            MapReader { proxy in
                Map(position:$position) {
                    if let selected {Marker("Meeting Spot",systemImage:"mappin",coordinate:selected).tint(Color.accentColor)}
                }
                .mapControls {MapCompass();MapScaleView()}
                .onMapCameraChange(frequency:.onEnd) {context in center=context.region.center}
                .onTapGesture(coordinateSpace:.local) {tap in
                    if draft.editable,let coordinate=proxy.convert(tap,from:.local) {selected=coordinate}
                }
            }.accessibilityIdentifier("parties.rendezvous.picker.map")
            if draft.editable {
                Form {
                    Section {
                        TextField("Meeting spot name",text:$label).accessibilityIdentifier("parties.rendezvous.picker.name")
                            .focused($labelFocused).submitLabel(.done).onSubmit {labelFocused=false}
                        Button("Use Map Center",systemImage:"scope") {selected=center}
                            .accessibilityIdentifier("parties.rendezvous.picker.center")
                        if let selected {Text(String(format:"%.5f, %.5f",selected.latitude,selected.longitude)).monospacedDigit().foregroundStyle(.secondary)
                                .accessibilityIdentifier("parties.rendezvous.picker.coordinate")}
                    } footer:{Text("Move the map and set a pin. Saving shares the selected place with your party. It does not start location sharing. Everyone's arrival status resets if the point changes.")}
                }.scrollDismissesKeyboard(.interactively).frame(maxHeight:dynamicType.isAccessibilitySize ? 360 : 240)
            }
        }
        .navigationTitle(draft.editable ? "Meeting Spot" : (draft.point?.label ?? "Meeting Spot"))
        .navigationBarTitleDisplayMode(.inline)
        .toolbar {
            ToolbarItem(placement:.cancellationAction){Button("Close",systemImage:"xmark"){dismiss()}.labelStyle(.iconOnly).tint(.primary).accessibilityIdentifier("parties.rendezvous.picker.close")}
            if draft.editable {
                ToolbarItem(placement:.confirmationAction) {
                    Button("Save") {
                        guard let selected,valid else{return}
                        save(PartyRendezvous(label:label.trimmingCharacters(in:.whitespacesAndNewlines),
                            latitude:(selected.latitude*100000).rounded()/100000,longitude:(selected.longitude*100000).rounded()/100000))
                    }.disabled(!valid).accessibilityIdentifier("parties.rendezvous.picker.save")
                }
            }
        }
    }
}

private struct PartyPeerLocationView: View {
    @ObservedObject var store: MeetupStore
    @ObservedObject private var locationManager = LocationManager.shared
    @Environment(\.locale) private var locale
    @Environment(\.dismiss) private var dismiss
    let id: String
    @State private var selectedPeer: MeetupMember?
    @State private var confirmRemove = false
    var body: some View {
        List {
            if let member = store.meetup?.members?.first(where: { $0.id == id }) {
                Section {
                    VStack(spacing: 10) {
                        PersonPortrait(name: member.alias, url: member.photoURL, size: 76)
                        Text(member.alias).font(.title2.weight(.semibold))
                        Text(store.markers.contains(where: { $0.id == id }) ? "Approximate location live" : "Location unavailable").foregroundStyle(.secondary)
                        if let marker = store.markers.first(where: { $0.id == id }), let origin = locationManager.userLocation,
                           abs(origin.timestamp.timeIntervalSinceNow) <= 30,
                           let label = FestivalDistance.label(miles: FestivalDistance.miles(from: origin.coordinate, to: marker.coordinate), locale: locale) {
                            Text("About \(label) away").foregroundStyle(.secondary)
                        }
                    }.frame(maxWidth: .infinity).padding(.vertical, 12)
                }
                Section {
                    Button("Find Nearby", systemImage: "location.north.line") { selectedPeer = member }
                        .disabled(!store.sharing || !store.markers.contains(where: { $0.id == id }) || !NearbyFriendFinder.supported)
                        .accessibilityIdentifier("meetups.find-nearby.\(member.id)")
                } footer: { Text(NearbyFriendFinder.supported ? "Both of you must be actively sharing and choose Find Nearby." : "Precision finding is unavailable on this device.") }
                if store.meetup?.isOwner == true {
                    Button("Remove from Party", role: .destructive) { confirmRemove = true }.disabled(store.busy)
                }
            } else {
                ContentUnavailableView("Friend Unavailable", systemImage: "person.crop.circle.badge.questionmark")
            }
        }.navigationTitle("Friend").navigationBarTitleDisplayMode(.inline)
            .sheet(item: $selectedPeer) { peer in NavigationStack { NearbyFriendView(store: store, peer: peer) } }
            .alert("Remove friend from party?", isPresented: $confirmRemove) {
                Button("Remove", role: .destructive) { if let member = store.meetup?.members?.first(where: { $0.id == id }) { store.remove(member) } }
                Button("Cancel", role: .cancel) {}
            }
            .onChange(of: store.meetup?.members?.contains(where: { $0.id == id })) { old, new in if old == true && new != true { dismiss() } }
    }
}

private struct InviteFriendsView: View {
    @ObservedObject var store: MeetupStore
    @EnvironmentObject private var session: SessionStore
    @State private var friends: [FriendPerson]?
    @State private var error: String?
    @State private var target: String?
    @State private var token: String?
    @State private var invitation: PartyInvitationLink?
    var body: some View {
        List {
            if let friends {
                if friends.isEmpty { Text("Add an accepted friend first.").foregroundStyle(.secondary) }
                ForEach(friends) { friend in
                    Button {
                        if target != friend.id || token == nil { target = friend.id; token = partyInviteToken() }
                        guard let token else { error = "Could not create an invitation. Try again."; return }
                        store.invite(friend: friend, token: token)
                    } label: {
                        HStack { FriendIdentityRow(person: friend); Spacer(); Image(systemName: "person.badge.plus") }
                    }.buttonStyle(.plain).disabled(store.busy || store.sharing)
                }
            } else if error == nil { ProgressView("Loading Friends…") }
            if let error { Text(error).foregroundStyle(.secondary); Button("Retry") { Task { await load() } } }
            if let error = store.error { Text(error).foregroundStyle(.secondary) }
            if store.busy { ProgressView("Inviting…") }
        }.navigationTitle("Invite Friends").navigationBarTitleDisplayMode(.inline)
            .task(id: session.userID) { await load() }
            .onChange(of: store.busy) { _, value in
                if !value, store.error == nil, let target, let result = store.createdInvitations.first(where: { $0.id == target }) {
                    invitation = result; self.target = nil; token = nil
                }
            }
            .sheet(item: $invitation) { invite in NavigationStack { PartyInvitationView(invite: invite) } }
    }
    private func load() async {
        guard let owner = session.userID else { return }
        error = nil
        do {
            let response = try await FriendsService.execute(FriendCommand(op: "list"), owner: owner)
            guard !Task.isCancelled, owner == session.userID else { return }
            friends = (response.people ?? []).filter { $0.status == .friend }
        } catch { if !Task.isCancelled, owner == session.userID { self.error = "Friends unavailable. Try again." } }
    }
}

private struct PartyInvitationView: View {
    let invite: PartyInvitationLink
    @Environment(\.dismiss) private var dismiss
    var body: some View {
        ScrollView {
            VStack(spacing: 16) {
                Text("Invite \(invite.name)").font(.title2.weight(.semibold))
                if let image = socialQRCode(invite.url.absoluteString) { Image(uiImage: image).interpolation(.none).resizable().scaledToFit().frame(width: 220, height: 220).accessibilityLabel("Private party invitation QR code") }
                Text("Only this invited, signed-in friend can join. Expires in ten minutes.").foregroundStyle(.secondary).multilineTextAlignment(.center)
                ShareLink(item: invite.url) { Label("Share Invitation", systemImage: "square.and.arrow.up") }.buttonStyle(.glassProminent)
            }.padding().frame(maxWidth: .infinity)
        }.navigationTitle("Invitation").navigationBarTitleDisplayMode(.inline)
            .toolbar { ToolbarItem(placement: .cancellationAction) { Button("Close", systemImage: "xmark") { dismiss() }.labelStyle(.iconOnly).tint(.primary) } }
    }
}

func socialQRCode(_ value: String) -> UIImage? {
    let filter = CIFilter.qrCodeGenerator(); filter.message = Data(value.utf8)
    guard let output = filter.outputImage?.transformed(by: CGAffineTransform(scaleX: 8, y: 8)), let image = CIContext().createCGImage(output, from: output.extent) else { return nil }
    return UIImage(cgImage: image)
}

func partyInviteToken() -> String? {
    var bytes = [UInt8](repeating: 0, count: 16)
    guard SecRandomCopyBytes(kSecRandomDefault, bytes.count, &bytes) == errSecSuccess else { return nil }
    return bytes.map { String(format: "%02x", $0) }.joined()
}
private func partyToken(from value: String) -> String? {
    let raw = value.trimmingCharacters(in: .whitespacesAndNewlines)
    let token: String
    if let url = URLComponents(string: raw), url.scheme != nil {
        guard url.scheme == "https", url.host == "web.renfo.app", url.user == nil, url.password == nil,
              url.path == "/" || url.path.isEmpty, let fragment = url.fragment, fragment.hasPrefix("meetup=") else { return nil }
        token = String(fragment.dropFirst("meetup=".count))
    } else { token = raw }
    return token.count == 32 && token.unicodeScalars.allSatisfy { "0123456789abcdefABCDEF".unicodeScalars.contains($0) } ? token.lowercased() : nil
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
