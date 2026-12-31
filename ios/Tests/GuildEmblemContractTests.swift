import Foundation

private struct EmblemContractFailure: Error { let message: String }

private func expect(_ condition: @autoclosure () -> Bool, _ message:String) throws {
    if !condition() { throw EmblemContractFailure(message:message) }
}

private func object(_ value: GuildCommand) throws -> [String:Any] {
    let data = try JSONEncoder().encode(value)
    guard let result = try JSONSerialization.jsonObject(with:data) as? [String:Any] else {
        throw EmblemContractFailure(message:"not a JSON object")
    }
    return result
}

private func badge(_ value:[String:Any]) throws -> GuildBadgeValue {
    try JSONDecoder().decode(GuildBadgeValue.self,from:JSONSerialization.data(withJSONObject:value))
}

private func guild(_ value:[String:Any]) throws -> GuildSummary {
    let base:[String:Any] = ["id":"fixture","name":"Fixture Guild","description":"","role":"owner"]
    let fields = base.merging(value) { _,next in next }
    return try JSONDecoder().decode(GuildSummary.self,from:JSONSerialization.data(withJSONObject:fields))
}

@main struct GuildEmblemContractTests {
    static func main() throws {
        let legacy:[GuildCrest:GuildEmblemColor] = [.oak:.forest,.crown:.gold,.stag:.russet,.rose:.crimson,.moon:.indigo,.sun:.amber]
        for (crest,color) in legacy {
            let actual = try badge(["tag":"FIX1","crest":crest.rawValue])
            try expect(actual.emblem == GuildEmblem(crest:crest,color:color,shape:.shield),"Legacy crest fallback changed")
            let claimed = try guild(["tag":"FIX1","crest":crest.rawValue])
            try expect(claimed.identityBadge?.emblem == actual.emblem,"Guild and profile fallback diverge")
        }
        let unclaimed = try guild(["crest":"oak"])
        try expect(unclaimed.identityBadge == nil && unclaimed.emblem == nil,"Unclaimed guild exposes an emblem")
        print("PASS: all six legacy colors/shields and generic unclaimed guild")

        var combinations=0
        for crest in GuildCrest.allCases {
            for color in GuildEmblemColor.allCases {
                for shape in GuildEmblemShape.allCases {
                    let wire = ["tag":"FIX1","crest":crest.rawValue,"emblemColor":color.rawValue,"emblemShape":shape.rawValue]
                    let read = try badge(wire)
                    let summary = try guild(wire)
                    let expected = GuildEmblem(crest:crest,color:color,shape:shape)
                    try expect(read.emblem == expected && summary.identityBadge?.emblem == expected,"Independent emblem read changed selections")
                    let request = try object(GuildCommand(op:"create_with_emblem",requestId:UUID(),name:"Fixture",description:"",tag:"FIX1",
                        crest:crest,emblemColor:color,emblemShape:shape))
                    try expect(request["op"] as? String == "create_with_emblem" && request["crest"] as? String == crest.rawValue &&
                        request["emblemColor"] as? String == color.rawValue && request["emblemShape"] as? String == shape.rawValue,
                        "Explicit write changed selections")
                    combinations += 1
                }
            }
        }
        try expect(combinations == 144,"Palette/shape/symbol contract incomplete")
        print("PASS: all 144 independent combinations round-trip through actual model and alias encoder")

        let partials:[[String:Any]] = [
            ["tag":"FIX1","crest":"oak","emblemColor":"ocean"],
            ["tag":"FIX1","crest":"oak","emblemShape":"circle"],
            ["tag":"FIX1","crest":"oak","emblemColor":"unknown","emblemShape":"circle"],
            ["tag":"FIX1","crest":"oak","emblemColor":"ocean","emblemShape":"unknown"],
            ["tag":"FIX1","crest":"unknown","emblemColor":"ocean","emblemShape":"circle"],
        ]
        for partial in partials {
            do { _ = try badge(partial); throw EmblemContractFailure(message:"Malformed badge accepted") }
            catch is DecodingError {}
            do { _ = try guild(partial); throw EmblemContractFailure(message:"Malformed guild accepted") }
            catch is DecodingError {}
        }
        print("PASS: partial/unknown emblem values fail closed on both read models")

        let titleKey=UUID()
        let title=GuildCommand(op:"set_member_title",guildId:"fixture",targetId:"member",requestId:titleKey,title:"King’s Hand",expectedTitle:nil)
        let titleWire=try object(title)
        try expect(Set(titleWire.keys)==["op","guildId","targetId","requestId","title","expectedTitle"] &&
            titleWire["title"] as? String == "King’s Hand" && titleWire["expectedTitle"] is NSNull &&
            title.requiresExactReceiptRecovery,"Member title command requires exact scoped receipt and explicit null expectation")
        let titleRetry=try object(title)
        try expect(NSDictionary(dictionary:titleWire).isEqual(to:titleRetry),"Title retry must preserve the exact request and snapshot")
        let clearTitle=try object(GuildCommand(op:"set_member_title",guildId:"fixture",targetId:"member",requestId:UUID(),title:nil,expectedTitle:"King’s Hand"))
        try expect(clearTitle["title"] is NSNull && clearTitle["expectedTitle"] as? String == "King’s Hand","Clearing requires explicit null value")
        try expect(GuildMemberTitle.normalized("  Ranger\u{A0}")=="Ranger" && GuildMemberTitle.normalized(" \u{A0}")==nil,"Trim only Unicode spaces; blank clears")
        try expect(GuildMemberTitle.valid(String(repeating:"🛡",count:24)) && !GuildMemberTitle.valid(String(repeating:"🛡",count:25)) &&
            !GuildMemberTitle.valid("A\nB") && !GuildMemberTitle.valid("A\u{200B}B"),"Title limits count scalars and reject formatting/control")
        do {
            _=try object(GuildCommand(op:"set_member_title",guildId:"fixture",targetId:"member",requestId:UUID(),title:"  invalid  "))
            throw EmblemContractFailure(message:"Title wire encoder accepted noncanonical input")
        } catch is EncodingError {}
        print("PASS: title explicit nulls, exact retry, scalar bounds and canonical validation")

        let key=UUID()
        let claim=GuildCommand(op:"set_identity_with_emblem",guildId:"fixture",requestId:key,tag:"NEW1",crest:.moon,
            expectedTag:nil,emblemColor:.ocean,emblemShape:.hexagon)
        let first=try object(claim), retry=try object(claim)
        try expect(first["expectedTag"] is NSNull && first["op"] as? String=="set_identity_with_emblem","Unclaimed alias lacks JSON null expectation")
        let firstBytes=try JSONSerialization.data(withJSONObject:first,options:.sortedKeys)
        let retryBytes=try JSONSerialization.data(withJSONObject:retry,options:.sortedKeys)
        try expect(firstBytes==retryBytes,"Retry changed receipt, tag or emblem selection")
        let claimed=try object(GuildCommand(op:"set_identity_with_emblem",guildId:"fixture",requestId:key,tag:"FIX2",crest:.oak,expectedTag:"FIX1",emblemColor:.slate,emblemShape:.circle))
        try expect(claimed["expectedTag"] as? String=="FIX1","Claimed rename lost expected tag")
        let tagKey=GuildTagCheckKey.make(owner:"fixture-owner",guildID:nil,input:"mix1",currentTag:nil)
        try expect(tagKey?.tag=="MIX1","Availability requires normalized valid tag")
        try expect(tagKey == GuildTagCheckKey.make(owner:"fixture-owner",guildID:nil,input:"MIX1",currentTag:nil),"Case-only change must dedupe")
        try expect(GuildTagCheckKey.make(owner:"fixture-owner",guildID:"guild",input:"mix1",currentTag:"MIX1")==nil,"Unchanged current tag must skip")
        try expect(GuildTagCheckKey.make(owner:"fixture-owner",guildID:nil,input:"AB",currentTag:nil)==nil,"Invalid tag must skip")
        try expect(GuildTagCheckKey.make(owner:nil,guildID:nil,input:"MIX1",currentTag:nil)==nil,"Signed out tag must skip")
        try expect(tagKey != GuildTagCheckKey.make(owner:"other",guildID:nil,input:"MIX1",currentTag:nil),"Owner scopes must differ")
        try expect(tagKey != GuildTagCheckKey.make(owner:"fixture-owner",guildID:"guild",input:"MIX1",currentTag:nil),"Editor scopes must differ")
        let availability=try object(GuildCommand(op:"tag_availability",tag:"MIX1"))
        try expect(Set(availability.keys)==["op","tag"],"Advisory tag request must never include a receipt or mutation fields")
        let list=try object(GuildCommand(op:"list"))
        try expect(Set(list.keys)==["op"],"Ordinary read added write fields")
        let visibility=try object(GuildCommand(op:"set_badge_visibility",guildId:"fixture",requestId:key,visible:false))
        try expect(Set(visibility.keys)==["op","guildId","requestId","visible"],"Badge consent wire contract changed")
        do {
            _ = try object(GuildCommand(op:"create",requestId:key,crest:.oak,emblemColor:.forest,emblemShape:.shield))
            throw EmblemContractFailure(message:"Legacy write accepted emblem overrides")
        } catch is EncodingError {}
        do {
            _ = try object(GuildCommand(op:"create_with_emblem",requestId:key,crest:.oak,emblemColor:.forest))
            throw EmblemContractFailure(message:"Partial alias write accepted")
        } catch is EncodingError {}
        print("PASS: explicit aliases, null/claimed expected tag, immutable same-receipt retry, legacy write guard")

        // The unified editor's exact immutable readback is distinct from the
        // independently verified legacy aliases and from advisory tag checks.
        let owner=try guild(["id":"fixture","name":"Original Name","description":"Original description","role":"owner","tag":"FIX1","crest":"oak"])
        guard let snapshot=GuildEditSnapshot(owner) else { throw EmblemContractFailure(message:"Owner snapshot unavailable") }
        try expect(snapshot.initialEmblem==GuildEmblem(legacy:.oak),"Expected visual values include effective legacy fallbacks")
        try expect(!snapshot.canSave(name:"Original Name",description:"Original description",tag:"fix1",emblem:snapshot.initialEmblem),"No-op edit enabled")
        let proposedEmblem=GuildEmblem(crest:.moon,color:.ocean,shape:.hexagon)
        guard let unified=snapshot.command(name:" Renamed ",description:" New notes ",tag:"new1",emblem:proposedEmblem,requestID:key) else {
            throw EmblemContractFailure(message:"Owner combined edit unavailable")
        }
        let wire=try object(unified)
        try expect(Set(wire.keys)==["op","guildId","requestId","name","description","expectedName","expectedDescription","identity"],"Unified edit added legacy or unrelated fields")
        try expect(wire["op"] as? String=="edit_guild_details" && wire["name"] as? String=="Renamed" && wire["description"] as? String=="New notes" && wire["expectedName"] as? String=="Original Name" && wire["expectedDescription"] as? String=="Original description","Unified metadata wire mismatch")
        let nested=wire["identity"] as? [String:Any]
        try expect(nested?["tag"] as? String=="NEW1" && nested?["crest"] as? String=="moon" && nested?["emblemColor"] as? String=="ocean" && nested?["emblemShape"] as? String=="hexagon","Unified proposed identity changed")
        try expect(nested?["expectedTag"] as? String=="FIX1" && nested?["expectedCrest"] as? String=="oak" && nested?["expectedEmblemColor"] as? String=="forest" && nested?["expectedEmblemShape"] as? String=="shield","Unified exact expected effective visual fields changed")
        let replay=try object(unified)
        let wireBytes=try JSONSerialization.data(withJSONObject:wire,options:.sortedKeys)
        let replayBytes=try JSONSerialization.data(withJSONObject:replay,options:.sortedKeys)
        try expect(wireBytes==replayBytes,"Unified retry changed original receipt or snapshot")
        guard let metadata=snapshot.command(name:"Renamed",description:"",tag:"FIX1",emblem:snapshot.initialEmblem,requestID:key) else { throw EmblemContractFailure(message:"Metadata-only owner update unavailable") }
        let metaWire=try object(metadata)
        try expect(metaWire["identity"]==nil && metaWire["description"] as? String=="","Metadata-only owner saves explicit blank description without legacy override")
        let admin=try guild(["name":"Original Name","description":"Original description","role":"admin","tag":"FIX1","crest":"oak"])
        let member=try guild(["role":"member"])
        guard let adminSnapshot=GuildEditSnapshot(admin) else { throw EmblemContractFailure(message:"Admin snapshot unavailable") }
        try expect(GuildEditSnapshot(member)==nil && !snapshot.permits(admin),"Member/changed owner can retain privileged editor")
        try expect(adminSnapshot.permits(owner),"Admin promoted to owner should retain the already-authorized metadata draft without gaining identity controls")
        try expect(adminSnapshot.command(name:"Admin name",description:"",tag:"NEW1",emblem:proposedEmblem,requestID:key)==nil,"Admin may encode identity")
        guard let adminWrite=adminSnapshot.command(name:"Admin name",description:"",tag:"FIX1",emblem:adminSnapshot.initialEmblem,requestID:key) else { throw EmblemContractFailure(message:"Admin metadata unavailable") }
        let adminWire=try object(adminWrite)
        try expect(adminWire["identity"]==nil,"Admin metadata adds identity")
        let unclaimedGuild=try guild(["name":"Unclaimed","role":"owner"])
        guard let unclaimedSnapshot=GuildEditSnapshot(unclaimedGuild),
              let unclaimedMetadata=unclaimedSnapshot.command(name:"Renamed",description:"",tag:"",emblem:unclaimedSnapshot.initialEmblem,requestID:key),
              let unclaimedClaim=unclaimedSnapshot.command(name:"Unclaimed",description:"",tag:"CLAM",emblem:proposedEmblem,requestID:key) else { throw EmblemContractFailure(message:"Unclaimed metadata/claim unavailable") }
        let unclaimedMetaWire=try object(unclaimedMetadata)
        let unclaimedClaimWire=try object(unclaimedClaim)
        let unclaimedIdentity=unclaimedClaimWire["identity"] as? [String:Any]
        try expect(unclaimedMetaWire["identity"]==nil,"Unclaimed metadata forced a tag")
        try expect(unclaimedIdentity?["expectedTag"] is NSNull && unclaimedIdentity?["expectedCrest"]==nil && unclaimedIdentity?["expectedEmblemColor"]==nil && unclaimedIdentity?["expectedEmblemShape"]==nil,"Unclaimed edit expected visual fields must be omitted")
        try expect(unclaimedSnapshot.command(name:"Renamed",description:"",tag:"",emblem:proposedEmblem,requestID:key)==nil,"Unclaimed emblem can be edited without tag")
        let stale=try guild(["name":"Concurrent Name","description":"Original description","role":"owner","tag":"FIX1","crest":"oak"])
        try expect(!snapshot.matches(stale),"Concurrent metadata accepted as original opened snapshot")
        do {
            _ = try object(GuildCommand(op:"edit_guild_details",guildId:"fixture",requestId:key,name:"New",description:"",tag:"FIX1",expectedName:"Old",expectedDescription:""))
            throw EmblemContractFailure(message:"Unified edit accepted mixed legacy fields")
        } catch is EncodingError {}
        print("PASS: unified owner/admin/unclaimed exact atomic payload, immutable snapshot and retry, no-op and role guards")
        try expect(unified.requiresExactReceiptRecovery && metadata.requiresExactReceiptRecovery && adminWrite.requiresExactReceiptRecovery,"Landing must retain ambiguous unified receipts regardless of metadata/identity or role")
        for operation in ["create","create_with_emblem","accept_link","invite","create_link","set_identity","set_identity_with_emblem","set_primary","set_badge_visibility"] {
            try expect(GuildCommand(op:operation).requiresExactReceiptRecovery,"Existing protected receipt became discardable: \(operation)")
        }
        try expect(!GuildCommand(op:"list").requiresExactReceiptRecovery && !GuildCommand(op:"decline").requiresExactReceiptRecovery,"Existing safe generic refresh policy changed")
        print("PASS: protected landing receipt policy preserves exact atomic operation and prior behavior")

        // White glyph against every exact palette color, including compact text-sized artwork.
        let palette:[GuildEmblemColor:UInt32] = [.forest:0x255B39,.gold:0x75520B,.russet:0x754530,.crimson:0x8C2F46,
            .indigo:0x3C427D,.amber:0x805116,.ocean:0x155B70,.slate:0x4B5563]
        func component(_ value:UInt32)->Double {
            let c=Double(value)/255
            return c<=0.04045 ? c/12.92 : pow((c+0.055)/1.055,2.4)
        }
        for color in GuildEmblemColor.allCases {
            let rgb=color.rgb
            try expect(palette[color]==rgb,"Palette drifted from approved exact swatch")
            let luminance=0.2126*component((rgb>>16)&255)+0.7152*component((rgb>>8)&255)+0.0722*component(rgb&255)
            try expect(1.05/(luminance+0.05)>=4.5,"White glyph contrast is too low")
        }
        print("PASS: all exact approved swatches maintain at least 4.5:1 white-glyph contrast")
        print("All 7 Guild emblem and unified editor model/contract checks passed.")
    }
}
