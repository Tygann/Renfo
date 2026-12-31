import Foundation

// Wire identifiers stay independent of presentation, including the six
// established legacy crest identifiers.
enum GuildCrest: String, Codable, CaseIterable, Identifiable, Sendable {
    case oak, crown, stag, rose, moon, sun
    var id: String { rawValue }
    var title: String {
        switch self {
        case .oak: "Oak"
        case .crown: "Crown"
        case .stag: "Stag"
        case .rose: "Rose"
        case .moon: "Moon"
        case .sun: "Sun"
        }
    }
    var symbol: String {
        switch self {
        case .oak: "leaf.fill"
        case .crown: "crown.fill"
        case .stag: "shield.fill" // Stag uses the existing antler path.
        case .rose: "rosette"
        case .moon: "moon.fill"
        case .sun: "sun.max.fill"
        }
    }
    var legacyColor: GuildEmblemColor {
        switch self {
        case .oak: .forest
        case .crown: .gold
        case .stag: .russet
        case .rose: .crimson
        case .moon: .indigo
        case .sun: .amber
        }
    }
}

enum GuildEmblemColor: String, Codable, CaseIterable, Identifiable, Sendable {
    case forest, gold, russet, crimson, indigo, amber, ocean, slate
    var id: String { rawValue }
    var title: String { rawValue.capitalized }
    var rgb: UInt32 {
        switch self {
        case .forest: 0x255B39
        case .gold: 0x75520B
        case .russet: 0x754530
        case .crimson: 0x8C2F46
        case .indigo: 0x3C427D
        case .amber: 0x805116
        case .ocean: 0x155B70
        case .slate: 0x4B5563
        }
    }
}

enum GuildEmblemShape: String, Codable, CaseIterable, Identifiable, Sendable {
    case shield, circle, hexagon
    var id: String { rawValue }
    var title: String { rawValue.capitalized }
    var symbol: String {
        switch self {
        case .shield: "shield.fill"
        case .circle: "circle.fill"
        case .hexagon: "hexagon.fill"
        }
    }
}

// Effective appearance, not nullable overrides. Legacy reads synthesize
// exactly the former crest color and shield. A partial pair is malformed.
struct GuildEmblem: Equatable, Sendable {
    var crest: GuildCrest
    var color: GuildEmblemColor
    var shape: GuildEmblemShape

    init(crest: GuildCrest, color: GuildEmblemColor, shape: GuildEmblemShape) {
        self.crest = crest; self.color = color; self.shape = shape
    }

    init(legacy crest: GuildCrest) {
        self.init(crest: crest, color: crest.legacyColor, shape: .shield)
    }

    static func decode(crest: GuildCrest?, color: GuildEmblemColor?, shape: GuildEmblemShape?,
                       codingPath: [CodingKey]) throws -> GuildEmblem? {
        if color == nil && shape == nil { return crest.map { GuildEmblem(legacy:$0) } }
        guard let crest, let color, let shape else {
            throw DecodingError.dataCorrupted(.init(codingPath:codingPath, debugDescription:"Incomplete guild emblem"))
        }
        return GuildEmblem(crest:crest,color:color,shape:shape)
    }

    var accessibilityDescription: String {
        "\(crest.title) symbol, \(color.title) color, \(shape.title) shape"
    }
}

struct GuildBadgeValue: Decodable, Sendable {
    let tag: String
    let emblem: GuildEmblem

    init(tag: String, emblem: GuildEmblem) {
        self.tag = tag; self.emblem = emblem
    }

    enum CodingKeys: String, CodingKey { case tag, crest, emblemColor, emblemShape }
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy:CodingKeys.self)
        let decodedTag = try c.decode(String.self,forKey:.tag)
        tag = decodedTag
        let crest = try c.decode(GuildCrest.self,forKey:.crest)
        let color = try c.decodeIfPresent(GuildEmblemColor.self,forKey:.emblemColor)
        let shape = try c.decodeIfPresent(GuildEmblemShape.self,forKey:.emblemShape)
        guard validGuildTag(decodedTag), let emblem = try GuildEmblem.decode(crest:crest,color:color,shape:shape,codingPath:decoder.codingPath) else {
            throw DecodingError.dataCorrupted(.init(codingPath:decoder.codingPath,debugDescription:"Invalid guild badge"))
        }
        self.emblem = emblem
    }

    var accessibilityDescription: String { "Guild tag \(tag), \(emblem.accessibilityDescription)" }
}

