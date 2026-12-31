import Foundation

// The authenticated directory returns only the opt-in card fields. Keep this
// model distinct from a private member GuildSummary so no detail/feed/member
// route can be opened from a public-to-signed-in directory card.
struct GuildDirectoryCard: Decodable, Identifiable, Equatable, Sendable {
    let id: String
    let name: String
    let tag: String
    let emblem: GuildEmblem
    let memberCount: Int
    let description: String?
    enum CodingKeys: String, CodingKey { case id,name,tag,crest,emblemColor,emblemShape,memberCount,description }
    init(from decoder: Decoder) throws {
        let c=try decoder.container(keyedBy:CodingKeys.self)
        id=try c.decode(String.self,forKey:.id); name=try c.decode(String.self,forKey:.name)
        tag=try c.decode(String.self,forKey:.tag); memberCount=try c.decode(Int.self,forKey:.memberCount)
        description=try c.decodeIfPresent(String.self,forKey:.description)
        let crest=try c.decode(GuildCrest.self,forKey:.crest)
        // Directory responses always carry both effective visual values. An
        // incomplete or malformed response must not invent an identity.
        let color=try c.decode(GuildEmblemColor.self,forKey:.emblemColor)
        let shape=try c.decode(GuildEmblemShape.self,forKey:.emblemShape)
        guard UUID(uuidString:id) != nil, validDirectoryText(name,limit:80,required:true),
              validGuildTag(tag), memberCount >= 0, description.map({validDirectoryText($0,limit:500)}) ?? true else {
            throw DecodingError.dataCorrupted(.init(codingPath:decoder.codingPath,debugDescription:"Invalid Guild directory card"))
        }
        emblem=GuildEmblem(crest:crest,color:color,shape:shape)
    }
    var membersLabel: String { memberCount == 1 ? "1 member" : "\(memberCount) members" }
}
struct GuildDirectoryDetail: Decodable, Sendable {
    let guild: GuildDirectoryCard
    let joinRequestId: String?
    enum CodingKeys: String, CodingKey { case guild,joinRequestId }
    init(from decoder: Decoder) throws {
        let c=try decoder.container(keyedBy:CodingKeys.self)
        guild=try c.decode(GuildDirectoryCard.self,forKey:.guild)
        joinRequestId=try c.decodeIfPresent(String.self,forKey:.joinRequestId)
        guard guild.description != nil, c.contains(.joinRequestId),
              joinRequestId == nil || UUID(uuidString:joinRequestId ?? "") != nil else {
            throw DecodingError.dataCorrupted(.init(codingPath:decoder.codingPath,debugDescription:"Invalid Guild directory detail"))
        }
    }
}
struct GuildDirectoryPage<Item: Decodable & Identifiable & Sendable>: Decodable, Sendable where Item.ID == String {
    var items: [Item]
    let hasMore: Bool
    enum CodingKeys: String, CodingKey { case items,hasMore }
    init(from decoder: Decoder) throws {
        let c=try decoder.container(keyedBy:CodingKeys.self)
        items=try c.decode([Item].self,forKey:.items);hasMore=try c.decode(Bool.self,forKey:.hasMore)
        guard items.count <= 20, Set(items.map{$0.id.lowercased()}).count == items.count,
              !hasMore || !items.isEmpty else {
            throw DecodingError.dataCorrupted(.init(codingPath:decoder.codingPath,debugDescription:"Invalid directory page"))
        }
    }
    private init(items:[Item],hasMore:Bool) { self.items=items;self.hasMore=hasMore }
    var nextCursor: String? { hasMore ? items.last?.id : nil }
    func appending(_ next: Self) throws -> Self {
        guard let cursor=nextCursor,next.items.allSatisfy({$0.id.lowercased()>cursor.lowercased()}) else {
            throw DecodingError.dataCorrupted(.init(codingPath:[],debugDescription:"Directory cursor did not advance"))
        }
        let existing=Set(items.map{$0.id.lowercased()})
        return Self(items:items+next.items.filter{!existing.contains($0.id.lowercased())},hasMore:next.hasMore)
    }
}
struct GuildDirectoryOutgoing: Decodable, Identifiable, Sendable {
    let joinRequestId: String
    let createdAt: String
    let guild: GuildDirectoryCard
    var id: String { joinRequestId }
    var requestedDate: Date? { guildDirectoryDate(createdAt) }
    enum CodingKeys: String, CodingKey { case joinRequestId,createdAt,guild }
    init(from decoder: Decoder) throws {
        let c=try decoder.container(keyedBy:CodingKeys.self)
        joinRequestId=try c.decode(String.self,forKey:.joinRequestId)
        createdAt=try c.decode(String.self,forKey:.createdAt);guild=try c.decode(GuildDirectoryCard.self,forKey:.guild)
        guard UUID(uuidString:joinRequestId) != nil,guildDirectoryDate(createdAt) != nil else { throw DecodingError.dataCorrupted(.init(codingPath:decoder.codingPath,debugDescription:"Invalid join request ID")) }
    }
}
struct GuildDirectoryApplicant: Decodable, Identifiable, Sendable {
    let joinRequestId: String
    let applicantId: String
    let username: String
    let createdAt: String
    var id: String { joinRequestId }
    var requestedDate: Date? { guildDirectoryDate(createdAt) }
    enum CodingKeys: String, CodingKey { case joinRequestId,applicantId,username,createdAt }
    init(from decoder: Decoder) throws {
        let c=try decoder.container(keyedBy:CodingKeys.self)
        joinRequestId=try c.decode(String.self,forKey:.joinRequestId);applicantId=try c.decode(String.self,forKey:.applicantId)
        username=try c.decode(String.self,forKey:.username);createdAt=try c.decode(String.self,forKey:.createdAt)
        guard UUID(uuidString:joinRequestId) != nil,UUID(uuidString:applicantId) != nil,validDirectoryText(username,limit:100,required:true),
              !username.contains("@"),guildDirectoryDate(createdAt) != nil else { throw DecodingError.dataCorrupted(.init(codingPath:decoder.codingPath,debugDescription:"Invalid Guild applicant")) }
    }
}
struct GuildDirectoryVisibility: Decodable, Sendable { let discoverable: Bool }
struct GuildDirectoryAck: Decodable, Sendable { let ok: Bool;let guildId: String }

