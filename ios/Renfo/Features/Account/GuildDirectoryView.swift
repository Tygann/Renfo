import SwiftUI

private struct GuildDirectoryCardRow: View {
    let card: GuildDirectoryCard
    var body: some View {
        HStack(spacing:12) {
            GuildCrestMark(emblem:card.emblem,size:36)
            VStack(alignment:.leading,spacing:3) {
                Text(card.name).foregroundStyle(.primary).fixedSize(horizontal:false,vertical:true)
                Text("\(card.tag) · \(card.membersLabel)").font(.subheadline).foregroundStyle(.secondary)
                    .fixedSize(horizontal:false,vertical:true)
            }
        }.padding(.vertical,3)
            .accessibilityElement(children:.combine)
            .accessibilityLabel("\(card.name), guild tag \(card.tag), \(card.membersLabel), \(card.emblem.accessibilityDescription)")
    }
}

// All recovery buttons resend the sole stored request ID; they never create
// another request or fall back to a legacy invite/membership operation.
private struct GuildDirectoryFeedback: View {
    @ObservedObject var actions: GuildDirectoryActions
    let owner: String
    var managerGuild: String? = nil
    var changed: () -> Void = {}
    var confirmed: () -> Void = {}
    var identifierPrefix = "guild.directory"
    private var scopedRetry: GuildDirectoryCommand? {
        guard let retry=actions.retry else { return nil }
        if let managerGuild { return retry.op.isManagerWrite && retry.guildId==managerGuild ? retry:nil }
        return retry.op.isManagerWrite ? nil:retry
    }
    var body: some View {
        if actions.busy || actions.error != nil || actions.retry != nil {
            Section {
                if actions.busy { ProgressView("Working…").accessibilityIdentifier("\(identifierPrefix).working") }
                if let error=actions.error { Text(error).foregroundStyle(.secondary).accessibilityIdentifier("\(identifierPrefix).action-error") }
                if let retry=scopedRetry {
                    Button("Retry Update") { Task { let succeeded=await actions.perform(retry,owner:owner);changed();if succeeded { confirmed() } } }
                        .disabled(actions.busy || !actions.authorized(owner)).accessibilityIdentifier("\(identifierPrefix).retry")
                } else if let retry=actions.retry {
                    Text("Finish the earlier guild update before starting another.").font(.footnote).foregroundStyle(.secondary)
                    Button("Retry Previous Guild Update") { Task { _ = await actions.perform(retry,owner:owner);changed() } }
                        .disabled(actions.busy || !actions.authorized(owner)).accessibilityIdentifier("\(identifierPrefix).previous-retry")
                } else if actions.error != nil {
                    Button("Dismiss Message") { actions.dismissError() }.disabled(actions.busy)
                }
            }
        }
    }
}
private struct GuildDirectoryReadFeedback: View {
    let loading: Bool
    let error: String?
    let label: String
    let retry: () -> Void
    var body: some View {
        if loading { ProgressView(label).frame(maxWidth:.infinity).accessibilityIdentifier("guild.directory.loading") }
        if let error {
            Text(error).foregroundStyle(.secondary).accessibilityIdentifier("guild.directory.read-error")
            Button("Retry") { retry() }.disabled(loading).accessibilityIdentifier("guild.directory.read-retry")
        }
    }
}

