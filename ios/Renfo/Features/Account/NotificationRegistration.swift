import SwiftUI
import UIKit
import UserNotifications
import Security
import Supabase

struct SocialNotificationChoices: Codable, Equatable, Sendable {
    var directMessages=false
    var guildMessages=false
    var announcements=false
    var enabled:Bool {directMessages || guildMessages || announcements}
}

/// Only installation identity, revocation proof, monotonic registration
/// generation, explicit preferences and acknowledgement metadata persist.
/// APNs device tokens are requested from the system and are never cached.
private struct NotificationInstallation:Codable {
    let installationId:String
    let proof:String
    var generation:Int
    var owner:String?
    var choices:SocialNotificationChoices
    var confirmed:Bool
    var lastRegistered:Date?
    var pendingRevocation:Bool
}

private enum NotificationInstallationKeychain {
    private static let query:[String:Any]=[
        kSecClass as String:kSecClassGenericPassword,
        kSecAttrService as String:"com.tyler.Renfo.notification-installation",
        kSecAttrAccount as String:"installation-v1"
    ]
    static func read() throws -> NotificationInstallation? {
        var request=query
        request[kSecReturnData as String]=true
        request[kSecMatchLimit as String]=kSecMatchLimitOne
        var result:CFTypeRef?
        let status=SecItemCopyMatching(request as CFDictionary,&result)
        if status==errSecItemNotFound {return nil}
        guard status==errSecSuccess,let data=result as? Data else{throw APIError.invalidResponse}
        return try JSONDecoder().decode(NotificationInstallation.self,from:data)
    }
    static func write(_ record:NotificationInstallation) throws {
        let data=try JSONEncoder().encode(record)
        let status=SecItemUpdate(query as CFDictionary,[kSecValueData as String:data] as CFDictionary)
        if status==errSecItemNotFound {
            var item=query
            item[kSecValueData as String]=data
            item[kSecAttrAccessible as String]=kSecAttrAccessibleWhenUnlockedThisDeviceOnly
            guard SecItemAdd(item as CFDictionary,nil)==errSecSuccess else{throw APIError.invalidResponse}
        } else if status != errSecSuccess {throw APIError.invalidResponse}
    }
    static func create() throws -> NotificationInstallation {
        var bytes=[UInt8](repeating:0,count:32)
        let status=bytes.withUnsafeMutableBytes {buffer in
            guard let base=buffer.baseAddress else{return errSecParam}
            return SecRandomCopyBytes(kSecRandomDefault,buffer.count,base)
        }
        guard status==errSecSuccess else{throw APIError.invalidResponse}
        let proof=bytes.map{String(format:"%02x",$0)}.joined()
        let value=NotificationInstallation(installationId:UUID().uuidString,proof:proof,generation:0,
            owner:nil,choices:.init(),confirmed:false,lastRegistered:nil,pendingRevocation:false)
        try write(value)
        return value
    }
}

private struct NotificationDeviceCommand:Encodable {
    let op:String
    var environment:String?=nil
    var installationId:String?=nil
    var proof:String?=nil
    var generation:Int?=nil
    var deviceToken:String?=nil
    var directMessages:Bool?=nil
    var guildMessages:Bool?=nil
    var announcements:Bool?=nil
}
private struct NotificationDeviceResponse:Decodable {
    var available:Bool?
    var ok:Bool?
    var leaseUntil:String?
}

private enum NotificationDeviceService {
    static var environment:String? {
        let value=Bundle.main.object(forInfoDictionaryKey:"RenfoAPNsEnvironment") as? String
        return ["development","production"].contains(value ?? "") ? value:nil
    }
    static func perform(_ command:NotificationDeviceCommand,owner:String?=nil,timeout:TimeInterval=10) async throws -> NotificationDeviceResponse {
        var headers=["Cache-Control":"no-store"]
        if let owner {
            guard let session=await AuthService.shared.currentSession(),!session.isExpired,
                session.user.id.uuidString.caseInsensitiveCompare(owner) == .orderedSame else{throw APIError.missingAuthToken}
            headers["Authorization"]="Bearer \(session.accessToken)"
        }
        let response=try await APIClient.shared.request(url:RenfoAPIConfig.apiBaseURL.appending(path:"api/notification-device"),
            method:"POST",headers:headers,body:JSONEncoder().encode(command),timeoutInterval:timeout,cachePolicy:.reloadIgnoringLocalCacheData)
        return try APIClient.shared.decode(NotificationDeviceResponse.self,from:response)
    }
}