func validGuildTag(_ text: String) -> Bool {
    guard (3...6).contains(text.utf8.count), let first=text.utf8.first else { return false }
    func letter(_ value: UInt8) -> Bool { (65...90).contains(value) || (97...122).contains(value) }
    return letter(first) && text.utf8.allSatisfy { letter($0) || (48...57).contains($0) }
}

// Scope every advisory availability result to the signed-in owner, editor,
// and exact normalized input. The final mutation remains authoritative.
struct GuildTagCheckKey: Hashable, Sendable {
    let owner: String
    let guildID: String?
    let tag: String

    static func make(owner: String?, guildID: String?, input: String, currentTag: String?) -> Self? {
        guard let owner, validGuildTag(input) else { return nil }
        let canonical = input.uppercased()
        guard canonical != currentTag else { return nil }
        return Self(owner: owner, guildID: guildID, tag: canonical)
    }
}

struct GuildSummary: Decodable, Identifiable, Sendable {
    let id: String
    let name: String
    let description: String
    var role: String?
    var expiresAt: String?
    var tag: String?
    var tagChangedAt: String?
    let emblem: GuildEmblem?

    enum CodingKeys: String, CodingKey {
        case id, name, description, role, expiresAt, tag, tagChangedAt, crest, emblemColor, emblemShape
    }
    init(from decoder: Decoder) throws {
        let c = try decoder.container(keyedBy:CodingKeys.self)
        id = try c.decode(String.self,forKey:.id)
        name = try c.decode(String.self,forKey:.name)
        description = try c.decode(String.self,forKey:.description)
        role = try c.decodeIfPresent(String.self,forKey:.role)
        expiresAt = try c.decodeIfPresent(String.self,forKey:.expiresAt)
        let decodedTag = try c.decodeIfPresent(String.self,forKey:.tag)
        tag = decodedTag
        tagChangedAt = try c.decodeIfPresent(String.self,forKey:.tagChangedAt)
        let crest = try c.decodeIfPresent(GuildCrest.self,forKey:.crest)
        let color = try c.decodeIfPresent(GuildEmblemColor.self,forKey:.emblemColor)
        let shape = try c.decodeIfPresent(GuildEmblemShape.self,forKey:.emblemShape)
        let decoded = try GuildEmblem.decode(crest:crest,color:color,shape:shape,codingPath:decoder.codingPath)
        if let decodedTag, validGuildTag(decodedTag) {
            emblem = decoded
        } else {
            // Untagged guilds show the generic shield, never private or
            // malformed emblem values.
            guard color == nil && shape == nil else {
                throw DecodingError.dataCorrupted(.init(codingPath:decoder.codingPath,debugDescription:"Unclaimed guild has an emblem"))
            }
            emblem = nil
        }
    }

    var identityBadge: GuildBadgeValue? {
        guard let tag, validGuildTag(tag), let emblem else { return nil }
        return GuildBadgeValue(tag:tag,emblem:emblem)
    }
}

// A unified edit carries the exact opened snapshot, not an optimistic
// replacement captured just before Save. A metadata-only edit omits identity.
struct GuildEditIdentity: Encodable, Equatable, Sendable {
    let tag: String
    let emblem: GuildEmblem
    let expectedTag: String?
    let expectedEmblem: GuildEmblem?

    enum CodingKeys: String, CodingKey {
        case tag, crest, emblemColor, emblemShape, expectedTag, expectedCrest, expectedEmblemColor, expectedEmblemShape
    }
    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy:CodingKeys.self)
        guard validGuildTag(tag), (expectedTag == nil) == (expectedEmblem == nil) else {
            throw EncodingError.invalidValue(tag,.init(codingPath:encoder.codingPath,debugDescription:"Invalid exact Guild identity snapshot"))
        }
        try c.encode(tag,forKey:.tag)
        try c.encode(emblem.crest,forKey:.crest)
        try c.encode(emblem.color,forKey:.emblemColor)
        try c.encode(emblem.shape,forKey:.emblemShape)
        if let expectedTag, let expectedEmblem {
            try c.encode(expectedTag,forKey:.expectedTag)
            try c.encode(expectedEmblem.crest,forKey:.expectedCrest)
            try c.encode(expectedEmblem.color,forKey:.expectedEmblemColor)
            try c.encode(expectedEmblem.shape,forKey:.expectedEmblemShape)
        } else { try c.encodeNil(forKey:.expectedTag) }
    }
}

