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
    // MARK: - App Storage Properties
    @AppStorage("appTheme") private var appTheme: AppTheme = .system
    @AppStorage("selectedIcon") private var selectedIcon: AppIcon = .default
    @AppStorage("appColor") private var appColor: AppColor = .default
    
    // MARK: - State Object
    @StateObject private var sessionStore = SessionStore()
    
    init() {

    }
    
    // MARK: - Scene Builder
    var body: some Scene {
        WindowGroup {
            ContentView()
                .environmentObject(sessionStore) // Provide sessionStore to the views
                .preferredColorScheme(determineColorScheme()) // Apply color scheme based on user preference
        }
    }

    // MARK: - Helper Methods
    private func determineColorScheme() -> ColorScheme? {
        switch appTheme {
        case .light:
            return .light
        case .dark:
            return .dark
        case .system:
            return nil
        }
    }
}

// MARK: - Enumerations
enum AppTheme: String, CaseIterable, Identifiable {
    case system, light, dark
    
    var id: String { self.rawValue }
}

enum AppIcon: String, CaseIterable {
    case `default` = "AppIcon"
    case chalice = "AppIcon-Chalice"
    case gold = "AppIcon-Gold"

    var displayName: String {
        switch self {
        case .default:
            return "Default"
        case .chalice:
            return "Chalice"
        case .gold:
            return "Gold"
        }
    }

    var iconName: String? {
        self == .default ? nil : self.rawValue
    }
    
    var settingsImageName: String {
        return rawValue.replacingOccurrences(of: "App", with: "")
    }
}

enum AppColor: String, CaseIterable, Identifiable, Hashable {
    case `default` = "Default"
    case royalOrange = "Royal Orange"
    case red = "Red"
    case orange = "Orange"
    case yellow = "Yellow"
    case green = "Green"
    case blue = "Blue"
    case purple = "Purple"
    
    var id: String { self.rawValue }
    
    var color: Color {
        switch self {
        case .default:
            return Color.primary
        case .royalOrange:
            return Color("AccentColor-RoyalOrange")
        case .red:
            return .red
        case .orange:
            return .orange
        case .yellow:
            return .yellow
        case .green:
            return .green
        case .blue:
            return .blue
        case .purple:
            return .purple
        }
    }
}

// MARK: - Session Management
class SessionStore: ObservableObject {
    @Published var isUserSignedIn: Bool = false
    @Published var userName: String?
//    @Published var userEmail: String?
}