@MainActor
final class SocialNotificationRegistration:ObservableObject {
    static let shared=SocialNotificationRegistration()
    @Published private(set) var available:Bool?
    @Published private(set) var choices=SocialNotificationChoices()
    @Published private(set) var confirmed=false
    @Published private(set) var busy=false
    @Published private(set) var permissionDenied=false
    @Published private(set) var pendingRevocation=false
    @Published private(set) var error:String?
    private var record:NotificationInstallation?
    private var owner:String?
    private var storageAvailable=true
    private var requestGeneration=UUID()
    private var timeoutTask:Task<Void,Never>?
    private var revoking=false
    private var lastAttempt:Date?
    private var reservedGeneration:Int?

    private init() {
        // Synthetic UI tests must not read/modify real Keychain records or
        // register APNs. Normal simulator builds retain normal system behavior.
        #if DEBUG && targetEnvironment(simulator)
        if UITestFixtures.enabled {return}
        #endif
        do {
            record=try NotificationInstallationKeychain.read()
            pendingRevocation=record?.pendingRevocation==true
        }catch{storageAvailable=false;self.error="Device notification storage is unavailable."}
    }

    func accountChanged(to next:String?) {
        guard owner != next || (record?.owner != nil && record?.owner != next) else{return}
        requestGeneration=UUID();reservedGeneration=nil;timeoutTask?.cancel();busy=false;available=nil;permissionDenied=false;error=nil
        owner=next
        if let bound=record?.owner,bound != next {
            disableLocal()
            Task {await flushRevocation()}
        }
        choices=record?.owner==next ? record?.choices ?? .init():.init()
        confirmed=next != nil && record?.owner==next && record?.confirmed==true
        pendingRevocation=record?.pendingRevocation==true
    }

    func inspect(owner expected:String) async {
        guard owner==expected,storageAvailable,let environment=NotificationDeviceService.environment else {
            available=false;return
        }
        let request=requestGeneration
        do {
            let result=try await NotificationDeviceService.perform(.init(op:"available",environment:environment),owner:expected)
            guard owner==expected,request==requestGeneration else{return}
            available=result.available==true
        }catch {
            guard owner==expected,request==requestGeneration else{return}
            available=false;self.error="Unable to confirm device notification availability. Try again."
        }
        #if DEBUG && targetEnvironment(simulator)
        if UITestFixtures.enabled {return}
        #endif
        let settings=await UNUserNotificationCenter.current().notificationSettings()
        guard owner==expected,request==requestGeneration else{return}
        permissionDenied=settings.authorizationStatus == .denied
        if permissionDenied,record?.owner==expected {disableLocal();await flushRevocation()}
    }

    func enable(owner expected:String,choices desired:SocialNotificationChoices) async {
        guard owner==expected,desired.enabled,!busy,storageAvailable,let environment=NotificationDeviceService.environment else{return}
        busy=true;error=nil;lastAttempt=Date()
        let request=UUID();requestGeneration=request
        do {
            let availability=try await NotificationDeviceService.perform(.init(op:"available",environment:environment),owner:expected)
            guard owner==expected,requestGeneration==request else{return}
            guard availability.available==true else{available=false;busy=false;return}
            available=true
            // Only this explicit settings action requests permission. Restoring
            // an already opted-in device never prompts in the background.
            let granted=try await UNUserNotificationCenter.current().requestAuthorization(options:[.alert,.sound])
            guard owner==expected,requestGeneration==request else{return}
            guard granted else {
                busy=false;permissionDenied=true
                if record?.owner==expected {disableLocal();await flushRevocation()}
                return
            }
            var value=try record ?? NotificationInstallationKeychain.create()
            guard value.generation<Int(Int32.max)-1 else{throw APIError.invalidResponse}
            value.generation+=1;value.owner=expected;value.choices=desired;value.confirmed=false
            value.lastRegistered=nil;value.pendingRevocation=false
            try persist(value);choices=desired;confirmed=false;pendingRevocation=false;permissionDenied=false
            await reserveAndRegister(value,owner:expected,environment:environment,request:request)
        }catch{
            guard owner==expected,requestGeneration==request else{return}
            busy=false;self.error="Unable to enable device notifications. Try again."
        }
    }