struct GuildDirectoryBrowseView<Invitation:View>: View {
    @EnvironmentObject private var sessionStore: SessionStore
    @Environment(\.scenePhase) private var scenePhase
    @ObservedObject var actions:GuildDirectoryActions
    let owner:String
    @Binding var invitationActive:Bool
    let close:()->Void
    @ViewBuilder var invitation:()->Invitation
    @State private var query=""
    @StateObject private var search=GuildDirectoryResource<GuildDirectoryPage<GuildDirectoryCard>>()
    private var normalized:String? { normalizedGuildDirectoryQuery(query) }
    private var active:Bool { scenePhase == .active && sessionStore.userID==owner && actions.authorized(owner) }
    private var taskID:String { "\(active):\(actions.revision):\(actions.browseRevision):\(normalized ?? "invalid")" }
    private var loaded:GuildDirectoryPage<GuildDirectoryCard>? { active && search.scope==normalized ? search.value:nil }
    var body: some View {
        NavigationStack {
            List {
                GuildDirectoryFeedback(actions:actions,owner:owner)
                Section {
                    NavigationLink(isActive:$invitationActive) { invitation() } label: {
                        Label { Text("Use Invitation Code") } icon: { SettingsRowIcon(systemImage:"person.badge.plus",tint:.blue) }
                    }.disabled(actions.busy).accessibilityIdentifier("guild.directory.invite-code")
                    NavigationLink { GuildDirectoryOutgoingView(owner:owner,actions:actions) } label: {
                        Label { Text("My Join Requests") } icon: { SettingsRowIcon(systemImage:"paperplane",tint:.indigo) }
                    }.accessibilityIdentifier("guild.directory.my-requests")
                    NavigationLink { GuildDirectoryHiddenView(owner:owner,actions:actions) } label: {
                        Label { Text("Hidden Guilds") } icon: { SettingsRowIcon(systemImage:"eye.slash",tint:.gray) }
                    }.accessibilityIdentifier("guild.directory.hidden")
                }
                Section("Discover Guilds") {
                    if !active {
                        Text("Sign in again to browse guilds.").foregroundStyle(.secondary)
                    } else if normalized == nil {
                        Text("Enter up to 80 characters to search by name or tag.").foregroundStyle(.secondary)
                    } else {
                        let matching=search.scope==normalized
                        GuildDirectoryReadFeedback(loading:matching ? search.loading : true,error:matching ? search.error:nil,label:"Loading Guilds…") { Task { await fetch() } }
                        if let loaded {
                            if loaded.items.isEmpty && !search.loading {
                                ContentUnavailableView(normalized == "" ? "No Discoverable Guilds" : "No Guilds Found",systemImage:"shield",description:Text(normalized == "" ? "Guilds appear here when their owner chooses discovery. You can still join with an invitation." : "Try a different guild name or tag."))
                                    .accessibilityIdentifier("guild.directory.empty")
                            }
                            ForEach(loaded.items) { card in
                                NavigationLink { GuildDirectoryDetailView(id:card.id,owner:owner,actions:actions) } label: { GuildDirectoryCardRow(card:card) }
                                    .disabled(search.loading).accessibilityIdentifier("guild.directory.card.\(card.id)")
                            }
                            if let cursor=loaded.nextCursor {
                                Button("Load More Guilds") { Task { await fetch(after:cursor) } }.disabled(search.loading).accessibilityIdentifier("guild.directory.more")
                            }
                        }
                    }
                }
            }
            .navigationTitle("Join Guild")
            .searchable(text:$query,prompt:"Guild name or tag")
            .toolbar {
                ToolbarItem(placement:.cancellationAction) { Button("Close",systemImage:"xmark",action:close).labelStyle(.iconOnly).tint(.primary).disabled(actions.busy).accessibilityIdentifier("guild.directory.close") }
            }
            .task(id:taskID) {
                guard active,let normalized else { search.clear();return }
                if search.scope != normalized { search.clear() }
                if !normalized.isEmpty { do { try await Task.sleep(for:.milliseconds(900)) } catch { return } }
                guard !Task.isCancelled,active,self.normalized==normalized else { return }
                await fetch()
            }
            .refreshable { await fetch() }
            .onChange(of:active) { _,value in if !value { search.clear() } }
            .overlay { if active,let notice=actions.notice { TransientSuccessHUD(message:notice,accessibilityID:"guild.directory.notice") } }
        }.interactiveDismissDisabled(actions.busy)
    }
    private func fetch(after:String?=nil) async {
        guard active,let normalized else { return }
        await search.load(GuildDirectoryCommand(op:.search,query:normalized,after:after),owner:owner,scope:normalized,actions:actions,
                          merge:after==nil ? nil : { try $0.appending($1) })
    }
}