struct GuildEditSnapshot: Equatable, Sendable {
    let id: String
    let name: String
    let description: String
    let role: String
    let tag: String?
    let emblem: GuildEmblem?

    init?(_ guild: GuildSummary) {
        guard let role=guild.role, ["owner","admin"].contains(role) else { return nil }
        id=guild.id; name=guild.name; description=guild.description; self.role=role; tag=guild.tag; emblem=guild.emblem
    }
    var initialEmblem: GuildEmblem { emblem ?? GuildEmblem(legacy:.oak) }
    func identityChanged(tag input: String, emblem next: GuildEmblem) -> Bool {
        input.uppercased() != (tag ?? "") || next != initialEmblem
    }
    func permits(_ guild: GuildSummary) -> Bool {
        id == guild.id && (guild.role == role || (role == "admin" && guild.role == "owner"))
    }
    func matches(_ guild: GuildSummary) -> Bool {
        permits(guild) && name == guild.name && description == guild.description &&
            (role != "owner" || (tag == guild.tag && emblem == guild.emblem))
    }
    private func proposal(name input: String, description details: String, tag nextTag: String, emblem nextEmblem: GuildEmblem) -> (String,String,GuildEditIdentity?)? {
        let cleanName=input.trimmingCharacters(in:.whitespacesAndNewlines)
        let cleanDescription=details.trimmingCharacters(in:.whitespacesAndNewlines)
        guard !cleanName.isEmpty, input.count <= 80, details.count <= 500,
              !input.contains(where:{$0.isNewline}), !details.contains(where:{$0.isNewline}) else { return nil }
        let changedIdentity=identityChanged(tag:nextTag,emblem:nextEmblem)
        guard cleanName != name || cleanDescription != description || changedIdentity else { return nil }
        var identity: GuildEditIdentity?
        if changedIdentity {
            guard role == "owner", validGuildTag(nextTag), (tag == nil) == (emblem == nil) else { return nil }
            identity=GuildEditIdentity(tag:nextTag.uppercased(),emblem:nextEmblem,expectedTag:tag,expectedEmblem:emblem)
        }
        return (cleanName,cleanDescription,identity)
    }
    func canSave(name: String, description: String, tag: String, emblem: GuildEmblem) -> Bool {
        proposal(name:name,description:description,tag:tag,emblem:emblem) != nil
    }
    func command(name: String, description: String, tag: String, emblem: GuildEmblem, requestID: UUID) -> GuildCommand? {
        guard let (proposedName,proposedDescription,identity)=proposal(name:name,description:description,tag:tag,emblem:emblem) else { return nil }
        return GuildCommand(op:"edit_guild_details",guildId:id,requestId:requestID,name:proposedName,description:proposedDescription,
            expectedName:self.name,expectedDescription:self.description,identity:identity)
    }
}

// Presentation-only mirror of the title wire bounds. The service remains authoritative
// for moderation and authorization; do not truncate or silently replace invalid input.
enum GuildMemberTitle {
    static func normalized(_ value: String) -> String? {
        let spaces = CharacterSet(charactersIn: "\u{20}\u{A0}\u{1680}\u{2000}\u{2001}\u{2002}\u{2003}\u{2004}\u{2005}\u{2006}\u{2007}\u{2008}\u{2009}\u{200A}\u{202F}\u{205F}\u{3000}")
        let result = value.trimmingCharacters(in: spaces)
        return result.isEmpty ? nil : result
    }
    static func valid(_ input: String) -> Bool {
        guard !input.unicodeScalars.contains(where: {
            switch $0.properties.generalCategory {
            case .control, .format, .surrogate, .lineSeparator, .paragraphSeparator: true
            default: false
            }
        }) else { return false }
        return (normalized(input)?.unicodeScalars.count ?? 0) <= 24
    }
}

// Keep old read and mutation payloads identical. Explicit aliases encode
// nullable snapshots as JSON null, not an omitted field.
struct GuildCommand: Encodable, Sendable {
    let op: String
    var guildId: String? = nil
    var targetId: String? = nil
    var requestId: UUID? = nil
    var name: String? = nil
    var description: String? = nil
    var token: String? = nil
    var after: String? = nil
    var tag: String? = nil
    var crest: GuildCrest? = nil
    var visible: Bool? = nil
    var expectedTag: String? = nil
    var emblemColor: GuildEmblemColor? = nil
    var emblemShape: GuildEmblemShape? = nil
    var expectedName: String? = nil
    var expectedDescription: String? = nil
    var identity: GuildEditIdentity? = nil
    var title: String? = nil
    var expectedTitle: String? = nil

