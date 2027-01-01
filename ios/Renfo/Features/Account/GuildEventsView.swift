import SwiftUI

struct GuildEvent: Decodable, Identifiable, Sendable {
    let id: String
    let title: String
    let festivalId: Int?
    let festivalName: String?
    let startsAt: String
    let endsAt: String
    let timezone: String
    let meetingSpot: String
    let cancelled: Bool
    let revision: Int
    var canManage: Bool?
    var canReport: Bool?
    var response: String?
    var counts: Counts?
    struct Counts: Decodable, Sendable { let going: Int; let maybe: Int; let notGoing: Int }
    var start: Date? { Self.parse(startsAt) }
    var end: Date? { Self.parse(endsAt) }
    static func parse(_ value: String) -> Date? {
        let formatter = ISO8601DateFormatter()
        formatter.formatOptions = [.withInternetDateTime, .withFractionalSeconds]
        if let date = formatter.date(from: value) { return date }
        formatter.formatOptions = [.withInternetDateTime]
        return formatter.date(from: value)
    }
    func display(_ date: Date?) -> String {
        guard let date else { return "Unavailable" }
        let formatter = DateFormatter()
        formatter.dateStyle = .medium; formatter.timeStyle = .short
        formatter.timeZone = TimeZone(identifier: timezone)
        return formatter.string(from: date)
    }
}
struct GuildEventCommand: Encodable, Sendable {
    let op: String
    let guildId: String
    var itemId: String? = nil
    var requestId: UUID? = nil
    var title: String? = nil
    var festivalId: Int? = nil
    var startsAt: String? = nil
    var endsAt: String? = nil
    var timezone: String? = nil
    var meetingSpot: String? = nil
    var revision: Int? = nil
    var response: String? = nil
    var afterId: String? = nil
    var afterAt: String? = nil
}
struct GuildEventResponse: Decodable, Sendable {
    var items: [GuildEvent]?
    var event: GuildEvent?
    var ok: Bool?
    var id: String?
}
@MainActor
final class GuildEventsStore: ObservableObject {
    @Published var events: [GuildEvent]?
    @Published var detail: GuildEvent?
    @Published var selected: String?
    @Published var busy = false
    @Published private(set) var writing = false
    @Published var more = false
    @Published var error: String?
    @Published var notice: String?
    @Published var retry: GuildEventCommand?
    @Published private(set) var authorizationDenied = false
    var onAccessDenied:((String,String)->Void)?
    @Published private(set) var verifiedForEntry = false
    @Published var faires: [Festival]?
    @Published var faireError = false
    private var generation = UUID()
    private var scopeOwner: String?
    private var scopeGuild: String?
    func matches(owner: String, guild: String) -> Bool {
        scopeOwner == owner && scopeGuild == guild
    }
    func prepare(owner: String, guild: String, initialID: String?) {
        guard !matches(owner: owner, guild: guild) else { return }
        reset(initialID)
        scopeOwner = owner; scopeGuild = guild
    }
    func invalidate() {
        reset(nil); scopeOwner = nil; scopeGuild = nil
    }
    // The parent retains a successful list only while this same guild remains
    // selected. A cancelled read cannot publish into the next visit.
    func leaveScreen() {
        generation = UUID(); busy = false; writing=false; selected = nil; detail = nil
        retry = nil; notice = nil; verifiedForEntry = false
        if events != nil { error = nil }
    }
    func reset(_ item: String?) {
        generation=UUID();events=nil;detail=nil;selected=item;busy=false;writing=false;more=false;error=nil;notice=nil;retry=nil
        faires=nil;faireError=false;authorizationDenied=false;verifiedForEntry=false
    }
    private func fail(_ err: Error) {
        if GuildContentService.restricted(err) { events=nil;detail=nil;selected=nil;retry=nil;authorizationDenied=true;verifiedForEntry=false }
        error=(err as? APIError)?.errorDescription ?? "Events couldn't refresh. Try again."
        if GuildContentService.restricted(err),let scopeOwner,let scopeGuild {onAccessDenied?(scopeOwner,scopeGuild)}
    }
    private func run(_ command: GuildEventCommand, owner: String) async throws -> GuildEventResponse {
        try await GuildContentService.execute(command, endpoint:"events", owner:owner, as:GuildEventResponse.self)
    }
    private func list(_ guild:String, owner:String, token:UUID) async throws {
        let res=try await run(GuildEventCommand(op:"list",guildId:guild),owner:owner)
        guard let items=res.items,items.count<=20 else { throw APIError.invalidResponse }
        guard token==generation,!Task.isCancelled else{return}
        events=items;more=items.count==20;authorizationDenied=false;verifiedForEntry=true
        if let selected { try await loadDetail(selected,guild:guild,owner:owner,token:token) }
    }
    private func loadDetail(_ id:String,guild:String,owner:String,token:UUID) async throws {
        let res=try await run(GuildEventCommand(op:"detail",guildId:guild,itemId:id),owner:owner)
        guard let event=res.event,event.id.caseInsensitiveCompare(id) == .orderedSame else{throw APIError.invalidResponse}
        guard generation==token,selected==id,!Task.isCancelled else{return}
        detail=event
    }
    func refresh(_ guild:String,owner:String) async {
        guard matches(owner:owner,guild:guild),!busy,retry==nil else{return}
        let token=generation;busy=true;error=nil
        defer{if token==generation{busy=false}}
        do{try await list(guild,owner:owner,token:token)}
        catch{if token==generation,!Task.isCancelled{fail(error)}}
    }
    func choose(_ id:String,guild:String,owner:String) async {
        guard matches(owner:owner,guild:guild),!busy,retry==nil else{return}
        selected=id;detail=nil;busy=true;error=nil
        let token=generation
        defer{if token==generation{busy=false}}
        do{try await loadDetail(id,guild:guild,owner:owner,token:token)}
        catch{if token==generation,!Task.isCancelled{fail(error)}}
    }
    func back(){guard !busy,retry==nil else{return};selected=nil;detail=nil}
    func next(_ guild:String,owner:String) async {
        guard matches(owner:owner,guild:guild),!busy,retry==nil,let last=events?.last else{return}
        let token=generation;busy=true;error=nil
        defer{if token==generation{busy=false}}
        do{
            let result=try await run(GuildEventCommand(op:"list",guildId:guild,afterId:last.id,afterAt:last.startsAt),owner:owner)
            guard let page=result.items,page.count<=20 else{throw APIError.invalidResponse}
            guard generation==token,!Task.isCancelled else{return}
            let old=events ?? [];events=old+page.filter{candidate in !old.contains(where:{$0.id==candidate.id})};more=page.count==20
        }catch{if token==generation,!Task.isCancelled{fail(error)}}
    }
    func loadFaires() async {
        let token=generation;faireError=false
        do{
            let values=try await FestivalRepository.shared.loadFestivals()
            guard token==generation,!Task.isCancelled else{return}
            faires=values.sorted{$0.name.localizedCaseInsensitiveCompare($1.name) == .orderedAscending}
        }catch{if generation==token,!Task.isCancelled{faireError=true}}
    }
    func mutate(_ command:GuildEventCommand,owner:String) async -> Bool {
        guard matches(owner:owner,guild:command.guildId),!busy,retry==nil || retry?.requestId==command.requestId else{return false}
        let token=generation;busy=true;writing=true;error=nil;notice=nil
        defer{if token==generation{busy=false;writing=false}}
        do{
            let result=try await run(command,owner:owner)
            guard generation==token,!Task.isCancelled else{return false}
            guard result.ok==true,result.id?.lowercased()==command.itemId?.lowercased() else{throw APIError.invalidResponse}
        }catch{
            guard generation==token,!Task.isCancelled else{return false}
            retry=GuildContentService.retryable(error) ? command:nil;fail(error);return false
        }
        retry=nil;notice="Updated."
        do{try await list(command.guildId,owner:owner,token:token)}
        catch{if token==generation,!Task.isCancelled{fail(error)}}
        return generation==token && !Task.isCancelled
    }
}

