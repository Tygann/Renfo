import SwiftUI

struct SocialProfileFaire: Decodable, Identifiable, Hashable, Sendable {
    let id: Int
    let name: String
}
struct SocialProfileVisit: Decodable, Identifiable, Sendable {
    let festivalID: Int
    let name: String
    let year: Int
    var id: String { "\(festivalID):\(year)" }
    enum CodingKeys: String, CodingKey { case festivalID = "id", name, year }
}
struct SocialProfile: Decodable, Sendable {
    let revision: Int
    let persona: String
    let interests: String
    let homeFaire: SocialProfileFaire?
    let favoriteFaires: [SocialProfileFaire]
    let shareProfile: Bool?
    let shareVisitHistory: Bool?
    let visits: [SocialProfileVisit]?
}
struct SocialProfileReport: Decodable, Identifiable, Sendable {
    let id: String
    let reason: String
    let snapshot: String
    let createdAt: String
}
struct SocialProfileDraft: Equatable, Sendable {
    var persona = ""
    var interests = ""
    var homeFaireId: Int? = nil
    var favoriteFaireIds: Set<Int> = []
    var shareProfile = false
    var shareVisitHistory = false

    init() {}
    init(_ profile: SocialProfile) {
        persona = profile.persona; interests = profile.interests
        homeFaireId = profile.homeFaire?.id
        favoriteFaireIds = Set(profile.favoriteFaires.map(\.id))
        shareProfile = profile.shareProfile == true
        shareVisitHistory = profile.shareVisitHistory == true
    }
    var valid: Bool {
        persona.utf16.count <= 60 && interests.utf16.count <= 160 &&
        favoriteFaireIds.count <= 10 && (!shareVisitHistory || shareProfile)
    }
}
struct SocialProfileCommand: Encodable, Sendable {
    let op: String
    var targetId: String? = nil
    var revision: Int? = nil
    var requestId: UUID? = nil
    var reason: String? = nil
    var reportId: String? = nil
    var action: String? = nil
    var draft: SocialProfileDraft? = nil
    enum CodingKeys: String, CodingKey {
        case op,targetId,revision,requestId,reason,reportId,action
        case persona,interests,homeFaireId,favoriteFaireIds,shareProfile,shareVisitHistory
    }
    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy: CodingKeys.self)
        try c.encode(op, forKey:.op)
        try c.encodeIfPresent(targetId,forKey:.targetId); try c.encodeIfPresent(revision,forKey:.revision)
        try c.encodeIfPresent(requestId,forKey:.requestId); try c.encodeIfPresent(reason,forKey:.reason)
        try c.encodeIfPresent(reportId,forKey:.reportId); try c.encodeIfPresent(action,forKey:.action)
        if let draft {
            try c.encode(draft.persona,forKey:.persona); try c.encode(draft.interests,forKey:.interests)
            try c.encode(draft.homeFaireId,forKey:.homeFaireId)
            try c.encode(draft.favoriteFaireIds.sorted(),forKey:.favoriteFaireIds)
            try c.encode(draft.shareProfile,forKey:.shareProfile); try c.encode(draft.shareVisitHistory,forKey:.shareVisitHistory)
        }
    }
}
struct SocialProfileResponse: Decodable, Sendable {
    var profile: SocialProfile?
    var reports: [SocialProfileReport]?
    var ok: Bool?
}
enum SocialProfileService {
    static func perform(_ command: SocialProfileCommand, owner: String) async throws -> SocialProfileResponse {
        guard let session = await AuthService.shared.currentSession(), !session.isExpired,
              session.user.id.uuidString.caseInsensitiveCompare(owner) == .orderedSame else {
            throw APIError.missingAuthToken
        }
        let response = try await APIClient.shared.request(
            url: RenfoAPIConfig.apiBaseURL.appending(path:"api/social-profile"), method:"POST",
            headers:["Authorization":"Bearer \(session.accessToken)","Cache-Control":"no-store"],
            body:JSONEncoder().encode(command),timeoutInterval:10,cachePolicy:.reloadIgnoringLocalCacheData)
        try Task.checkCancellation()
        return try APIClient.shared.decode(SocialProfileResponse.self,from:response)
    }