    /// Renewal on active scene, only for a previously explicit opt-in. No
    /// APNs token is stored locally and no permission request is made here.
    func refreshOnActive(owner expected:String?) async {
        if pendingRevocation {await flushRevocation()}
        guard let expected,owner==expected,storageAvailable,record?.owner==expected,
              record?.choices.enabled==true,!busy else{return}
        let settings=await UNUserNotificationCenter.current().notificationSettings()
        guard owner==expected,record?.owner==expected else{return}
        guard settings.authorizationStatus != .denied,settings.authorizationStatus != .notDetermined else {
            permissionDenied=settings.authorizationStatus == .denied
            disableLocal();await flushRevocation();return
        }
        // At least once per real app launch, and when an opted-in app
        // resumes after six hours. Failed attempts can recover after five
        // minutes; no repeated requests during ordinary tab transitions.
        let interval:TimeInterval=confirmed ? 6*3600 : 300
        guard lastAttempt.map({Date().timeIntervalSince($0)>=interval}) ?? true else{return}
        // Do not renew against an unverified/disabled provider.
        await inspect(owner:expected)
        guard available==true,owner==expected,var value=record,value.owner==expected,
              let environment=NotificationDeviceService.environment,value.generation<Int(Int32.max)-1 else{return}
        busy=true;confirmed=false;requestGeneration=UUID();lastAttempt=Date()
        value.generation+=1;value.confirmed=false
        do{try persist(value)}catch{registrationFailed();return}
        await reserveAndRegister(value,owner:expected,environment:environment,request:requestGeneration)
    }

    private func reserveAndRegister(_ value:NotificationInstallation,owner expected:String,environment:String,request:UUID) async {
        do {
            // Reserving the generation first makes a logout fence possible
            // even while the very first token registration is in flight.
            let result=try await NotificationDeviceService.perform(.init(op:"reserve",environment:environment,
                installationId:value.installationId,proof:value.proof,generation:value.generation),owner:expected)
            guard result.ok==true else{throw APIError.invalidResponse}
            guard owner==expected,requestGeneration==request,record?.generation==value.generation else{return}
            reservedGeneration=value.generation
            requestAPNs()
        }catch {
            guard owner==expected,requestGeneration==request,record?.generation==value.generation else{return}
            registrationFailed()
        }
    }

    private func requestAPNs() {
        #if DEBUG && targetEnvironment(simulator)
        if UITestFixtures.enabled {busy=false;return}
        #endif
        lastAttempt=Date();busy=true;timeoutTask?.cancel()
        let request=requestGeneration
        UIApplication.shared.registerForRemoteNotifications()
        timeoutTask=Task { [weak self] in
            try? await Task.sleep(for:.seconds(20))
            guard !Task.isCancelled,let self,self.requestGeneration==request,self.busy else{return}
            self.reservedGeneration=nil;self.busy=false;self.error="Device registration was not confirmed. Retry when connected."
        }
    }

    /// UIKit may issue a new token at any time. The current opt-in, currently
    /// authenticated owner, system permission, and generation must all match.
    func received(_ bytes:Data) async {
        guard storageAvailable,let expected=owner,var value=record,value.owner==expected,
              value.choices.enabled,let environment=NotificationDeviceService.environment else{return}
        guard reservedGeneration==value.generation else {
            // UIKit can rotate a token outside our explicit registration call.
            // Re-reserve the current consent before requesting it again; do not
            // send a stale callback across an account/preference transition.
            if !busy {lastAttempt=nil;Task{await refreshOnActive(owner:expected)}}
            return
        }
        reservedGeneration=nil
        let settings=await UNUserNotificationCenter.current().notificationSettings()
        guard owner==expected,record?.owner==expected,record?.generation==value.generation,
              settings.authorizationStatus != .denied,settings.authorizationStatus != .notDetermined else{return}
        let token=bytes.map{String(format:"%02x",$0)}.joined()
        guard token.count>=32,token.count<=512,value.generation<Int(Int32.max) else{registrationFailed();return}
        value.generation+=1;value.confirmed=false
        do{try persist(value)}catch{registrationFailed();return}
        busy=true;confirmed=false;error=nil
        let request=requestGeneration,generation=value.generation
        let command=NotificationDeviceCommand(op:"register",environment:environment,installationId:value.installationId,
            proof:value.proof,generation:generation,deviceToken:token,directMessages:value.choices.directMessages,
            guildMessages:value.choices.guildMessages,announcements:value.choices.announcements)
        do{
            let result=try await NotificationDeviceService.perform(command,owner:expected)
            guard result.ok==true,result.leaseUntil != nil else{throw APIError.invalidResponse}
            guard owner==expected,requestGeneration==request,record?.generation==generation else{return}
            value.confirmed=true;value.lastRegistered=Date();try persist(value)
            confirmed=true;choices=value.choices;busy=false;timeoutTask?.cancel()
        }catch{
            guard owner==expected,requestGeneration==request,record?.generation==generation else{return}
            registrationFailed()
        }
    }