enum GuildDirectoryOperation: String, Encodable, Hashable, Sendable {
    case search,detail,visibility,myRequests="my_requests",hidden,pending
    case setDiscoverable="set_discoverable",request,withdraw,approve,decline,hide,unhide,report
    var isWrite: Bool { ![.search,.detail,.visibility,.myRequests,.hidden,.pending].contains(self) }
    var isManagerWrite: Bool { [.setDiscoverable,.approve,.decline].contains(self) }
}
enum GuildDirectoryReportReason: String, CaseIterable, Identifiable, Encodable, Hashable, Sendable {
    case harassment,objectionable,spam,other
    var id: Self { self }
    var title: String {
        switch self { case .harassment:"Harassment";case .objectionable:"Objectionable content";case .spam:"Spam";case .other:"Other" }
    }
}
struct GuildDirectoryCommand: Encodable, Equatable, Sendable {
    let op: GuildDirectoryOperation
    var guildId: String? = nil
    var requestId: UUID? = nil
    var query: String? = nil
    var after: String? = nil
    var discoverable: Bool? = nil
    var joinRequestId: String? = nil
    var reason: GuildDirectoryReportReason? = nil
    enum CodingKeys: String, CodingKey { case op,guildId,requestId,query,after,discoverable,joinRequestId,reason }
    func encode(to encoder: Encoder) throws {
        let needsGuild = ![.search,.myRequests,.hidden].contains(op)
        let page = [.search,.myRequests,.hidden,.pending].contains(op)
        let needsRequest = [.withdraw,.approve,.decline].contains(op)
        guard (guildId != nil) == needsGuild, guildId.map({UUID(uuidString:$0) != nil}) ?? true,
              (requestId != nil) == op.isWrite, after == nil || (page && UUID(uuidString:after ?? "") != nil),
              query == nil || (op == .search && normalizedGuildDirectoryQuery(query ?? "") != nil),
              (discoverable != nil) == (op == .setDiscoverable),
              (joinRequestId != nil) == needsRequest, joinRequestId.map({UUID(uuidString:$0) != nil}) ?? true,
              (reason != nil) == (op == .report) else {
            throw EncodingError.invalidValue(op,.init(codingPath:encoder.codingPath,debugDescription:"Invalid Guild directory command"))
        }
        var c=encoder.container(keyedBy:CodingKeys.self)
        try c.encode(op,forKey:.op)
        try c.encodeIfPresent(guildId,forKey:.guildId);try c.encodeIfPresent(requestId,forKey:.requestId)
        try c.encodeIfPresent(query.flatMap{normalizedGuildDirectoryQuery($0)},forKey:.query)
        try c.encodeIfPresent(after,forKey:.after);try c.encodeIfPresent(discoverable,forKey:.discoverable)
        try c.encodeIfPresent(joinRequestId,forKey:.joinRequestId);try c.encodeIfPresent(reason,forKey:.reason)
    }
}

// Literal prefix, not wildcard syntax. Normalize once for task identity and
// payload, skip invalid input instead of spending the existing shared quota.
func normalizedGuildDirectoryQuery(_ input:String) -> String? {
    guard input.utf16.count<=80,!input.unicodeScalars.contains(where:{$0.value<32 || $0.value==127}) else { return nil }
    let trimmed=input.trimmingCharacters(in:.whitespacesAndNewlines)
    // ASCII case variants are identical on the route; retain Unicode input
    // literally for the server’s own case-insensitive comparison.
    let normalized=trimmed.unicodeScalars.allSatisfy{$0.value<128} ? trimmed.lowercased() : trimmed
    guard normalized.utf16.count<=80 else { return nil }
    return normalized
}

private func guildDirectoryDate(_ value:String) -> Date? {
    let formatter=ISO8601DateFormatter()
    formatter.formatOptions=[.withInternetDateTime,.withFractionalSeconds]
    if let date=formatter.date(from:value) { return date }
    formatter.formatOptions=[.withInternetDateTime]
    return formatter.date(from:value)
}

private func validDirectoryText(_ text:String,limit:Int,required:Bool=false)->Bool {
    text.utf16.count<=limit && (!required || !text.trimmingCharacters(in:.whitespacesAndNewlines).isEmpty) &&
        !text.unicodeScalars.contains(where:{$0.value<32 || $0.value==127})
}