    var updatesEmblem: Bool { op == "create_with_emblem" || op == "set_identity_with_emblem" }
    var updatesIdentity: Bool { op == "set_identity_with_emblem" }
    // A generic landing refresh must not discard an ambiguous mutation receipt.
    var requiresExactReceiptRecovery: Bool {
        ["create","create_with_emblem","accept_link","invite","create_link","set_identity","set_identity_with_emblem","edit_guild_details","set_primary","set_badge_visibility","set_member_title"].contains(op)
    }

    enum CodingKeys: String, CodingKey {
        case op, guildId, targetId, requestId, name, description, token, after, tag, crest, visible, expectedTag, emblemColor, emblemShape, expectedName, expectedDescription, identity, title, expectedTitle
    }
    func encode(to encoder: Encoder) throws {
        var c = encoder.container(keyedBy:CodingKeys.self)
        if updatesEmblem {
            guard crest != nil, emblemColor != nil, emblemShape != nil else {
                throw EncodingError.invalidValue(op,.init(codingPath:encoder.codingPath,debugDescription:"Missing explicit emblem selection"))
            }
        } else if emblemColor != nil || emblemShape != nil {
            throw EncodingError.invalidValue(op,.init(codingPath:encoder.codingPath,debugDescription:"Emblem requires an explicit operation"))
        }
        if op == "edit_guild_details" {
            guard expectedName != nil, expectedDescription != nil, guildId != nil, requestId != nil, name != nil, description != nil,
                  tag == nil, crest == nil, expectedTag == nil, targetId == nil, token == nil, after == nil, visible == nil else {
                throw EncodingError.invalidValue(op,.init(codingPath:encoder.codingPath,debugDescription:"Missing or mixed unified edit snapshot"))
            }
            try c.encode(expectedName,forKey:.expectedName)
            try c.encode(expectedDescription,forKey:.expectedDescription)
            try c.encodeIfPresent(identity,forKey:.identity)
        } else if expectedName != nil || expectedDescription != nil || identity != nil {
            throw EncodingError.invalidValue(op,.init(codingPath:encoder.codingPath,debugDescription:"Unified edit snapshot requires explicit operation"))
        }
        if op == "set_member_title" {
            guard guildId != nil, targetId != nil, requestId != nil,
                  name == nil, description == nil, token == nil, after == nil, tag == nil,
                  crest == nil, visible == nil, expectedTag == nil,
                  title.map({ GuildMemberTitle.valid($0) && GuildMemberTitle.normalized($0) == $0 }) ?? true,
                  expectedTitle.map({ GuildMemberTitle.valid($0) && GuildMemberTitle.normalized($0) == $0 }) ?? true else {
                throw EncodingError.invalidValue(op,.init(codingPath:encoder.codingPath,debugDescription:"Invalid or mixed member title snapshot"))
            }
            if let title { try c.encode(title,forKey:.title) } else { try c.encodeNil(forKey:.title) }
            if let expectedTitle { try c.encode(expectedTitle,forKey:.expectedTitle) } else { try c.encodeNil(forKey:.expectedTitle) }
        } else if title != nil || expectedTitle != nil {
            throw EncodingError.invalidValue(op,.init(codingPath:encoder.codingPath,debugDescription:"Title requires explicit operation"))
        }
        try c.encode(op,forKey:.op)
        try c.encodeIfPresent(guildId,forKey:.guildId)
        try c.encodeIfPresent(targetId,forKey:.targetId)
        try c.encodeIfPresent(requestId,forKey:.requestId)
        try c.encodeIfPresent(name,forKey:.name)
        try c.encodeIfPresent(description,forKey:.description)
        try c.encodeIfPresent(token,forKey:.token)
        try c.encodeIfPresent(after,forKey:.after)
        try c.encodeIfPresent(tag,forKey:.tag)
        try c.encodeIfPresent(crest,forKey:.crest)
        try c.encodeIfPresent(visible,forKey:.visible)
        if updatesIdentity {
            if let expectedTag { try c.encode(expectedTag,forKey:.expectedTag) }
            else { try c.encodeNil(forKey:.expectedTag) }
        } else { try c.encodeIfPresent(expectedTag,forKey:.expectedTag) }
        try c.encodeIfPresent(emblemColor,forKey:.emblemColor)
        try c.encodeIfPresent(emblemShape,forKey:.emblemShape)
    }
}
