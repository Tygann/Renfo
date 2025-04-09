//
//  RenfoWidgetBundle.swift
//  RenfoWidget
//
//  Created by Tyler Keegan on 3/17/25.
//

import WidgetKit
import SwiftUI

@main
struct RenfoWidgetBundle: WidgetBundle {
    var body: some Widget {
        RenfoWidget()
        RenfoWidgetControl()
        RenfoWidgetLiveActivity()
    }
}
