//
//  RenfoApp.swift
//  Renfo
//
//  Created by Tyler Keegan on 4/30/24.
//

import SwiftUI

// MARK: - Main Application Entry Point
@main
struct RenfoApp: App {
    @UIApplicationDelegateAdaptor(RenfoNotificationAppDelegate.self) private var notificationDelegate
    @Environment(\.scenePhase) private var scenePhase
    // State Objects
    @StateObject private var sessionStore = SessionStore()
    @StateObject private var badgeStore = FestivalBadgeStore()
    @StateObject private var dataManager = DataManager()
    @StateObject private var themeManager = ThemeManager()
    @StateObject private var appColorManager = AppColorManager()
    
    init() {
        // You can initialize any required resources or settings here
    }
    
    // MARK: - Scene Builder
    var body: some Scene {
        WindowGroup {
//            ContentViewTabs()
            appContent
//            ContentView(
//                        searchText: .constant(""),
//                                 selectedFestival: .constant(nil)
////                    searchText: $searchText,
////                    selectedFestival: $selectedFestival
//                )
                .environmentObject(sessionStore) // Provide sessionStore to the views
                .environmentObject(badgeStore)
                .task(id: sessionStore.userID) {
                    MessageSendJournal.shared.setOwner(sessionStore.userID)
                    await badgeStore.setAccount(sessionStore.userID)
                }
                .task(id:"\(sessionStore.userID ?? "guest"):\(scenePhase == .active)") {
                    if scenePhase == .active {await SocialNotificationRegistration.shared.refreshOnActive(owner:sessionStore.userID)}
                }
                .task(id: "\(sessionStore.userID ?? "guest"):\(sessionStore.userRole ?? "")") {
                    PendingReviewCountStore.shared.setAccount(sessionStore.userID, reviewer: ["editor", "admin"].contains(sessionStore.userRole ?? ""))
                }
                .environmentObject(dataManager) // Provide dataManager to the views
                .environmentObject(themeManager) // Provide ThemeManager to the entire app
                .environmentObject(appColorManager) // Provide AppColorManager to the entire app
//                .accentColor(appColorManager.appColor.color) // Apply globally here - Not working
                .onAppear {
                    themeManager.applyTheme()
                    appColorManager.applyColorScheme()
                }
        }
    }
    @ViewBuilder private var appContent: some View {
        #if DEBUG && targetEnvironment(simulator)
        if UITestFixtures.enabled { UITestRootView() }
        else { ContentView() }
        #else
        ContentView()
        #endif
    }

}