@MainActor
struct GuildEventsPresentation: DynamicProperty {
    let guild:GuildSummary
    let owner:String
    var initialID:String? = nil
    var journal:GuildActivityDraftJournal? = nil
    var hub:GuildHubContext? = nil
    @EnvironmentObject private var sessionStore:SessionStore
    @Environment(\.scenePhase) private var scenePhase
    @StateObject private var store: GuildEventsStore
    init(guild: GuildSummary, owner: String, initialID: String? = nil,
         journal: GuildActivityDraftJournal? = nil, store: GuildEventsStore? = nil, hub: GuildHubContext? = nil) {
        self.guild = guild; self.owner = owner; self.initialID = initialID; self.journal = journal; self.hub=hub
        _store = StateObject(wrappedValue: store ?? GuildEventsStore())
    }
    @State private var editor=false
    @State private var presentationID=UUID()
    @State private var editorEvent:GuildEvent?
    @State private var savingEditor=false
    @State private var lastOwner:String?
    private enum EditorField:Hashable {case title,spot}
    @FocusState private var editorField:EditorField?
    @State private var title=""
    @State private var festival:Int?=nil
    @State private var starts=Date().addingTimeInterval(3600)
    @State private var ends=Date().addingTimeInterval(7200)
    @State private var zone=TimeZone.current.identifier
    @State private var spot=""
    @State private var cancelled=false
    private var inScope: Bool { store.matches(owner:owner,guild:guild.id) }
    private var visible: Bool { sessionStore.userID == owner && scenePhase != .background }
    private var canAct:Bool{hub?.store.activityAccessNeedsRevalidation != true && inScope && store.verifiedForEntry && !store.busy && store.retry==nil && sessionStore.userID==owner && scenePhase == .active && store.events != nil && !store.authorizationDenied}
    private var editIsCurrent:Bool {
        guard let snapshot=editorEvent else{return true}
        guard let current=store.detail else{return false}
        return snapshot.id == current.id && snapshot.revision == current.revision && current.canManage == true && !current.cancelled
    }
    private var valid:Bool{canAct && editIsCurrent && festival != nil && !title.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty && title.count<=160 && !spot.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty && spot.count<=500 && ends>starts && TimeZone(identifier:zone) != nil}
    var switchLocked: Bool { editor || cancelled || savingEditor || store.retry != nil || store.writing }
    private var active: Bool { hub?.selection.wrappedValue == .events || hub == nil }
    var contextualToolbarAction:GuildHubToolbarAction? {
        guard active,(!inScope || store.selected == nil),visible else{return nil}
        return GuildHubToolbarAction(title:"Create Event",identifier:"guild.event.create",enabled:canAct) {openEditor(nil)}
    }
    @ViewBuilder var toolbarAction:some View {
        if let action=contextualToolbarAction {
            Button(action.title,systemImage:"plus",action:action.perform)
                .labelStyle(.iconOnly).tint(.primary).disabled(!action.enabled).accessibilityIdentifier(action.identifier)
        }
    }
    func decorate<Content: View>(_ content:Content)->some View {
        content
        .toolbar {
            if hub == nil,active,(!inScope || store.selected == nil),visible {
                ToolbarItem(placement:.primaryAction) { toolbarAction }
            }
        }
        .accessibilityHidden(active && editor)
        .overlay {
            if active,!editor,inScope,visible,let notice=store.notice {
                TransientSuccessHUD(message:notice,accessibilityID:"guild.event.notice")
            }
        }
        .task(id:"\(sessionStore.userID ?? ""):\(scenePhase == .active):\(active)") {
            guard active else{return}
            guard sessionStore.userID==owner else {
                journal?.clear();editor=false;editorEvent=nil
                if inScope {store.invalidate()}
                return
            }
            let retained=journal?.matches(owner,guild.id,.events) == true
            if !retained && lastOwner != owner { editor=false;editorEvent=nil }
            lastOwner=sessionStore.userID
            if scenePhase == .active,hub?.store.activityAccessNeedsRevalidation != true {
                store.prepare(owner:owner,guild:guild.id,initialID:initialID)
                if retained && journal?.suspended == true { store.reset(journal?.event?.itemID ?? initialID) }
                else if store.events == nil { store.reset(initialID) }
                cancelled=false
                await store.refresh(guild.id,owner:owner)
                restoreEventDraftIfAuthorized()
                if editor,store.faires==nil { await store.loadFaires() }
            }
        }
        .onReceive(NotificationCenter.default.publisher(for:UIApplication.willResignActiveNotification)) { _ in
            if journal?.matches(owner,guild.id,.events) == true { journal?.suspended=true }
        }
        .onChange(of:scenePhase) { _,phase in
            if phase == .background {
                if journal?.matches(owner,guild.id,.events) == true { journal?.suspended=true }
                if inScope {store.invalidate()};editorEvent=nil;cancelled=false;savingEditor=false
            }
        }
        .onChange(of:store.authorizationDenied) { _,denied in
            if denied {
                if journal?.matches(owner,guild.id,.events) == true { journal?.clear() }
                editor=false;editorEvent=nil
            }
        }
        .onChange(of:store.events != nil) { _,loaded in if active,loaded { restoreEventDraftIfAuthorized() } }
        .onChange(of:store.detail?.id) { _,_ in if active {restoreEventDraftIfAuthorized()} }
        .onChange(of:title) { _,_ in recordEventDraft() }
        .onChange(of:festival) { _,_ in recordEventDraft() }
        .onChange(of:starts) { _,_ in recordEventDraft() }
        .onChange(of:ends) { _,_ in recordEventDraft() }
        .onChange(of:zone) { _,_ in recordEventDraft() }
        .onChange(of:spot) { _,_ in recordEventDraft() }
        .task(id:store.notice) {
            guard let notice=store.notice else{return}
            try? await Task.sleep(for:.seconds(2))
            if !Task.isCancelled && store.notice==notice {store.notice=nil}
        }
        .sheet(isPresented:$editor,onDismiss:{
            if journal?.suspended != true,journal?.presentationID == presentationID { journal?.clear() }
        }){editorView}
        .confirmationDialog("Cancel this event for everyone?",isPresented:$cancelled){
            Button("Cancel Event",role:.destructive){if let item=store.detail{submit(command("cancel",event:item,rev:item.revision))}}
            Button("Keep Event",role:.cancel){}
        }
    }
    func refresh() async {
        guard active,visible,inScope else{return}
        if hub?.store.activityAccessNeedsRevalidation == true {await retryRead();return}
        if let hub {
            await hub.store.refresh()
            guard active,inScope,hub.store.detail?.guild?.id == guild.id else{return}
        }
        await store.refresh(guild.id,owner:owner);restoreEventDraftIfAuthorized()
    }
    private func retryRead() async {
        guard active,visible,scenePhase == .active else{return}
        if let hub,hub.store.activityAccessNeedsRevalidation {
            guard await hub.store.revalidateActivityMembership(guild.id,owner:owner),
                  active,visible,scenePhase == .active,!Task.isCancelled else{return}
            store.prepare(owner:owner,guild:guild.id,initialID:initialID)
        }
        await store.refresh(guild.id,owner:owner);restoreEventDraftIfAuthorized()
    }
    var standaloneContent:some View {
        VStack(spacing:0) {
            if !visible {
                CenteredAccountPlaceholder(identifier:"guild.events.unavailable.viewport") {
                    ContentUnavailableView("Guild Unavailable",systemImage:"shield")
                }
            } else if !inScope || ((store.events == nil || (store.selected != nil && store.detail == nil))
                        && store.error == nil && store.retry == nil && !store.authorizationDenied) {
                // Mount the correct destination from the first frame, before
                // the async task changes busy. Never show an empty List cell.
                CenteredAccountPlaceholder(identifier:"guild.events.loading.viewport") {
                    ProgressView("Loading Guild Events").accessibilityIdentifier("guild.events.loading")
                }
            } else if store.events == nil || (store.selected != nil && store.detail == nil) {
                CenteredAccountPlaceholder(identifier:"guild.events.error.viewport") {
                    ContentUnavailableView {
                        Label(store.authorizationDenied ? "Guild Unavailable" : "Unable to Load Events",systemImage:"exclamationmark.circle")
                    } description: {
                        Text(store.error ?? "Try refreshing the guild events.")
                    } actions: {
                        VStack(spacing:8) {
                            if let retry=store.retry {
                                Button("Retry Same Event Update"){submit(retry)}.disabled(store.busy)
                            } else {
                                Button("Refresh Events"){Task{await retryRead()}}
                                    .disabled(store.busy || (hub?.store.activityAccessNeedsRevalidation == true && hub?.store.busy == true))
                                    .accessibilityIdentifier("guild.events.retry")
                            }
                            if store.selected != nil { Button("Back to Events"){store.back()}.disabled(store.busy || store.retry != nil) }
                        }
                    }
                }
            } else if store.selected == nil, store.events?.isEmpty == true {
                // A confirmed empty state owns its full scrollable viewport;
                // a refresh or a recoverable error keeps that state mounted.
                if !editor && (store.error != nil || store.retry != nil) {
                    VStack(spacing:8) {
                        Text(store.error ?? "The event update couldn’t be confirmed. Retry the same request.").foregroundStyle(.secondary)
                        if let retry=store.retry {
                            Button("Retry Same Event Update"){submit(retry)}.disabled(store.busy)
                        } else {
                            Button("Refresh Events"){Task{await retryRead()}}
                                    .disabled(store.busy || (hub?.store.activityAccessNeedsRevalidation == true && hub?.store.busy == true))
                                .accessibilityIdentifier("guild.events.retry")
                        }
                    }.padding()
                }
                CenteredAccountPlaceholder(identifier:"guild.events.empty.viewport") {
                    ContentUnavailableView("No Upcoming Guild Events",systemImage:"calendar",description:Text("Plan your next faire together."))
                }
            } else {
                eventsList
            }
        }
    }
    @ViewBuilder func hubRows(_ height:CGFloat)->some View {
        if !visible {
            GuildHubPlaceholder(height:height,identifier:"guild.events.unavailable.viewport") {
                ContentUnavailableView("Guild Unavailable",systemImage:"shield")
            }
        } else if !inScope || ((store.events == nil || (store.selected != nil && store.detail == nil))
                   && store.error == nil && store.retry == nil && !store.authorizationDenied) {
            GuildHubPlaceholder(height:height,identifier:"guild.events.loading.viewport") {
                ProgressView("Loading Guild Events").accessibilityIdentifier("guild.events.loading")
            }
        } else if store.events == nil || (store.selected != nil && store.detail == nil) {
            GuildHubPlaceholder(height:height,identifier:"guild.events.error.viewport") {
                ContentUnavailableView {
                    Label(store.authorizationDenied ? "Guild Unavailable" : "Unable to Load Events",systemImage:"exclamationmark.circle")
                } description: {
                    Text(store.error ?? "Try refreshing the guild events.")
                } actions: {
                    VStack(spacing:8) {
                        if let retry=store.retry {
                            Button("Retry Same Event Update"){submit(retry)}.disabled(store.busy)
                        } else {
                            Button("Refresh Events"){Task{await retryRead()}}
                                    .disabled(store.busy || (hub?.store.activityAccessNeedsRevalidation == true && hub?.store.busy == true))
                                .accessibilityIdentifier("guild.events.retry")
                        }
                        if store.selected != nil {Button("Back to Events"){store.back()}.disabled(store.busy || store.retry != nil)}
                    }
                }
            }
        } else if store.selected == nil,store.events?.isEmpty == true {
            GuildHubPlaceholder(height:height,identifier:"guild.events.empty.viewport") {
                ContentUnavailableView {
                    Label("No Upcoming Guild Events",systemImage:"calendar")
                } description: {
                    Text("Plan your next faire together.")
                } actions: {
                    if !editor && (store.error != nil || store.retry != nil) {
                        Text(store.error ?? "The event update couldn’t be confirmed. Retry the same request.").foregroundStyle(.secondary)
                        if let retry=store.retry {
                            Button("Retry Same Event Update"){submit(retry)}.disabled(store.busy)
                        } else {
                            Button("Refresh Events"){Task{await retryRead()}}
                                    .disabled(store.busy || (hub?.store.activityAccessNeedsRevalidation == true && hub?.store.busy == true))
                                .accessibilityIdentifier("guild.events.retry")
                        }
                    }
                }
            }
        } else {
            eventListRows
        }
    }
    @ViewBuilder private func activitySection<Rows:View>(_ title:String?=nil,@ViewBuilder rows:()->Rows)->some View {
        if hub != nil {
            if let title {Text(title).font(.headline).foregroundStyle(.secondary)}
            rows()
        } else if let title {
            Section(title) { rows() }
        } else {
            Section { rows() }
        }
    }
    private var eventsList:some View { List { eventListRows } }
    @ViewBuilder private var eventListRows:some View {
            if !editor { feedback }
            if store.selected != nil {
                Button("Back to Events",systemImage:"chevron.left"){store.back()}.disabled(!canAct)
                if let event=store.detail{eventDetails(event)}
            } else if let events=store.events {
                activitySection {
                    ForEach(events){event in
                        Button{Task{await store.choose(event.id,guild:guild.id,owner:owner)}}label:{
                            HStack(alignment:.center,spacing:12) {
                                Image(systemName:"calendar")
                                    .font(.title3)
                                    .foregroundStyle(.tint)
                                    .accessibilityHidden(true)
                                VStack(alignment:.leading,spacing:4) {
                                    Text(event.title).font(.headline).foregroundStyle(.primary)
                                    Text(event.festivalName ?? "Faire unavailable").font(.subheadline).foregroundStyle(.secondary)
                                    Text(event.display(event.start) + " · " + (TimeZone(identifier:event.timezone)?.abbreviation(for:event.start ?? Date()) ?? event.timezone))
                                        .font(.caption).foregroundStyle(.secondary)
                                    if event.cancelled{Text("Cancelled").font(.caption).foregroundStyle(.secondary)}
                                }
                                Spacer(minLength:8)
                                Image(systemName:"chevron.right").font(.caption.weight(.semibold)).foregroundStyle(.tertiary)
                                    .accessibilityHidden(true)
                            }.frame(minHeight:44)
                        }.buttonStyle(.plain).disabled(!canAct)
                    }
                    if store.more{Button("More Events"){Task{await store.next(guild.id,owner:owner)}}.disabled(!canAct)}
                }
            }
    }
    @ViewBuilder private var feedback:some View {
        if store.error != nil || store.retry != nil {
            activitySection {
                Text(store.error ?? "The event update couldn’t be confirmed. Retry the same request.")
                    .foregroundStyle(.secondary)
                if let retry=store.retry {
                    Button("Retry Same Event Update"){submit(retry)}.disabled(store.busy)
                } else {
                    Button("Refresh Events"){Task{await retryRead()}}
                                    .disabled(store.busy || (hub?.store.activityAccessNeedsRevalidation == true && hub?.store.busy == true))
                }
            }
        }
    }
    @ViewBuilder private func eventDetails(_ event:GuildEvent)->some View{
        activitySection {
            VStack(spacing:8){
                Image(systemName:"calendar").font(.largeTitle).foregroundStyle(.tint)
                    .accessibilityHidden(true)
                Text(event.title).font(.title2.weight(.semibold)).multilineTextAlignment(.center)
                if event.cancelled{Label("Cancelled",systemImage:"xmark.circle").foregroundStyle(.secondary)}
            }.frame(maxWidth:.infinity).padding(.vertical,12)
        }.listRowBackground(Color.clear).listRowSeparator(.hidden)
        activitySection {
            LabeledContent("Faire",value:event.festivalName ?? "Faire unavailable")
            LabeledContent("Starts",value:event.display(event.start))
            LabeledContent("Ends",value:event.display(event.end))
            LabeledContent("Timezone",value:event.timezone).accessibilityIdentifier("guild.event.detail.timezone")
            LabeledContent("Meeting Spot",value:event.meetingSpot).accessibilityIdentifier("guild.event.detail.spot")
        }
        activitySection("RSVP"){
            if let counts=event.counts{Text("\(counts.going) Going · \(counts.maybe) Maybe · \(counts.notGoing) Not Going").font(.subheadline)}
            if !event.cancelled,(event.end ?? .distantPast)>Date(){
                ForEach(["going","maybe","not_going"],id:\.self){choice in
                    Button{submit(command("rsvp",event:event,response:choice))}label:{
                        HStack{Text(choice=="going" ? "Going":choice=="maybe" ? "Maybe":"Not Going");Spacer();if event.response==choice{Image(systemName:"checkmark").accessibilityLabel("Selected")}}
                    }.disabled(!canAct)
                }
            }
            if event.response != nil{Button("Clear RSVP"){submit(command("clear_rsvp",event:event))}.disabled(!canAct)}
        }
        if event.canManage==true && !event.cancelled && (event.end ?? .distantPast)>Date(){
            activitySection{Button("Edit Event"){openEditor(event)}.disabled(!canAct);Button("Cancel Event",role:.destructive){cancelled=true}.disabled(!canAct)}
        }
        if event.canReport == true { activitySection{GuildReportButton(guildId:guild.id,kind:"event",targetId:event.id,owner:owner,targetLabel:"Event") } }
    }
    private func openEditor(_ event:GuildEvent?){
        editorEvent=event;title=event?.title ?? "";festival=event?.festivalId;starts=event?.start ?? Date().addingTimeInterval(3600);ends=event?.end ?? Date().addingTimeInterval(7200)
        zone=event?.timezone ?? TimeZone.current.identifier;spot=event?.meetingSpot ?? "";editor=true
        journal?.begin(owner,guild.id,.events)
        presentationID=UUID();journal?.presentationID=presentationID
        journal?.event=GuildActivityDraftJournal.Event(title:title,festival:festival,starts:starts,ends:ends,zone:zone,spot:spot,itemID:event?.id,revision:event?.revision)
    }
    private func recordEventDraft() {
        guard journal?.matches(owner,guild.id,.events) == true,journal?.suspended == false,
              var saved=journal?.event else{return}
        saved.title=title;saved.festival=festival;saved.starts=starts;saved.ends=ends;saved.zone=zone;saved.spot=spot
        journal?.event=saved
    }
    private func restoreEventDraftIfAuthorized() {
        guard active,!Task.isCancelled,hub?.store.activityAccessNeedsRevalidation != true,let journal,journal.matches(sessionStore.userID,guild.id,.events),journal.suspended,
              scenePhase == .active,store.verifiedForEntry,store.events != nil,!store.authorizationDenied,let saved=journal.event else{return}
        if let id=saved.itemID {
            guard let current=store.detail else{return}
            guard current.id == id,current.canManage == true,!current.cancelled,
                  current.revision == saved.revision || saved.receipt != nil else {
                journal.clear(); editor=false;editorEvent=nil
                store.error="The event changed or is unavailable. Reopen it before editing.";return
            }
            editorEvent=current
        } else { editorEvent=nil }
        title=saved.title;festival=saved.festival;starts=saved.starts;ends=saved.ends;zone=saved.zone;spot=saved.spot
        store.retry=saved.receipt
        if saved.receipt != nil {store.error="The update couldn’t be confirmed. Retry the same request."}
        presentationID=UUID();journal.presentationID=presentationID
        journal.suspended=false;editor=true
    }
    private var editorView:some View{
        NavigationStack {
            Form {
                if inScope && visible {
                    if store.error != nil || store.retry != nil || store.busy || !editIsCurrent {
                        Section {
                            if store.busy { ProgressView("Working…").frame(maxWidth:.infinity) }
                            if let error=store.error { Text(error).foregroundStyle(.secondary) }
                            if let retry=store.retry { Button("Retry Same Event Update"){submit(retry)}.disabled(store.busy) }
                            else if !editIsCurrent && !store.busy {
                                Text("Event details or editing access changed. Close and reopen the event before saving.").foregroundStyle(.secondary)
                            }
                        }
                    }
                    Section {
                        TextField("Event Title",text:$title).focused($editorField,equals:.title)
                            .accessibilityIdentifier("guild.event.title").disabled(!canAct)
                        if let faires=store.faires {
                            Picker("Faire",selection:$festival){
                                Text("Choose Faire").tag(nil as Int?)
                                ForEach(faires){faire in Text(faire.name).tag(Optional(faire.id))}
                            }.disabled(!canAct).accessibilityIdentifier("guild.event.faire")
                        } else if store.faireError {
                            Text("Unable to load faires").foregroundStyle(.secondary)
                            Button("Retry Faire List"){Task{await store.loadFaires()}}
                        } else { ProgressView("Loading Faires") }
                    }
                    Section {
                        Picker("Timezone",selection:$zone){
                            ForEach(Array(Set([zone]+TimeZone.knownTimeZoneIdentifiers)).sorted(),id:\.self){Text($0).tag($0)}
                        }.disabled(!canAct).accessibilityIdentifier("guild.event.timezone")
                        DatePicker("Starts",selection:$starts).environment(\.timeZone,TimeZone(identifier:zone) ?? .current)
                            .disabled(!canAct).accessibilityIdentifier("guild.event.starts")
                        DatePicker("Ends",selection:$ends).environment(\.timeZone,TimeZone(identifier:zone) ?? .current)
                            .disabled(!canAct).accessibilityIdentifier("guild.event.ends")
                    } header: {Text("Schedule")} footer: {
                        if ends <= starts { Text("End time must be after the start time.").foregroundStyle(.red) }
                        else { Text("Times are shown in the selected timezone.") }
                    }
                    Section("Meeting Spot") {
                        TextField("Where to meet",text:$spot,axis:.vertical).lineLimit(2...5)
                            .focused($editorField,equals:.spot).disabled(!canAct).accessibilityIdentifier("guild.event.spot")
                    }
                } else { ContentUnavailableView("Guild Unavailable",systemImage:"shield") }
            }
            .navigationTitle(editorEvent == nil ? "Create Event":"Edit Event")
            .navigationBarTitleDisplayMode(.inline)
            .scrollDismissesKeyboard(.interactively)
            .toolbar {
                ToolbarItem(placement:.cancellationAction){
                    Button("Close",systemImage:"xmark"){journal?.clear();editor=false}
                        .labelStyle(.iconOnly).tint(.primary).disabled(store.busy||store.retry != nil)
                        .accessibilityIdentifier("guild.event.close")
                }
                ToolbarItemGroup(placement:.keyboard){
                    Spacer()
                    Button("Done"){editorField=nil}
                }
                ToolbarItem(placement:.confirmationAction){
                    Button(editorEvent == nil ? "Create":"Save"){save()}
                        .buttonStyle(.borderedProminent)
                        .disabled(!valid || store.faires==nil)
                        .accessibilityIdentifier("guild.event.save")
                }
            }
            .task{if store.faires==nil && sessionStore.userID==owner && scenePhase != .background{await store.loadFaires()}}
            .interactiveDismissDisabled(store.busy||store.retry != nil)
        }
    }
    private func save(){
        guard valid,store.faires != nil else{return}
        let event=editorEvent,formatter=ISO8601DateFormatter()
        // Preserve sub-second start on an in-progress event when unchanged.
        let startString=event?.start==starts ? event!.startsAt:formatter.string(from:starts)
        let endString=event?.end==ends ? event!.endsAt:formatter.string(from:ends)
        submit(GuildEventCommand(op:event==nil ? "create":"edit",guildId:guild.id,itemId:event?.id ?? UUID().uuidString,requestId:UUID(),title:title,festivalId:festival,startsAt:startString,endsAt:endString,timezone:zone,meetingSpot:spot,revision:event?.revision))
    }
    private func command(_ op:String,event:GuildEvent,rev:Int?=nil,response:String?=nil)->GuildEventCommand{
        GuildEventCommand(op:op,guildId:guild.id,itemId:event.id,requestId:UUID(),revision:rev,response:response)
    }
    private func submit(_ command:GuildEventCommand){
        guard hub?.store.activityAccessNeedsRevalidation != true,visible,scenePhase == .active else{return}
        let isEditorUpdate=editor
        if isEditorUpdate {
            guard !savingEditor else{return}
            savingEditor=true
            recordEventDraft()
            if journal?.matches(owner,guild.id,.events) == true { journal?.event?.receipt=command }
        }
        let presentation=presentationID
        Task {
            defer {if isEditorUpdate{savingEditor=false}}
            if await store.mutate(command,owner:owner){
                if isEditorUpdate,journal?.matches(owner,guild.id,.events) == true,
                   journal?.presentationID == presentation {journal?.clear()}
                editor=false;cancelled=false
            } else if isEditorUpdate,journal?.matches(owner,guild.id,.events) == true,
                      journal?.suspended == false,journal?.presentationID == presentation,
                      !store.authorizationDenied {
                journal?.event?.receipt=store.retry
            }
        }
    }
}

/// The event-linked standalone destination retains its own native lifecycle.
/// The guild hub installs the presentation in its persistent shared host.
@MainActor
struct GuildEventsView: View {
    private var presentation:GuildEventsPresentation
    init(guild:GuildSummary,owner:String,initialID:String?=nil,journal:GuildActivityDraftJournal?=nil) {
        presentation=GuildEventsPresentation(guild:guild,owner:owner,initialID:initialID,journal:journal)
    }
    var body:some View {
        presentation.decorate(presentation.standaloneContent
            .navigationTitle("Guild Events").navigationBarTitleDisplayMode(.inline))
            .refreshable {await presentation.refresh()}
    }
}
