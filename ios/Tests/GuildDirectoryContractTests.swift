import Foundation

private struct ContractFailure: Error { let message:String }
private func expect(_ condition:@autoclosure ()->Bool,_ message:String)throws {
    if !condition() { throw ContractFailure(message:message) }
}
private func decode<Value:Decodable>(_ type:Value.Type,_ object:[String:Any])throws->Value {
    try JSONDecoder().decode(type,from:JSONSerialization.data(withJSONObject:object))
}
private func wire(_ command:GuildDirectoryCommand)throws->[String:Any] {
    guard let value=try JSONSerialization.jsonObject(with:JSONEncoder().encode(command)) as? [String:Any] else {
        throw ContractFailure(message:"Expected command JSON object")
    }
    return value
}
@main struct GuildDirectoryContractTests {
    static func main() throws {
        let guild="11111111-1111-4111-8111-111111111111",next="22222222-2222-4222-8222-222222222222"
        let request="33333333-3333-4333-8333-333333333333",receipt=UUID()
        let card:[String:Any] = ["id":guild,"name":"Fixture Guild","tag":"FIX1","crest":"moon","emblemColor":"ocean","emblemShape":"hexagon","memberCount":12]
        let actual=try decode(GuildDirectoryCard.self,card)
        try expect(actual.id==guild && actual.tag=="FIX1" && actual.memberCount==12 && actual.membersLabel=="12 members","Exact card fields changed")
        try expect(actual.emblem==GuildEmblem(crest:.moon,color:.ocean,shape:.hexagon) && actual.description==nil,"Card exposed missing private description or wrong effective emblem")
        var malformed=card;malformed.removeValue(forKey:"emblemShape")
        do { _ = try decode(GuildDirectoryCard.self,malformed);throw ContractFailure(message:"Partial effective directory emblem accepted") } catch is DecodingError {}
        malformed=card;malformed["name"]="Bad\nName"
        do { _ = try decode(GuildDirectoryCard.self,malformed);throw ContractFailure(message:"Control character in directory name accepted") } catch is DecodingError {}
        malformed=card;malformed["memberCount"]=(-1)
        do { _ = try decode(GuildDirectoryCard.self,malformed);throw ContractFailure(message:"Negative public member count accepted") } catch is DecodingError {}
        let detailCard=card.merging(["description":"Faire travelers"],uniquingKeysWith:{_,next in next})
        let detail=try decode(GuildDirectoryDetail.self,["guild":detailCard,"joinRequestId":NSNull()])
        try expect(detail.guild.description=="Faire travelers" && detail.joinRequestId==nil,"Explicit null pending ID changed")
        let pendingDetail=try decode(GuildDirectoryDetail.self,["guild":detailCard,"joinRequestId":request])
        try expect(pendingDetail.joinRequestId==request,"Applicant's pending UUID was not read exactly")
        do { _ = try decode(GuildDirectoryDetail.self,["guild":detailCard]);throw ContractFailure(message:"Missing explicit pending field accepted") } catch is DecodingError {}
        print("PASS: strict directory card, detail and effective emblem without member/private fields")

        let second=card.merging(["id":next,"name":"Second Guild"],uniquingKeysWith:{_,next in next})
        let page=try decode(GuildDirectoryPage<GuildDirectoryCard>.self,["items":[card],"hasMore":true])
        let last=try decode(GuildDirectoryPage<GuildDirectoryCard>.self,["items":[second],"hasMore":false])
        let combined=try page.appending(last)
        try expect(page.nextCursor==guild && combined.items.map(\.id)==[guild,next] && combined.nextCursor==nil,"Cursor paging lost or duplicated card")
        do { _ = try decode(GuildDirectoryPage<GuildDirectoryCard>.self,["items":[card,card],"hasMore":false]);throw ContractFailure(message:"Duplicate page IDs accepted") } catch is DecodingError {}
        do { _ = try decode(GuildDirectoryPage<GuildDirectoryCard>.self,["items":[],"hasMore":true]);throw ContractFailure(message:"Empty page with cursor accepted") } catch is DecodingError {}
        do { _ = try page.appending(page);throw ContractFailure(message:"Non-advancing cursor accepted") } catch is DecodingError {}
        let outgoing=try decode(GuildDirectoryOutgoing.self,["joinRequestId":request,"createdAt":"2026-12-29T12:00:00.123Z","guild":card])
        let applicant=try decode(GuildDirectoryApplicant.self,["joinRequestId":request,"applicantId":next,"username":"Fixture Applicant","createdAt":"2026-12-29T12:00:00+00:00"])
        try expect(outgoing.id==request && applicant.id==request && applicant.applicantId==next && outgoing.requestedDate != nil && applicant.requestedDate != nil,"Requests page uses wrong ID/date")
        print("PASS: exact advancing UUID page cursors and request/applicant shapes")

        try expect(normalizedGuildDirectoryQuery("  RuNe%_  ")=="rune%_","Literal prefix/wildcards or whitespace normalization changed")
        try expect(normalizedGuildDirectoryQuery("  Éowyn  ")=="Éowyn","Unicode query changed before server's literal comparison")
        try expect(normalizedGuildDirectoryQuery("\n") == nil && normalizedGuildDirectoryQuery(String(repeating:"x",count:81)) == nil,"Invalid query accepted")
        let search=try wire(.init(op:.search,query:"  RuNe%_  ",after:next))
        try expect(Set(search.keys)==["op","query","after"] && search["query"] as? String=="rune%_","Search added hidden mutation or actor fields")
        for read in [GuildDirectoryOperation.myRequests,.hidden] {
            let value=try wire(.init(op:read,after:request));try expect(Set(value.keys)==["op","after"],"Paged owner read payload changed")
        }
        for read in [GuildDirectoryOperation.detail,.visibility,.pending] {
            let value=try wire(.init(op:read,guildId:guild));try expect(Set(value.keys)==["op","guildId"],"Scoped directory read payload changed")
        }
        print("PASS: literal prefix validation and read-only owner-scoped wire shapes")

        for operation in [GuildDirectoryOperation.request,.hide,.unhide] {
            let command=GuildDirectoryCommand(op:operation,guildId:guild,requestId:receipt)
            let first=try wire(command),second=try wire(command)
            try expect(Set(first.keys)==["op","guildId","requestId"] && first["requestId"] as? String==second["requestId"] as? String,"Write or retry changed original request")
        }
        for operation in [GuildDirectoryOperation.withdraw,.approve,.decline] {
            let value=try wire(.init(op:operation,guildId:guild,requestId:receipt,joinRequestId:request))
            try expect(Set(value.keys)==["op","guildId","requestId","joinRequestId"] && value["joinRequestId"] as? String==request,"Decision must carry the exact pending request UUID")
        }
        let visibility=try wire(.init(op:.setDiscoverable,guildId:guild,requestId:receipt,discoverable:false))
        try expect(Set(visibility.keys)==["op","guildId","requestId","discoverable"] && visibility["discoverable"] as? Bool==false,"Opt-out must send explicit false")
        let report=try wire(.init(op:.report,guildId:guild,requestId:receipt,reason:.spam))
        try expect(Set(report.keys)==["op","guildId","requestId","reason"] && report["reason"] as? String=="spam","Directory report added private target fields")
        let invalid:[GuildDirectoryCommand]=[.init(op:.request,guildId:guild),.init(op:.approve,guildId:guild,requestId:receipt),.init(op:.visibility,guildId:guild,requestId:receipt),.init(op:.setDiscoverable,guildId:guild,requestId:receipt),.init(op:.detail,guildId:"not-an-id"),.init(op:.search,query:"\n"),.init(op:.report,guildId:guild,requestId:receipt,reason:nil),.init(op:.request,guildId:guild,requestId:receipt,joinRequestId:request)]
        for command in invalid { do { _ = try wire(command);throw ContractFailure(message:"Invalid mixed or incomplete directory command accepted") } catch is EncodingError {} }
        print("PASS: exact mutation receipts, consent opt-out, pending UUID, report reason, strict invalid-shape guards")
    }
}