private struct GuildDirectoryDetailView: View {
    @EnvironmentObject private var sessionStore:SessionStore
    @Environment(\.scenePhase) private var scenePhase
    @Environment(\.dynamicTypeSize) private var typeSize
    @Environment(\.dismiss) private var dismiss
    let id:String
    let owner:String
    @ObservedObject var actions:GuildDirectoryActions
    @StateObject private var detail=GuildDirectoryResource<GuildDirectoryDetail>()
    @State private var hideConfirmation=false
    @State private var withdrawConfirmation=false
    @State private var report=false
    private var active:Bool { scenePhase == .active && sessionStore.userID==owner && actions.authorized(owner) }
    private var current:GuildDirectoryDetail? { active ? detail.value:nil }
    private var taskID:String { "\(active):\(actions.revision)" }
    var body: some View {
        List {
            GuildDirectoryFeedback(actions:actions,owner:owner)
            if let current {
                let guild=current.guild
                if current.joinRequestId == nil {
                    Section {
                        // Use the same native action environment as the Guilds
                        // empty-state Join Guild button. A glass button embedded
                        // in a standalone List row receives additional sizing.
                        ContentUnavailableView {
                            directoryIdentity(guild)
                        } description: {
                            if let description=guild.description,!description.isEmpty {
                                Text(description).multilineTextAlignment(.center)
                            }
                        } actions: {
                            VStack(spacing:0) {
                                Button("Request to Join") { Task { await actions.perform(.init(op:.request,guildId:id,requestId:UUID()),owner:owner) } }
                                    .buttonStyle(.glassProminent)
                                    .frame(minHeight:44)
                                    .contentShape(.interaction,Rectangle())
                                    .disabled(actions.locked || detail.loading)
                                    .accessibilityIdentifier("guild.directory.request")
                            }
                        }
                        .listRowBackground(Color.clear).listRowSeparator(.hidden)
                    } footer: { Text("A guild owner or admin must approve your request. Membership never shares your location.") }
                } else {
                    Section {
                        VStack(spacing:8) {
                            directoryIdentity(guild)
                            if let description=guild.description,!description.isEmpty { Text(description).multilineTextAlignment(.center).foregroundStyle(.secondary) }
                        }.frame(maxWidth:.infinity).padding(.vertical,16)
                    }.listRowBackground(Color.clear).listRowSeparator(.hidden)
                    Section {
                        Label("Request Pending",systemImage:"clock").foregroundStyle(.secondary).accessibilityIdentifier("guild.directory.pending")
                        Button("Withdraw Request",role:.destructive) { withdrawConfirmation=true }
                            .disabled(actions.locked || detail.loading).accessibilityIdentifier("guild.directory.withdraw")
                    } footer: { Text("A guild owner or admin must approve your request. Membership never shares your location.") }
                }
            } else {
                GuildDirectoryReadFeedback(loading:detail.loading || (active && detail.error==nil),error:detail.error,label:"Loading Guild…") { Task { await fetch() } }
                if !active { ContentUnavailableView("Guild Unavailable",systemImage:"shield") }
            }
        }.accessibilityHidden(report)
            .navigationTitle("Guild").navigationBarTitleDisplayMode(.inline)
            .toolbar {
                if current != nil && !report {
                    ToolbarItem(placement:.primaryAction) {
                        Menu {
                            Button("Hide Guild",systemImage:"eye.slash",role:.destructive) { hideConfirmation=true }
                                .accessibilityIdentifier("guild.directory.hide")
                            Button("Report Guild",systemImage:"flag",role:.destructive) { report=true }
                                .accessibilityIdentifier("guild.directory.report")
                        } label: { Image(systemName:"ellipsis") }.tint(.primary).accessibilityLabel("More").disabled(actions.locked || detail.loading)
                        .accessibilityIdentifier("guild.directory.detail.menu")
                    }
                }
            }
            .task(id:taskID) { if active { await fetch() } else { detail.clear() } }
            .refreshable { await fetch() }
            .onChange(of:active) { _,value in if !value { detail.clear();hideConfirmation=false;withdrawConfirmation=false;report=false } }
            .confirmationDialog("Hide this guild?",isPresented:$hideConfirmation,titleVisibility:.visible) {
                Button("Hide Guild",role:.destructive) {
                    Task { if active,current != nil,await actions.perform(.init(op:.hide,guildId:id,requestId:UUID()),owner:owner) { dismiss() } }
                }
            } message: { Text("This also withdraws any pending request. You can unhide eligible guilds later.") }
            .alert("Withdraw your join request?",isPresented:$withdrawConfirmation) {
                Button("Withdraw Request",role:.destructive) {
                    if let pending=current?.joinRequestId { Task { await actions.perform(.init(op:.withdraw,guildId:id,requestId:UUID(),joinRequestId:pending),owner:owner) } }
                }
                Button("Cancel",role:.cancel) { }
            }
            .sheet(isPresented:$report) {
                GuildDirectoryReportView(id:id,owner:owner,actions:actions).dynamicTypeSize(typeSize)
            }
            .overlay { if active,let notice=actions.notice { TransientSuccessHUD(message:notice,accessibilityID:"guild.directory.notice") } }
    }
    private func directoryIdentity(_ guild:GuildDirectoryCard)->some View {
        VStack(spacing:8) {
            GuildCrestMark(emblem:guild.emblem,size:60,describesEmblem:true)
            Text(guild.name).font(.title2.weight(.semibold)).multilineTextAlignment(.center)
            Text("\(guild.tag) · \(guild.membersLabel)").foregroundStyle(.secondary).font(.subheadline)
        }
    }