    static func retryable(_ error: Error) -> Bool {
        guard let api=error as? APIError else{return true}
        if case .http(let status,_) = api { return status >= 500 }
        if case .missingAuthToken = api { return false }
        return true
    }
}
struct SocialProfileEditorView: View {
    let owner: String
    @EnvironmentObject private var sessionStore: SessionStore
    @Environment(\.scenePhase) private var phase
    @State private var profile: SocialProfile?
    @State private var draft = SocialProfileDraft()
    @State private var catalog: [SocialProfileFaire]?
    @State private var catalogError: String?
    @State private var busy = false
    @State private var pending: SocialProfileCommand?
    @State private var error: String?
    @State private var notice: String?
    @State private var generation = UUID()
    private enum EditorField: Hashable { case persona, interests }
    @FocusState private var editorField: EditorField?
    private var authorized: Bool { sessionStore.userID == owner && phase == .active }
    private var editingAllowed: Bool { authorized && !busy && pending == nil }
    private var canSave: Bool {
        guard let profile else { return false }
        return editingAllowed && draft.valid && draft != SocialProfileDraft(profile)
    }
    private var choices: [SocialProfileFaire] {
        var list = catalog ?? []
        for f in (profile?.favoriteFaires ?? []) + [profile?.homeFaire].compactMap({$0}) where !list.contains(where:{$0.id==f.id}) {
            list.append(f)
        }
        return list.sorted { $0.name.localizedStandardCompare($1.name) == .orderedAscending }
    }
    var body: some View {
        Form {
            if !authorized {
                ContentUnavailableView("Profile Unavailable",systemImage:"person.crop.circle")
            } else if let profile {
                // Recovery and privacy revocation are actionable even when
                // the editor is long (large text or many profile choices).
                // Put their native sections before the optional form fields.
                if busy { Section { ProgressView("Saving…") } }
                if let error {
                    Section {
                        Text(error).foregroundStyle(.secondary).accessibilityIdentifier("profile.error")
                        if let pending {
                            Button("Retry Same Update") { Task { await perform(pending) } }.disabled(busy).accessibilityIdentifier("profile.retry")
                        } else {
                            Button("Reload Profile") { Task { await load() } }.disabled(busy)
                        }
                    }
                }
                if let notice { Section { Label(notice,systemImage:"checkmark.circle").accessibilityIdentifier("profile.notice") } }
                if profile.shareProfile == true || pending?.draft?.shareProfile == true {
                    Section {
                        Button("Stop Sharing Now",role:.destructive) { Task { await perform(SocialProfileCommand(op:"hide")) } }
                            .disabled(busy).accessibilityIdentifier("profile.hide")
                    } footer: {Text("Immediately hides your profile and visit history; your saved details remain private.")}
                }
                Section {
                    TextField("Faire Name or Persona",text:$draft.persona)
                        .focused($editorField,equals:.persona)
                        .submitLabel(.done)
                        .onSubmit { editorField=nil }
                        .accessibilityIdentifier("profile.persona")
                    TextField("Interests",text:$draft.interests,axis:.vertical)
                        .lineLimit(2...4)
                        .focused($editorField,equals:.interests)
                        .accessibilityIdentifier("profile.interests")
                } header: { Text("About") } footer: { Text("Optional. 60 characters for your persona, 160 for your interests.") }
                .disabled(!editingAllowed)
                Section {
                    if catalog == nil {
                        if let catalogError {
                            Text(catalogError).foregroundStyle(.secondary)
                            Button("Retry Faire List") { Task { await loadCatalog() } }
                        } else { ProgressView("Loading Faires…") }
                    } else {
                        Picker("Home Faire",selection:$draft.homeFaireId) {
                            Text("None").tag(Int?.none)
                            ForEach(choices) { faire in Text(faire.name).tag(Optional(faire.id)) }
                        }.accessibilityIdentifier("profile.home-faire")
                        NavigationLink {
                            SocialProfileFavoritesView(choices:choices,selection:$draft.favoriteFaireIds)
                        } label: {
                            LabeledContent("Favorite Faires", value:draft.favoriteFaireIds.count.formatted())
                        }.accessibilityIdentifier("profile.favorites")
                    }
                } header: { Text("Faires") } footer: { Text("Choose up to 10 favorites. A home faire is not a live location.") }
                .disabled(!editingAllowed)
                Section {
                    Toggle("Share Profile with Friends",isOn:$draft.shareProfile)
                        .accessibilityIdentifier("profile.share")
                        .onChange(of:draft.shareProfile) { _, value in if !value { draft.shareVisitHistory=false } }
                    Toggle("Share Visit History",isOn:$draft.shareVisitHistory)
                        .accessibilityIdentifier("profile.share-visits")
                        .disabled(!draft.shareProfile)
                } footer: {
                    Text("Only accepted friends can see shared details. Visit history shows festival names and years after seven days, never check-in times or location. Neither setting shares live location.")
                }.disabled(!editingAllowed)
            } else if let error {
                ContentUnavailableView {
                    Label("Profile Unavailable",systemImage:"exclamationmark.triangle")
                } description: {Text(error)} actions: {
                    Button("Retry") { Task { await load() } }.disabled(busy).accessibilityIdentifier("profile.retry")
                }
            } else { ProgressView("Loading Profile…") }
        }
        .navigationTitle("Faire Profile")
        .navigationBarTitleDisplayMode(.inline)
        .scrollDismissesKeyboard(.interactively)
        .toolbar {
            ToolbarItemGroup(placement:.keyboard) {
                Spacer()
                Button("Done") { editorField=nil }
                    .accessibilityIdentifier("profile.keyboard-done")
            }
            ToolbarItem(placement:.confirmationAction) {
                Button("Save") {
                    guard let profile,canSave else{return}
                    editorField=nil
                    let command=SocialProfileCommand(op:"save",revision:profile.revision,requestId:UUID(),draft:draft)
                    Task { await perform(command) }
                }.disabled(!canSave).accessibilityIdentifier("profile.save")
            }
        }
        .task(id: "\(sessionStore.userID ?? ""):\(phase == .active)") {
            guard authorized else {
                if sessionStore.userID != owner { generation=UUID();profile=nil;draft=SocialProfileDraft();pending=nil;busy=false }
                return
            }
            if profile == nil && !busy { await load() }
            if catalog == nil { await loadCatalog() }
        }
    }
    @MainActor private func loadCatalog() async {
        guard authorized else{return}
        catalogError=nil
        do {
            let feed=try await FestivalRepository.shared.loadFestivalFeed()
            guard authorized,!Task.isCancelled else{return}
            catalog=feed.festivals.map{SocialProfileFaire(id:$0.id,name:$0.name)}
        } catch {if authorized,!Task.isCancelled {catalogError="Faires unavailable. Try again."}}
    }
    @MainActor private func load() async { await perform(SocialProfileCommand(op:"read")) }
    @MainActor private func perform(_ command: SocialProfileCommand) async {
        guard authorized,!busy else{return}
        let token=generation;busy=true;error=nil;notice=nil
        defer {if token==generation {busy=false}}
        do {
            let result=try await SocialProfileService.perform(command,owner:owner)
            guard token==generation,sessionStore.userID==owner,!Task.isCancelled else{return}
            guard let next=result.profile,next.shareProfile != nil,next.shareVisitHistory != nil else{throw APIError.invalidResponse}
            profile=next;draft=SocialProfileDraft(next);pending=nil
            if command.op != "read" {notice=command.op=="hide" ? "Sharing stopped." : "Profile saved."}
        } catch {
            guard token==generation,sessionStore.userID==owner,!Task.isCancelled else{return}
            self.error=(error as? APIError)?.errorDescription ?? "Profile unavailable. Try again."
            pending=["save","hide"].contains(command.op) && SocialProfileService.retryable(error) ? command:nil
        }
    }
}
private struct SocialProfileFavoritesView: View {
    let choices: [SocialProfileFaire]
    @Binding var selection: Set<Int>
    @State private var search=""
    var body: some View {
        List {
            ForEach(choices.filter{search.isEmpty||$0.name.localizedCaseInsensitiveContains(search)}) { faire in
                Button {
                    if selection.contains(faire.id) {selection.remove(faire.id)}
                    else if selection.count<10 {selection.insert(faire.id)}
                } label: {
                    HStack {
                        Text(faire.name).foregroundStyle(.primary)
                        Spacer()
                        if selection.contains(faire.id) {Image(systemName:"checkmark").foregroundStyle(Color.accentColor)}
                    }
                }.disabled(selection.count>=10 && !selection.contains(faire.id))
                    .accessibilityAddTraits(selection.contains(faire.id) ? .isSelected : [])
            }
        }
        .navigationTitle("Favorite Faires")
        .searchable(text:$search)
    }
}
struct FriendSocialProfileView: View {
    let owner: String
    let target: String
    @ObservedObject var friends: FriendsScreenStore
    @EnvironmentObject private var sessionStore: SessionStore
    @Environment(\.scenePhase) private var phase
    @State private var profile: SocialProfile?
    @State private var loaded=false
    @State private var busy=false
    @State private var error: String?
    @State private var notice: String?
    @State private var reporting=false
    @State private var generation=UUID()
    private var authorized: Bool {
        sessionStore.userID==owner && friends.owner==owner && friends.person(target)?.status == .friend && phase == .active
    }
    var body: some View {
        List {
            if !authorized {
                ContentUnavailableView("Profile Unavailable",systemImage:"person.crop.circle")
            } else if let profile {
                if !profile.persona.isEmpty || !profile.interests.isEmpty {
                    Section("About") {
                        if !profile.persona.isEmpty {LabeledContent("Faire Name",value:profile.persona).accessibilityIdentifier("profile.peer.persona")}
                        if !profile.interests.isEmpty {Text(profile.interests)}
                    }
                }
                if let home=profile.homeFaire {Section("Home Faire"){Text(home.name)}}
                if !profile.favoriteFaires.isEmpty {Section("Favorite Faires"){ForEach(profile.favoriteFaires){Text($0.name)}}}
                if let visits=profile.visits,!visits.isEmpty {Section("Visit History"){ForEach(visits){LabeledContent($0.name,value:String($0.year)).accessibilityIdentifier("profile.peer.visit.\($0.id)")}}}
                if profile.persona.isEmpty && profile.interests.isEmpty && profile.homeFaire == nil && profile.favoriteFaires.isEmpty && (profile.visits ?? []).isEmpty {
                    ContentUnavailableView("No Profile Details",systemImage:"person.crop.circle")
                }
                Section {Button("Report Profile",role:.destructive){reporting=true}.disabled(busy)}
            } else if loaded && error == nil {
                ContentUnavailableView("No Shared Profile",systemImage:"person.crop.circle")
            } else if error == nil {ProgressView("Loading Profile…")}
            if authorized,let error {
                Section {Text(error).foregroundStyle(.secondary);Button("Retry"){Task{await load()}}.disabled(busy)}
            }
            if authorized,let notice {Text(notice).foregroundStyle(.secondary)}
        }.navigationTitle("Faire Profile").navigationBarTitleDisplayMode(.inline)
            .task(id:authorized) {
                generation=UUID();profile=nil;loaded=false;busy=false;error=nil;notice=nil
                if authorized {await load()}
            }
            .refreshable {await load()}
            .confirmationDialog("Report this profile?",isPresented:$reporting,titleVisibility:.visible) {
                ForEach(["harassment","objectionable","spam","other"],id:\.self){reason in
                    Button(reason.capitalized,role:.destructive) {Task{await report(reason)}}
                }
                Button("Cancel",role:.cancel){}
            }
    }
    @MainActor private func load() async {
        guard authorized,!busy else{return}
        let token=generation;busy=true;profile=nil;loaded=false;error=nil;notice=nil
        defer{if token==generation{busy=false}}
        do {
            let response=try await SocialProfileService.perform(SocialProfileCommand(op:"friend",targetId:target),owner:owner)
            guard token==generation,authorized,!Task.isCancelled else{return}
            profile=response.profile;loaded=true
        } catch {
            if token==generation,authorized,!Task.isCancelled {self.error=(error as? APIError)?.errorDescription ?? "Profile unavailable. Try again."}
        }
    }
    @MainActor private func report(_ reason:String) async {
        guard authorized,!busy,let profile else{return}
        let token=generation;busy=true;error=nil;notice=nil
        defer{if token==generation{busy=false}}
        do {
            let result=try await SocialProfileService.perform(SocialProfileCommand(op:"report",targetId:target,revision:profile.revision,reason:reason),owner:owner)
            guard token==generation,authorized,!Task.isCancelled else{return}
            guard result.ok==true else{throw APIError.invalidResponse}
            notice="Report submitted."
        } catch {
            if token==generation,authorized,!Task.isCancelled {self.profile=nil;self.error=(error as? APIError)?.errorDescription ?? "Unable to report. Try again."}
        }
    }
}