    func registrationFailed() {
        guard record?.owner != nil,record?.choices.enabled==true else{return}
        reservedGeneration=nil;timeoutTask?.cancel();busy=false;confirmed=false
        error="Device registration was not confirmed. Retry when connected."
    }

    func disable(owner expected:String) async {
        guard owner==expected else{return}
        disableLocal();await flushRevocation()
    }

    /// Never holds account sign-out hostage. Local unregister and saved
    /// generation fence happen first; a short, revocation-only RPC can also
    /// be retried after logout without retaining any bearer login token.
    func disableBeforeSignOut(owner expected:String?) async {
        guard expected != nil else{return}
        if record?.owner==expected {
            disableLocal();await flushRevocation(timeout:3)
        } else if !storageAvailable {
            // Fail locally closed even if an unexpected Keychain error prevents
            // recovery of the revocation-only installation proof.
            #if DEBUG && targetEnvironment(simulator)
            if UITestFixtures.enabled {return}
            #endif
            UIApplication.shared.unregisterForRemoteNotifications()
        }
    }

    private func disableLocal() {
        requestGeneration=UUID();reservedGeneration=nil;busy=false;timeoutTask?.cancel();confirmed=false;choices = .init()
        guard var value=record,value.owner != nil else{return}
        #if DEBUG && targetEnvironment(simulator)
        if UITestFixtures.enabled {return}
        #endif
        UIApplication.shared.unregisterForRemoteNotifications()
        Task {
            let center=UNUserNotificationCenter.current()
            let delivered=await center.deliveredNotifications()
            // Do not remove unrelated local reminders or calendar events.
            center.removeDeliveredNotifications(withIdentifiers:delivered.filter{$0.request.trigger is UNPushNotificationTrigger}.map{$0.request.identifier})
        }
        guard value.generation<Int(Int32.max) else{return}
        value.generation+=1;value.owner=nil;value.choices = .init();value.confirmed=false
        value.lastRegistered=nil;value.pendingRevocation=true
        do{try persist(value);pendingRevocation=true}
        catch {
            // Keep the proof in memory to make the best-effort revocation
            // possible even if the Keychain write failed unexpectedly.
            record=value;pendingRevocation=true;self.error="Local notifications are off, but device revocation must be retried."
        }
    }

    func flushRevocation(timeout:TimeInterval=6) async {
        guard !revoking,var value=record,value.pendingRevocation else{return}
        revoking=true;defer{revoking=false}
        do {
            let response=try await NotificationDeviceService.perform(.init(op:"revoke",installationId:value.installationId,
                proof:value.proof,generation:value.generation),timeout:timeout)
            guard response.ok==true else{throw APIError.invalidResponse}
            guard record?.installationId==value.installationId,record?.generation==value.generation else{return}
            value.pendingRevocation=false;try persist(value);pendingRevocation=false
            if record?.owner==nil {error=nil}
        }catch {
            guard record?.generation==value.generation else{return}
            pendingRevocation=true
        }
    }

    private func persist(_ value:NotificationInstallation) throws {
        try NotificationInstallationKeychain.write(value)
        record=value
    }
}