    private func fetch() async {
        guard active else { return }
        await detail.load(.init(op:.detail,guildId:id),owner:owner,scope:id,actions:actions)
        if detail.value?.guild.id.lowercased() != id.lowercased(),detail.value != nil { detail.fail("That guild is unavailable.") }
        if detail.error?.localizedCaseInsensitiveContains("unavailable") == true { actions.invalidateBrowse() }
    }
}

private struct GuildDirectoryReportView: View {
    @Environment(\.dismiss) private var dismiss
    let id:String
    let owner:String
    @ObservedObject var actions:GuildDirectoryActions
    @State private var reason:GuildDirectoryReportReason = .harassment
    var body: some View {
        NavigationStack {
            Form {
                GuildDirectoryFeedback(actions:actions,owner:owner,confirmed:{dismiss()},identifierPrefix:"guild.directory.report")
                Section {
                    Picker("Reason",selection:$reason) { ForEach(GuildDirectoryReportReason.allCases) { Text($0.title).tag($0) } }
                        .disabled(actions.locked).accessibilityIdentifier("guild.directory.report.reason")
                } footer: { Text("Reports go to Renfo’s moderation team. The guild does not receive your identity.") }
            }.navigationTitle("Report Guild").navigationBarTitleDisplayMode(.inline)
                .toolbar {
                    ToolbarItem(placement:.cancellationAction) { Button("Cancel",systemImage:"xmark") { dismiss() }.labelStyle(.iconOnly).tint(.primary).disabled(actions.busy) }
                    ToolbarItem(placement:.confirmationAction) {
                        Button("Submit Report") { Task { if await actions.perform(.init(op:.report,guildId:id,requestId:UUID(),reason:reason),owner:owner) { dismiss() } } }
                            .buttonStyle(.borderedProminent).disabled(actions.locked || !actions.authorized(owner)).accessibilityIdentifier("guild.directory.report.submit")
                    }
                }
        }.interactiveDismissDisabled(actions.busy)
    }
}

