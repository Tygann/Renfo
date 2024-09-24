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
    // App Storage Properties
    @AppStorage("appColor") private var appColor: AppColor = .default
    @AppStorage("appIcon") private var appIcon: AppIcon = .default
    
    // State Objects
    @StateObject private var sessionStore = SessionStore()
    @StateObject private var dataManager = DataManager()
    @StateObject private var themeManager = ThemeManager()
    
    init() {
        // You can initialize any required resources or settings here
    }
    
    // MARK: - Scene Builder
    var body: some Scene {
        WindowGroup {
            ContentView()
                .environmentObject(sessionStore) // Provide sessionStore to the views
                .environmentObject(dataManager) // Provide dataManager to the views
                .environmentObject(themeManager) // Provide ThemeManager to the entire app
                .onAppear {
                    themeManager.applyTheme()
                    Task {
                        await sessionStore.checkIfSignedIn() // Check for existing session on app launch
                    }
                }
        }
    }
}
