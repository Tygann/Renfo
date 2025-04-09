//
//  RenfoWidgetLiveActivity.swift
//  RenfoWidget
//
//  Created by Tyler Keegan on 3/17/25.
//

import ActivityKit
import WidgetKit
import SwiftUI

struct RenfoWidgetAttributes: ActivityAttributes {
    public struct ContentState: Codable, Hashable {
        // Dynamic stateful properties about your activity go here!
        var emoji: String
    }

    // Fixed non-changing properties about your activity go here!
    var name: String
}

struct RenfoWidgetLiveActivity: Widget {
    var body: some WidgetConfiguration {
        ActivityConfiguration(for: RenfoWidgetAttributes.self) { context in
            // Lock screen/banner UI goes here
            VStack {
                Text("Hello \(context.state.emoji)")
            }
            .activityBackgroundTint(Color.cyan)
            .activitySystemActionForegroundColor(Color.black)

        } dynamicIsland: { context in
            DynamicIsland {
                // Expanded UI goes here.  Compose the expanded UI through
                // various regions, like leading/trailing/center/bottom
                DynamicIslandExpandedRegion(.leading) {
                    Text("Leading")
                }
                DynamicIslandExpandedRegion(.trailing) {
                    Text("Trailing")
                }
                DynamicIslandExpandedRegion(.bottom) {
                    Text("Bottom \(context.state.emoji)")
                    // more content
                }
            } compactLeading: {
                Text("L")
            } compactTrailing: {
                Text("T \(context.state.emoji)")
            } minimal: {
                Text(context.state.emoji)
            }
            .widgetURL(URL(string: "http://www.apple.com"))
            .keylineTint(Color.red)
        }
    }
}

extension RenfoWidgetAttributes {
    fileprivate static var preview: RenfoWidgetAttributes {
        RenfoWidgetAttributes(name: "World")
    }
}

extension RenfoWidgetAttributes.ContentState {
    fileprivate static var smiley: RenfoWidgetAttributes.ContentState {
        RenfoWidgetAttributes.ContentState(emoji: "😀")
     }
     
     fileprivate static var starEyes: RenfoWidgetAttributes.ContentState {
         RenfoWidgetAttributes.ContentState(emoji: "🤩")
     }
}

#Preview("Notification", as: .content, using: RenfoWidgetAttributes.preview) {
   RenfoWidgetLiveActivity()
} contentStates: {
    RenfoWidgetAttributes.ContentState.smiley
    RenfoWidgetAttributes.ContentState.starEyes
}