private struct GuildDirectoryOutgoingView: View {
    @EnvironmentObject private var sessionStore:SessionStore
    @Environment(\.scenePhase) private var scenePhase
    let owner:String
    @ObservedObject var actions:GuildDirectoryActions
    @StateObject private var list=GuildDirectoryResource<GuildDirectoryPage<GuildDirectoryOutgoing>>()
    @State private var target:GuildDirectoryOutgoing?
    private var active:Bool { scenePhase == .active && sessionStore.userID==owner && actions.authorized(owner) }
    var body: some View {
        List {
            GuildDirectoryFeedback(actions:actions,owner:owner)
            GuildDirectoryReadFeedback(loading:list.loading || (active && list.value==nil && list.error==nil),error:list.error,label:"Loading Join Requests…") { Task { await fetch() } }
            if active,let page=list.value {
                if page.items.isEmpty && !list.loading {
                    ContentUnavailableView("No Pending Requests",systemImage:"paperplane",description:Text("Requests appear here until a guild owner or admin decides, or you withdraw."))
                        .accessibilityIdentifier("guild.directory.outgoing.empty")
                }
                ForEach(page.items) { item in
                    VStack(alignment:.leading,spacing:8) {
                        GuildDirectoryCardRow(card:item.guild)
                        Label("Request Pending",systemImage:"clock").font(.subheadline).foregroundStyle(.secondary)
                        if let date=item.requestedDate { Text(date,format:.dateTime.month().day().year()).font(.caption).foregroundStyle(.secondary) }
                        Button("Withdraw Request",role:.destructive) { target=item }
                            .disabled(actions.locked || list.loading).accessibilityIdentifier("guild.directory.outgoing.withdraw.\(item.id)")
                    }.padding(.vertical,3)
                }
                if let cursor=page.nextCursor { Button("Load More Requests") { Task { await fetch(after:cursor) } }.disabled(list.loading) }
            }
        }.navigationTitle("My Join Requests").navigationBarTitleDisplayMode(.inline)
            .task(id:"\(active):\(actions.revision)") { if active { await fetch() } else { list.clear() } }
            .refreshable { await fetch() }
            .onChange(of:active) { _,value in if !value { list.clear();target=nil } }
            .alert("Withdraw your join request?",isPresented:Binding(get:{target != nil},set:{if !$0 { target=nil }})) {
                Button("Withdraw Request",role:.destructive) { if let item=target,active { Task { await actions.perform(.init(op:.withdraw,guildId:item.guild.id,requestId:UUID(),joinRequestId:item.id),owner:owner) };target=nil } }
                Button("Cancel",role:.cancel) { target=nil }
            }
            .overlay { if active,let notice=actions.notice { TransientSuccessHUD(message:notice,accessibilityID:"guild.directory.notice") } }
    }
    private func fetch(after:String?=nil) async {
        guard active else { return }
        await list.load(.init(op:.myRequests,after:after),owner:owner,scope:"outgoing",actions:actions,merge:after==nil ? nil:{try $0.appending($1)})
    }
}
private struct GuildDirectoryHiddenView: View {
    @EnvironmentObject private var sessionStore:SessionStore
    @Environment(\.scenePhase) private var scenePhase
    let owner:String
    @ObservedObject var actions:GuildDirectoryActions
    @StateObject private var list=GuildDirectoryResource<GuildDirectoryPage<GuildDirectoryCard>>()
    private var active:Bool { scenePhase == .active && sessionStore.userID==owner && actions.authorized(owner) }
    var body: some View {
        List {
            GuildDirectoryFeedback(actions:actions,owner:owner)
            GuildDirectoryReadFeedback(loading:list.loading || (active && list.value==nil && list.error==nil),error:list.error,label:"Loading Hidden Guilds…") { Task { await fetch() } }
            if active,let page=list.value {
                if page.items.isEmpty && !list.loading {
                    ContentUnavailableView("No Hidden Guilds",systemImage:"eye.slash",description:Text("Only still-discoverable hidden guilds appear here."))
                        .accessibilityIdentifier("guild.directory.hidden.empty")
                }
                ForEach(page.items) { card in
                    VStack(alignment:.leading,spacing:8) {
                        GuildDirectoryCardRow(card:card)
                        Button("Unhide Guild") { Task { await actions.perform(.init(op:.unhide,guildId:card.id,requestId:UUID()),owner:owner) } }
                            .disabled(actions.locked || list.loading).accessibilityIdentifier("guild.directory.unhide.\(card.id)")
                    }.padding(.vertical,3)
                }
                if let cursor=page.nextCursor { Button("Load More Guilds") { Task { await fetch(after:cursor) } }.disabled(list.loading) }
            }
        }.navigationTitle("Hidden Guilds").navigationBarTitleDisplayMode(.inline)
            .task(id:"\(active):\(actions.revision)") { if active { await fetch() } else { list.clear() } }
            .refreshable { await fetch() }
            .onChange(of:active) { _,value in if !value { list.clear() } }
            .overlay { if active,let notice=actions.notice { TransientSuccessHUD(message:notice,accessibilityID:"guild.directory.notice") } }
    }
    private func fetch(after:String?=nil) async {
        guard active else { return }
        await list.load(.init(op:.hidden,after:after),owner:owner,scope:"hidden",actions:actions,merge:after==nil ? nil:{try $0.appending($1)})
    }
}

