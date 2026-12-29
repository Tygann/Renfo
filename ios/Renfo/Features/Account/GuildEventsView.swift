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
private final class GuildEventsStore: ObservableObject {
    @Published var events: [GuildEvent]?
    @Published var detail: GuildEvent?
    @Published var selected: String?
    @Published var busy = false
    @Published var more = false
    @Published var error: String?
    @Published var notice: String?
    @Published var retry: GuildEventCommand?
    @Published var faires: [Festival]?
    @Published var faireError = false
    private var generation = UUID()
    func reset(_ item: String?) {
        generation=UUID();events=nil;detail=nil;selected=item;busy=false;more=false;error=nil;notice=nil;retry=nil
        faires=nil;faireError=false
    }
    private func fail(_ err: Error) {
        if GuildContentService.restricted(err) { events=nil;detail=nil;selected=nil;retry=nil }
        error=(err as? APIError)?.errorDescription ?? "Events couldn't refresh. Try again."
    }
    private func run(_ command: GuildEventCommand, owner: String) async throws -> GuildEventResponse {
        try await GuildContentService.execute(command, endpoint:"events", owner:owner, as:GuildEventResponse.self)
    }
    private func list(_ guild:String, owner:String, token:UUID) async throws {
        let res=try await run(GuildEventCommand(op:"list",guildId:guild),owner:owner)
        guard let items=res.items,items.count<=20 else { throw APIError.invalidResponse }
        guard token==generation,!Task.isCancelled else{return}
        events=items;more=items.count==20
        if let selected { try await loadDetail(selected,guild:guild,owner:owner,token:token) }
    }
    private func loadDetail(_ id:String,guild:String,owner:String,token:UUID) async throws {
        let res=try await run(GuildEventCommand(op:"detail",guildId:guild,itemId:id),owner:owner)
        guard let event=res.event,event.id.caseInsensitiveCompare(id) == .orderedSame else{throw APIError.invalidResponse}
        guard generation==token,selected==id,!Task.isCancelled else{return}
        detail=event
    }
    func refresh(_ guild:String,owner:String) async {
        guard !busy,retry==nil else{return}
        let token=generation;busy=true;error=nil
        defer{if token==generation{busy=false}}
        do{try await list(guild,owner:owner,token:token)}
        catch{if token==generation,!Task.isCancelled{fail(error)}}
    }
    func choose(_ id:String,guild:String,owner:String) async {
        guard !busy,retry==nil else{return}
        selected=id;detail=nil;busy=true;error=nil
        let token=generation
        defer{if token==generation{busy=false}}
        do{try await loadDetail(id,guild:guild,owner:owner,token:token)}
        catch{if token==generation,!Task.isCancelled{fail(error)}}
    }
    func back(){guard !busy,retry==nil else{return};selected=nil;detail=nil}
    func next(_ guild:String,owner:String) async {
        guard !busy,retry==nil,let last=events?.last else{return}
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
        guard !busy,retry==nil || retry?.requestId==command.requestId else{return false}
        let token=generation;busy=true;error=nil;notice=nil
        defer{if token==generation{busy=false}}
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

struct GuildEventsView: View {
    let guild:GuildSummary
    let owner:String
    var initialID:String? = nil
    @EnvironmentObject private var sessionStore:SessionStore
    @Environment(\.scenePhase) private var scenePhase
    @StateObject private var store=GuildEventsStore()
    @State private var editor=false
    @State private var title=""
    @State private var festival:Int?=nil
    @State private var starts=Date().addingTimeInterval(3600)
    @State private var ends=Date().addingTimeInterval(7200)
    @State private var zone=TimeZone.current.identifier
    @State private var spot=""
    @State private var cancelled=false
    private var canAct:Bool{!store.busy && store.retry==nil && sessionStore.userID==owner}
    private var valid:Bool{canAct && festival != nil && !title.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty && title.count<=160 && !spot.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty && spot.count<=500 && ends>starts && TimeZone(identifier:zone) != nil}
    var body:some View{
        List{
            if sessionStore.userID==owner && scenePhase != .background{
                Section{
                    if store.busy{ProgressView("Loading Guild Events")}
                    if let error=store.error{Text(error).foregroundStyle(.red)}
                    if let notice=store.notice{Text(notice).foregroundStyle(.secondary)}
                    if let retry=store.retry{Button("Retry Same Event Update"){submit(retry)}.disabled(store.busy)}
                    else{Button("Refresh Events"){Task{await store.refresh(guild.id,owner:owner)}}.disabled(store.busy)}
                }
                if store.selected != nil{
                    Button("Back to Events"){store.back()}.disabled(!canAct)
                    if let event=store.detail{eventDetails(event)}
                }else if let events=store.events{
                    if events.isEmpty{ContentUnavailableView("No Upcoming Guild Events",systemImage:"calendar")}
                    ForEach(events){event in
                        Button{Task{await store.choose(event.id,guild:guild.id,owner:owner)}}label:{
                            VStack(alignment:.leading){
                                Text(event.title).font(.headline)
                                Text(event.festivalName ?? "Faire unavailable").foregroundStyle(.secondary)
                                Text(event.display(event.start)+" · "+event.timezone).font(.caption)
                                if event.cancelled{Text("Cancelled").foregroundStyle(.secondary)}
                            }
                        }.disabled(!canAct)
                    }
                    if store.more{Button("More Events"){Task{await store.next(guild.id,owner:owner)}}.disabled(!canAct)}
                    Button("Create Event",systemImage:"plus"){openEditor(nil)}.disabled(!canAct)
                }
            }else{ContentUnavailableView("Guild Unavailable",systemImage:"shield")}
        }
        .navigationTitle("Guild Events")
        .task(id:"\(sessionStore.userID ?? ""):\(scenePhase == .background)"){
            store.reset(initialID);editor=false;cancelled=false
            if sessionStore.userID==owner && scenePhase != .background{await store.refresh(guild.id,owner:owner)}
        }
        .refreshable{await store.refresh(guild.id,owner:owner)}
        .sheet(isPresented:$editor){editorView}
        .confirmationDialog("Cancel this event for everyone?",isPresented:$cancelled){
            Button("Cancel Event",role:.destructive){if let item=store.detail{submit(command("cancel",event:item,rev:item.revision))}}
            Button("Keep Event",role:.cancel){}
        }
    }
    @ViewBuilder private func eventDetails(_ event:GuildEvent)->some View{
        Section{
            Text(event.title).font(.title2)
            Text(event.festivalName ?? "Faire unavailable")
            Text(event.display(event.start)+" – "+event.display(event.end))
            Text(event.timezone).font(.caption)
            Text(event.meetingSpot)
            if event.cancelled{Label("Cancelled",systemImage:"xmark.circle").foregroundStyle(.secondary)}
        }
        Section("RSVP"){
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
            Section{Button("Edit Event"){openEditor(event)}.disabled(!canAct);Button("Cancel Event",role:.destructive){cancelled=true}.disabled(!canAct)}
        }
        if event.canReport == true { Section{GuildReportButton(guildId:guild.id,kind:"event",targetId:event.id,owner:owner,targetLabel:"Event") } }
    }
    private func openEditor(_ event:GuildEvent?){
        title=event?.title ?? "";festival=event?.festivalId;starts=event?.start ?? Date().addingTimeInterval(3600);ends=event?.end ?? Date().addingTimeInterval(7200)
        zone=event?.timezone ?? TimeZone.current.identifier;spot=event?.meetingSpot ?? "";editor=true
    }
    private var editorView:some View{
        NavigationStack{
            Form{
                if let error=store.error{Text(error).foregroundStyle(.red)}
                if store.busy{ProgressView("Saving Event")}
                TextField("Event Title",text:$title).disabled(!canAct)
                if let faires=store.faires{
                    Picker("Faire",selection:$festival){
                        Text("Choose Faire").tag(nil as Int?)
                        ForEach(faires){faire in Text(faire.name).tag(Optional(faire.id))}
                    }.disabled(!canAct)
                }else if store.faireError{
                    Text("Unable to load faires").foregroundStyle(.red)
                    Button("Retry Faire List"){Task{await store.loadFaires()}}
                }else{ProgressView("Loading Faires")}
                Picker("Timezone",selection:$zone){
                    ForEach(Array(Set([zone]+TimeZone.knownTimeZoneIdentifiers)).sorted(),id:\.self){Text($0).tag($0)}
                }.disabled(!canAct)
                DatePicker("Starts",selection:$starts).environment(\.timeZone,TimeZone(identifier:zone) ?? .current).disabled(!canAct)
                DatePicker("Ends",selection:$ends).environment(\.timeZone,TimeZone(identifier:zone) ?? .current).disabled(!canAct)
                TextField("Meeting Spot",text:$spot,axis:.vertical).disabled(!canAct)
                if let retry=store.retry{Button("Retry Same Event Update"){submit(retry)}.disabled(store.busy)}
                else{Button(store.detail == nil ? "Create Event":"Save Event"){save()}.disabled(!valid || store.faires==nil)}
            }
            .navigationTitle(store.detail == nil ? "Create Event":"Edit Event")
            .toolbar{ToolbarItem(placement:.cancellationAction){Button("Close"){editor=false}.disabled(store.busy||store.retry != nil)}}
            .task{if store.faires==nil{await store.loadFaires()}}
            .interactiveDismissDisabled(store.busy||store.retry != nil)
        }
    }
    private func save(){
        let event=store.detail,formatter=ISO8601DateFormatter()
        // Preserve sub-second start on an in-progress event when unchanged.
        let startString=event?.start==starts ? event!.startsAt:formatter.string(from:starts)
        let endString=event?.end==ends ? event!.endsAt:formatter.string(from:ends)
        submit(GuildEventCommand(op:event==nil ? "create":"edit",guildId:guild.id,itemId:event?.id ?? UUID().uuidString,requestId:UUID(),title:title,festivalId:festival,startsAt:startString,endsAt:endString,timezone:zone,meetingSpot:spot,revision:event?.revision))
    }
    private func command(_ op:String,event:GuildEvent,rev:Int?=nil,response:String?=nil)->GuildEventCommand{
        GuildEventCommand(op:op,guildId:guild.id,itemId:event.id,requestId:UUID(),revision:rev,response:response)
    }
    private func submit(_ command:GuildEventCommand){Task{if await store.mutate(command,owner:owner){editor=false;cancelled=false}}}
}
