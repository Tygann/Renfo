import SwiftUI

enum GuildCrest: String, Codable, CaseIterable, Identifiable, Sendable {
    case oak, crown, stag, rose, moon, sun
    var id: String { rawValue }
    var title: String {
        switch self {
        case .oak: "Forest Oak"
        case .crown: "Royal Crown"
        case .stag: "Highland Stag"
        case .rose: "Crimson Rose"
        case .moon: "Midnight Moon"
        case .sun: "Golden Sun"
        }
    }
    var symbol: String {
        switch self {
        case .oak: "leaf.fill"
        case .crown: "crown.fill"
        case .stag: "shield.fill"
        case .rose: "rosette"
        case .moon: "moon.fill"
        case .sun: "sun.max.fill"
        }
    }
    var color: Color {
        switch self {
        case .oak: Color(red:0.145,green:0.357,blue:0.224)
        case .crown: Color(red:0.459,green:0.322,blue:0.043)
        case .stag: Color(red:0.459,green:0.271,blue:0.188)
        case .rose: Color(red:0.549,green:0.184,blue:0.275)
        case .moon: Color(red:0.235,green:0.259,blue:0.490)
        case .sun: Color(red:0.502,green:0.318,blue:0.086)
        }
    }
}
struct GuildBadgeValue: Decodable, Sendable {
    let tag: String
    let crest: GuildCrest
}
func validGuildTag(_ text: String) -> Bool {
    guard (3...6).contains(text.utf8.count), let first=text.utf8.first else { return false }
    func letter(_ value: UInt8) -> Bool { (65...90).contains(value) || (97...122).contains(value) }
    return letter(first) && text.utf8.allSatisfy { letter($0) || (48...57).contains($0) }
}

private struct StagAntlers: Shape {
    func path(in rect: CGRect) -> Path {
        func point(_ x: CGFloat,_ y: CGFloat) -> CGPoint { CGPoint(x:rect.minX+x*rect.width,y:rect.minY+y*rect.height) }
        return Path { p in
            p.move(to:point(0.5,1)); p.addLine(to:point(0.5,0.35))
            p.addLine(to:point(0.18,0.18)); p.addLine(to:point(0.18,0))
            p.move(to:point(0.18,0.18)); p.addLine(to:point(0,0.13))
            p.move(to:point(0.5,0.35)); p.addLine(to:point(0.82,0.18)); p.addLine(to:point(0.82,0))
            p.move(to:point(0.82,0.18)); p.addLine(to:point(1,0.13))
        }
    }
}
struct GuildCrestMark: View {
    var crest: GuildCrest?
    var size: CGFloat = 36
    var body: some View {
        Image(systemName: "shield.fill")
            .resizable().scaledToFit()
            .frame(width: size * 0.88, height: size)
            .foregroundStyle(crest?.color ?? Color.secondary.opacity(0.6))
            .overlay {
                if let crest {
                    if crest == .stag {
                        StagAntlers().stroke(Color.white,style:StrokeStyle(lineWidth:size * 0.054,lineCap:.round,lineJoin:.round))
                            .frame(width:size * 0.46,height:size * 0.42)
                    } else {
                        Image(systemName:crest.symbol).font(.system(size:size * 0.385,weight:.bold)).foregroundStyle(.white)
                    }
                } else {
                    Image(systemName:"shield").font(.system(size:size * 0.40,weight:.medium)).foregroundStyle(.white)
                }
            }
            .frame(width:size,height:size)
            .accessibilityHidden(true)
    }
}

struct GuildBadgeView: View {
    let badge: GuildBadgeValue
    var body: some View {
        if validGuildTag(badge.tag) {
            HStack(spacing:4) {
                GuildCrestMark(crest:badge.crest,size:20)
                Text(badge.tag).font(.subheadline.weight(.semibold)).monospaced()
            }.accessibilityElement(children:.ignore)
                .accessibilityLabel("Guild tag \(badge.tag), \(badge.crest.title) crest")
        }
    }
}

struct GuildIdentityRow: View {
    let guild: GuildSummary
    var isPrimary = false
    var body: some View {
        HStack(spacing:12) {
            GuildCrestMark(crest:guild.crest,size:36)
            VStack(alignment:.leading,spacing:3) {
                Text(guild.name).font(.body).foregroundStyle(.primary)
                    .fixedSize(horizontal:false,vertical:true)
                let metadata = [guild.tag, guild.role?.capitalized, isPrimary ? "Primary" : nil].compactMap { $0 }.joined(separator:" · ")
                if !metadata.isEmpty {
                    Text(metadata).font(.subheadline).foregroundStyle(.secondary)
                        .fixedSize(horizontal:false,vertical:true)
                }
            }
        }.padding(.vertical,3)
    }
}