// Used inside the existing native Manage Guild Form. Owners get one inline
// opt-in toggle; admins only get the authorized request-management destination.
struct GuildDirectoryManageSection: View {
    @EnvironmentObject private var sessionStore:SessionStore
    @Environment(\.scenePhase) private var scenePhase
    let guild:GuildSummary
    let owner:String
    @ObservedObject var actions:GuildDirectoryActions
    let enabled:Bool
    let changed:()->Void
    @StateObject private var visibility=GuildDirectoryResource<GuildDirectoryVisibility>()
    @State private var confirmOff=false
    private var active:Bool { scenePhase == .active && sessionStore.userID==owner && actions.authorized(owner) && ["owner","admin"].contains(guild.role ?? "") }
    var body: some View {
        if ["owner","admin"].contains(guild.role ?? "") {
            GuildDirectoryFeedback(actions:actions,owner:owner,managerGuild:guild.id,changed:changed)
            Section {
                if guild.role == "owner" {
                    if active,let value=visibility.value {
                        Toggle(isOn:Binding(get:{value.discoverable},set:{ requested in
                            guard requested != value.discoverable else { return }
                            if requested { update(true) } else { confirmOff=true }
                        })) {
                            Label { Text("Discoverable") } icon: { SettingsRowIcon(systemImage:"magnifyingglass",tint:.teal) }
                        }.disabled(!enabled || actions.locked || visibility.loading || (!value.discoverable && guild.identityBadge==nil))
                            .accessibilityIdentifier("guild.directory.visibility")
                        if guild.identityBadge==nil { Text("Set a guild tag before enabling discovery.").font(.footnote).foregroundStyle(.secondary) }
                    } else {
                        GuildDirectoryReadFeedback(loading:visibility.loading || (active && visibility.error==nil),error:visibility.error,label:"Checking Discovery…") { Task { await fetchVisibility() } }
                    }
                }
                NavigationLink { GuildDirectoryManagerQueue(owner:owner,guildID:guild.id,actions:actions,changed:changed) } label: {
                    Label { Text("Join Requests") } icon: { SettingsRowIcon(systemImage:"person.crop.circle.badge.plus",tint:.purple) }
                }.disabled(!active || !enabled).accessibilityIdentifier("guild.directory.manager.requests")
            } header: { Text("Discovery") } footer: {
                if guild.role == "owner" { Text("Discovery shows your guild’s name, tag, emblem, description and member count to other signed-in Renfo users. Joining requires approval; location and private guild content are never shared.") }
            }
            .task(id:"\(active):\(actions.revision):\(guild.role ?? "")") { if active && guild.role=="owner" { await fetchVisibility() } else { visibility.clear() } }
            .onChange(of:active) { _,value in if !value { visibility.clear();confirmOff=false } }
            .confirmationDialog("Stop Guild Discovery?",isPresented:$confirmOff,titleVisibility:.visible) {
                Button("Stop Discovery",role:.destructive) { update(false) }
            } message: { Text("The guild will be removed from discovery and pending join requests will be cleared. Existing membership and invitations stay the same.") }
        }
    }
    private func fetchVisibility() async {
        guard active,guild.role=="owner" else { return }
        await visibility.load(.init(op:.visibility,guildId:guild.id),owner:owner,scope:guild.id,actions:actions)
        if visibility.error?.localizedCaseInsensitiveContains("unavailable") == true { changed() }
    }
    private func update(_ value:Bool) {
        guard active,enabled,guild.role=="owner",let current=visibility.value,current.discoverable != value,!actions.locked else { return }
        Task { _ = await actions.perform(.init(op:.setDiscoverable,guildId:guild.id,requestId:UUID(),discoverable:value),owner:owner);changed() }
    }
}