struct SocialProfileModerationView: View {
    let owner:String
    @EnvironmentObject private var sessionStore:SessionStore
    @Environment(\.scenePhase) private var phase
    @State private var reports:[SocialProfileReport]?
    @State private var busy=false
    @State private var error:String?
    @State private var confirm:SocialProfileReport?
    @State private var generation=UUID()
    private var authorized:Bool{sessionStore.userID==owner && sessionStore.userRole=="admin" && phase == .active}
    var body:some View {
        List {
            if !authorized {ContentUnavailableView("Reports Unavailable",systemImage:"shield")}
            else if let reports {
                if reports.isEmpty {ContentUnavailableView("No Profile Reports",systemImage:"checkmark.shield")}
                ForEach(reports){report in
                    Section {
                        Text(report.snapshot).font(.body)
                        Text(report.reason.capitalized).foregroundStyle(.secondary)
                        Button("Dismiss Report") {Task{await run(SocialProfileCommand(op:"resolve",reportId:report.id,action:"dismiss"))}}.disabled(busy)
                        Button("Remove Reported Profile Text",role:.destructive){confirm=report}.disabled(busy)
                    }
                }
            } else if error==nil {ProgressView("Loading Reports…")}
            if authorized,let error {Section{Text(error).foregroundStyle(.secondary);Button("Retry"){Task{await run(SocialProfileCommand(op:"reports"))}}.disabled(busy)}}
        }.navigationTitle("Profile Reports").navigationBarTitleDisplayMode(.inline)
            .task(id:authorized){generation=UUID();reports=nil;busy=false;error=nil;confirm=nil;if authorized{await run(SocialProfileCommand(op:"reports"))}}
            .refreshable{await run(SocialProfileCommand(op:"reports"))}
            .confirmationDialog("Remove reported profile text?",isPresented:Binding(get:{confirm != nil},set:{if !$0{confirm=nil}}),titleVisibility:.visible){
                Button("Remove Text",role:.destructive){if let confirm {Task{await run(SocialProfileCommand(op:"resolve",reportId:confirm.id,action:"remove"))}};confirm=nil}
                Button("Cancel",role:.cancel){confirm=nil}
            } message: {Text("This also stops sharing the reported revision. A later profile revision is not changed.")}
    }
    @MainActor private func run(_ command:SocialProfileCommand) async {
        guard authorized,!busy else{return}
        let token=generation;busy=true;error=nil
        defer{if token==generation{busy=false}}
        do{
            var result=try await SocialProfileService.perform(command,owner:owner)
            if command.op=="resolve"{guard result.ok==true else{throw APIError.invalidResponse};result=try await SocialProfileService.perform(SocialProfileCommand(op:"reports"),owner:owner)}
            guard authorized,token==generation,!Task.isCancelled else{return}
            guard let items=result.reports else{throw APIError.invalidResponse}
            reports=items
        }catch{if authorized,token==generation,!Task.isCancelled{reports=nil;self.error=(error as? APIError)?.errorDescription ?? "Reports unavailable. Try again."}}
    }
}
