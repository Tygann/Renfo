import SwiftUI
import UIKit

extension GuildEmblemColor {
    var swatch: Color {
        Color(red:Double((rgb >> 16) & 255)/255,
              green:Double((rgb >> 8) & 255)/255,
              blue:Double(rgb & 255)/255)
    }
}

struct StagAntlers: Shape {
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
// Use the native Picker's Label image slot rather than a custom popover.
// Rendering the same antlers once keeps the existing mascot recognizable.
@MainActor enum GuildPickerIcons {
    static let stag: UIImage? = {
        let renderer=ImageRenderer(content:StagAntlers().stroke(Color.black,
            style:StrokeStyle(lineWidth:1.7,lineCap:.round,lineJoin:.round)).frame(width:16,height:15))
        renderer.scale=3
        return renderer.uiImage?.withRenderingMode(.alwaysTemplate)
    }()
    static func swatch(_ color:GuildEmblemColor)->UIImage? {
        UIImage(systemName:"circle.fill")?.withTintColor(UIColor(color.swatch),renderingMode:.alwaysOriginal)
    }
}

struct GuildCrestMark: View {
    var emblem: GuildEmblem?
    var size: CGFloat = 36
    var describesEmblem = false
    var body: some View {
        let shape = emblem?.shape ?? .shield
        Image(systemName: shape.symbol)
            .resizable().scaledToFit()
            .frame(width: size * (shape == .shield ? 0.88 : 0.92), height: size)
            .foregroundStyle(emblem?.color.swatch ?? Color.secondary.opacity(0.6))
            .overlay {
                if let emblem {
                    if emblem.crest == .stag {
                        StagAntlers().stroke(Color.white,style:StrokeStyle(lineWidth:size * 0.054,lineCap:.round,lineJoin:.round))
                            .frame(width:size * 0.46,height:size * 0.42)
                    } else {
                        Image(systemName:emblem.crest.symbol).font(.system(size:size * 0.385,weight:.bold)).foregroundStyle(.white)
                    }
                } else {
                    Image(systemName:"shield").font(.system(size:size * 0.40,weight:.medium)).foregroundStyle(.white)
                }
            }
            .frame(width:size,height:size)
            .accessibilityLabel(emblem?.accessibilityDescription ?? "")
            .accessibilityHidden(!describesEmblem || emblem == nil)
    }
}

struct GuildBadgeView: View {
    let badge: GuildBadgeValue
    var showsTag = false
    // Full-profile headings can opt into their title-scaled optical size;
    // compact friend rows and all other existing contexts retain their metric.
    var markSizeOverride: CGFloat? = nil
    @ScaledMetric(relativeTo:.subheadline) private var markSize: CGFloat = 20
    var body: some View {
        if validGuildTag(badge.tag) {
            HStack(spacing:4) {
                GuildCrestMark(emblem:badge.emblem,size:markSizeOverride ?? markSize)
                if showsTag { Text(badge.tag).font(.subheadline.weight(.semibold)).monospaced() }
            }.accessibilityElement(children:.ignore)
                .accessibilityLabel(badge.accessibilityDescription)
                .accessibilityIdentifier("guild.profile.emblem")
        }
    }
}

struct GuildEmblemPreview: View {
    let emblem: GuildEmblem
    @ScaledMetric(relativeTo: .title) private var markSize: CGFloat = 60
    var body: some View {
        GuildCrestMark(emblem: emblem, size: markSize)
            .frame(maxWidth: .infinity)
            .padding(.vertical, 8)
            .accessibilityElement(children: .ignore)
            .accessibilityLabel("Emblem preview, \(emblem.accessibilityDescription)")
            .accessibilityIdentifier("guild.emblem.preview")
    }
}

struct GuildIdentityRow: View {
    let guild: GuildSummary
    var isPrimary = false
    var body: some View {
        HStack(spacing:12) {
            GuildCrestMark(emblem:guild.emblem,size:36)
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
            .accessibilityElement(children:.combine)
            .accessibilityLabel([
                guild.name, guild.identityBadge?.accessibilityDescription,
                guild.role?.capitalized, isPrimary ? "Primary" : nil
            ].compactMap { $0 }.joined(separator:", "))
    }
}