struct GuildDirectoryManagerQueue: View {
    @EnvironmentObject private var sessionStore:SessionStore
    @Environment(\.scenePhase) private var scenePhase
    let owner:String
    let guildID:String
    @ObservedObject var actions:GuildDirectoryActions
    let changed:()->Void
    @StateObject private var list=GuildDirectoryResource<GuildDirectoryPage<GuildDirectoryApplicant>>()
    @State private var decision:Decision?
    private struct Decision { let applicant:GuildDirectoryApplicant;let approve:Bool }
    private var active:Bool { scenePhase == .active && sessionStore.userID==owner && actions.authorized(owner) }
    var body: some View {
        List {
            GuildDirectoryFeedback(actions:actions,owner:owner,managerGuild:guildID,changed:changed)
            GuildDirectoryReadFeedback(loading:list.loading || (active && list.value==nil && list.error==nil),error:list.error,label:"Loading Join Requests…") { Task { await fetch() } }
            if active,let page=list.value {
                if page.items.isEmpty && !list.loading { ContentUnavailableView("No Pending Requests",systemImage:"person.crop.circle.badge.checkmark",description:Text("New requests to join your guild appear here.")).accessibilityIdentifier("guild.directory.manager.empty") }
                ForEach(page.items) { applicant in
                    VStack(alignment:.leading,spacing:8) {
                        HStack(spacing:12) {
                            PersonPortrait(name:applicant.username,url:nil)
                            VStack(alignment:.leading,spacing:3) {
                                Text(applicant.username).font(.body).fixedSize(horizontal:false,vertical:true)
                                if let date=applicant.requestedDate { Text(date,format:.dateTime.month().day().year()).font(.subheadline).foregroundStyle(.secondary) }
                            }
                        }
                        ViewThatFits(in:.horizontal) {
                            HStack { decisionButtons(applicant) }
                            VStack(alignment:.leading) { decisionButtons(applicant) }
                        }
                    }.padding(.vertical,3)
                }
                if let cursor=page.nextCursor { Button("Load More Requests") { Task { await fetch(after:cursor) } }.disabled(list.loading) }
            }
        }.navigationTitle("Join Requests").navigationBarTitleDisplayMode(.inline)
            .task(id:"\(active):\(actions.revision)") { if active { await fetch() } else { list.clear() } }
            .refreshable { await fetch() }
            .onChange(of:active) { _,value in if !value { list.clear();decision=nil } }
            .alert(decision.map{ $0.approve ? "Approve \($0.applicant.username)?" : "Decline \($0.applicant.username)?" } ?? "Join Request",isPresented:Binding(get:{decision != nil},set:{if !$0 {decision=nil}})) {
                Button(decision?.approve == true ? "Approve Request" : "Decline Request",role:decision?.approve == true ? nil:.destructive) {
                    if let value=decision,active,list.value?.items.contains(where:{$0.id==value.applicant.id}) == true {
                        Task { _ = await actions.perform(.init(op:value.approve ? .approve:.decline,guildId:guildID,requestId:UUID(),joinRequestId:value.applicant.id),owner:owner);changed() }
                    }
                    decision=nil
                }
                Button("Cancel",role:.cancel) { decision=nil }
            } message: { if decision?.approve == true { Text("Approving grants guild membership, not location access.") } }
            .overlay { if active,let notice=actions.notice { TransientSuccessHUD(message:notice,accessibilityID:"guild.directory.notice") } }
    }
    @ViewBuilder private func decisionButtons(_ applicant:GuildDirectoryApplicant) -> some View {
        Button("Approve") { decision=Decision(applicant:applicant,approve:true) }.buttonStyle(.borderedProminent)
            .disabled(actions.locked || list.loading).accessibilityLabel("Approve \(applicant.username)").accessibilityIdentifier("guild.directory.approve.\(applicant.id)")
        Button("Decline",role:.destructive) { decision=Decision(applicant:applicant,approve:false) }.buttonStyle(.bordered)
            .disabled(actions.locked || list.loading).accessibilityLabel("Decline \(applicant.username)").accessibilityIdentifier("guild.directory.decline.\(applicant.id)")
    }
    private func fetch(after:String?=nil) async {
        guard active else { return }
        await list.load(.init(op:.pending,guildId:guildID,after:after),owner:owner,scope:guildID,actions:actions,merge:after==nil ? nil:{try $0.appending($1)})
        if list.error?.localizedCaseInsensitiveContains("unavailable") == true { changed() }
    }
}