@MainActor
final class RenfoNotificationAppDelegate:NSObject,UIApplicationDelegate,UNUserNotificationCenterDelegate {
    func application(_ application:UIApplication,didFinishLaunchingWithOptions launchOptions:[UIApplication.LaunchOptionsKey:Any]?=nil)->Bool {
        UNUserNotificationCenter.current().delegate=self
        return true
    }
    func application(_ application:UIApplication,didRegisterForRemoteNotificationsWithDeviceToken deviceToken:Data) {
        Task {await SocialNotificationRegistration.shared.received(deviceToken)}
    }
    func application(_ application:UIApplication,didFailToRegisterForRemoteNotificationsWithError error:Error) {
        SocialNotificationRegistration.shared.registrationFailed()
    }
    nonisolated func userNotificationCenter(_ center:UNUserNotificationCenter,willPresent notification:UNNotification,withCompletionHandler completionHandler:@escaping (UNNotificationPresentationOptions)->Void) {
        completionHandler([.banner,.sound])
    }
}

@MainActor
struct SocialNotificationSettingsView:View {
    let owner:String
    @EnvironmentObject private var sessionStore:SessionStore
    @Environment(\.scenePhase) private var phase
    @Environment(\.openURL) private var openURL
    @ObservedObject private var store=SocialNotificationRegistration.shared
    @State private var draft=SocialNotificationChoices()
    @State private var draftPrepared=false

    var body:some View {
        Form {
            if sessionStore.userID==owner {
                Section {
                    Toggle("Direct Messages",isOn:$draft.directMessages).accessibilityIdentifier("notifications.direct")
                    Toggle("Guild Messages",isOn:$draft.guildMessages).accessibilityIdentifier("notifications.guild")
                    Toggle("Guild Announcements",isOn:$draft.announcements).accessibilityIdentifier("notifications.announcements")
                } footer: {
                    Text("Alerts are optional on this device. Guild announcements also require opting in within that guild. Muted conversations do not send message alerts.")
                }.disabled(store.busy || store.available != true || store.permissionDenied)
                Section {
                    if store.busy {
                        ProgressView("Confirming Device Registration").accessibilityIdentifier("notifications.registering")
                    } else if store.confirmed {
                        Label("Device Registered",systemImage:"checkmark.circle").foregroundStyle(.secondary)
                    } else if store.available==nil {
                        ProgressView("Checking Availability").accessibilityIdentifier("notifications.loading")
                    } else if store.available==false {
                        Text("Device notifications are not available yet. Unread activity remains in Messages.").foregroundStyle(.secondary)
                        Button("Retry"){Task{await store.inspect(owner:owner)}}.accessibilityIdentifier("notifications.retry")
                    }
                    if store.permissionDenied {
                        Text("Notifications are disabled in iOS Settings.").foregroundStyle(.secondary)
                        Button("Open Settings") {if let url=URL(string:UIApplication.openSettingsURLString){openURL(url)}}
                    } else if store.available==true {
                        Button(store.choices.enabled ? "Save Notification Preferences" : "Enable Notifications") {
                            Task{await store.enable(owner:owner,choices:draft)}
                        }.disabled(!draft.enabled || store.busy || (store.confirmed && draft==store.choices))
                            .accessibilityIdentifier("notifications.enable")
                    }
                    if store.choices.enabled {
                        Button("Disable Device Notifications",role:.destructive){Task{await store.disable(owner:owner);draft = .init()}}
                            .disabled(store.busy).accessibilityIdentifier("notifications.disable")
                    }
                    if let error=store.error {Text(error).foregroundStyle(.secondary).accessibilityIdentifier("notifications.error")}
                    if store.pendingRevocation {
                        Text("Notifications are off on this device. Server revocation will retry when connected.").foregroundStyle(.secondary)
                        Button("Retry Revocation"){Task{await store.flushRevocation()}}
                    }
                } footer: {
                    Text("Lock-screen alerts contain only generic Renfo activity. No sender name, message, guild or location is included.")
                }
            } else {
                ContentUnavailableView("Notifications Unavailable",systemImage:"bell.slash")
            }
        }.navigationTitle("Notifications").navigationBarTitleDisplayMode(.inline)
        .task(id:"\(sessionStore.userID ?? ""):\(phase)") {
            guard sessionStore.userID==owner,phase == .active else{return}
            await store.inspect(owner:owner)
            if !draftPrepared {draft=store.choices;draftPrepared=true}
        }
    }
}
