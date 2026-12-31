import SwiftUI
import Supabase
import UIKit

struct GuildDirectoryService {
    static func execute<Value: Decodable & Sendable>(_ command: GuildDirectoryCommand, owner: String, as type:Value.Type) async throws -> Value {
        guard let session=await AuthService.shared.currentSession(),!session.isExpired,session.user.id.uuidString==owner else {
            throw APIError.missingAuthToken
        }
        let response=try await APIClient.shared.request(
            url:RenfoAPIConfig.apiBaseURL.appending(path:"api/guild-directory"),method:"POST",
            headers:["Authorization":"Bearer \(session.accessToken)","Cache-Control":"no-store"],
            body:JSONEncoder().encode(command),timeoutInterval:10,cachePolicy:.reloadIgnoringLocalCacheData)
        return try APIClient.shared.decode(Value.self,from:response)
    }
}

// Each presentation owns its cancellable read state. A changed search scope,
// account or scene invalidates the generation before clearing remote data.
@MainActor final class GuildDirectoryResource<Value:Decodable & Sendable>: ObservableObject {
    @Published private(set) var value: Value?
    @Published private(set) var error: String?
    @Published private(set) var loading = false
    private var generation=UUID()
    private(set) var scope: String?
    func clear() {
        generation=UUID();value=nil;error=nil;loading=false;scope=nil
    }
    func fail(_ message:String) { clear();error=message }
    func load(_ command:GuildDirectoryCommand,owner:String,scope next:String,actions:GuildDirectoryActions,merge:((Value,Value)throws->Value)?=nil) async {
        guard !Task.isCancelled,actions.authorized(owner),!(loading && scope==next && merge != nil) else { return }
        let current=UUID();generation=current
        if scope != next { value=nil;scope=next }
        loading=true;error=nil
        defer { if generation==current { loading=false } }
        do {
            let received=try await GuildDirectoryService.execute(command,owner:owner,as:Value.self)
            guard generation==current,!Task.isCancelled,actions.authorized(owner) else { return }
            if let merge,let previous=value { value=try merge(previous,received) } else { value=received }
        } catch {
            guard generation==current,!Task.isCancelled else { return }
            // A failed/revoked read may no longer be eligible. Never keep a
            // previously visible card or applicant actionable after failure.
            value=nil;self.error=(error as? APIError)?.errorDescription ?? "Guild directory couldn’t refresh. Try again."
            switch error as? APIError {
            case .missingAuthToken,.http(401,_): actions.deny(owner)
            default: break
            }
        }
    }
}

// A single owner-bound mutation journal is shared across the native directory
// and management destinations. Read caches remain local to each view. An
// interrupted write is never replayed automatically or replaced with a new ID.
@MainActor final class GuildDirectoryActions: ObservableObject {
    @Published private(set) var busy=false
    @Published private(set) var retry: GuildDirectoryCommand?
    @Published private(set) var error: String?
    @Published private(set) var revision=UUID()
    @Published private(set) var browseRevision=UUID()
    @Published private(set) var notice: String?
    @Published private(set) var suspended=true
    private var owner: String?
    private var generation=UUID()
    private var inFlight: GuildDirectoryCommand?
    private var noticeTask: Task<Void,Never>?
    var locked: Bool { busy || retry != nil }
    func authorized(_ current:String?) -> Bool { current != nil && owner==current && !suspended }
    func resume(_ next:String?) {
        if owner != next { reset(next) }
        guard next != nil else { return }
        if suspended { suspended=false;if retry==nil { error=nil };revision=UUID() }
    }
    func reset(_ next:String?=nil) {
        generation=UUID();owner=next;busy=false;retry=nil;error=nil;inFlight=nil;suspended=true
        clearNotice();revision=UUID();browseRevision=UUID()
    }
    func suspend(_ next:String?) {
        guard owner==next,next != nil else { reset(next);return }
        guard !suspended else { return }
        let pending=retry ?? inFlight
        generation=UUID();suspended=true;busy=false;inFlight=nil;retry=pending
        error=pending == nil ? nil : "The update couldn’t be confirmed. Retry the same request."
        clearNotice();revision=UUID();browseRevision=UUID()
    }
    func deny(_ current:String) {
        guard owner==current else { return }
        suspend(current);error="Sign in again before retrying."
    }
    func dismissError() { if retry == nil { error=nil } }
    func invalidateBrowse() { browseRevision=UUID() }
    private func clearNotice() { noticeTask?.cancel();noticeTask=nil;notice=nil }
    private func success(_ command:GuildDirectoryCommand) {
        clearNotice()
        let text: String
        switch command.op {
        case .request: text="Join request sent."
        case .withdraw: text="Join request withdrawn."
        case .approve: text="Join request approved."
        case .decline: text="Join request declined."
        case .setDiscoverable: text=command.discoverable == true ? "Guild is discoverable." : "Guild is private."
        case .hide: text="Guild hidden."
        case .unhide: text="Guild unhidden."
        case .report: text="Report submitted for review."
        default: text="Guild updated."
        }
        notice=text
        UINotificationFeedbackGenerator().notificationOccurred(.success)
        UIAccessibility.post(notification:.announcement,argument:text)
        noticeTask=Task { [weak self] in
            do { try await Task.sleep(for:.seconds(3)) } catch { return }
            guard !Task.isCancelled,self?.notice==text else { return }
            self?.clearNotice()
        }
    }
    @discardableResult func perform(_ command:GuildDirectoryCommand,owner current:String) async -> Bool {
        guard authorized(current),!busy,command.op.isWrite,command.requestId != nil,
              retry == nil || retry == command else { return false }
        let token=generation;let wasRetry=retry != nil
        busy=true;inFlight=command;error=nil;clearNotice()
        defer { if generation==token { busy=false;inFlight=nil } }
        do {
            let ack=try await GuildDirectoryService.execute(command,owner:current,as:GuildDirectoryAck.self)
            guard generation==token,authorized(current) else { return false }
            try Task.checkCancellation()
            guard ack.ok,ack.guildId.lowercased()==command.guildId?.lowercased() else { throw APIError.invalidResponse }
            retry=nil;revision=UUID();success(command);return true
        } catch {
            guard generation==token,authorized(current) else { return false }
            if error is EncodingError { retry=nil;self.error="Invalid Guild directory request.";revision=UUID();return false }
            switch error as? APIError {
            case .missingAuthToken,.http(401,_),.http(403,_):
                retry=wasRetry ? command : nil
                suspended=true
            case .http(let status,_) where status<500 && status != 408:
                retry=nil
            default: retry=command
            }
            self.error=(error as? APIError)?.errorDescription ?? "The update couldn’t be confirmed. Retry the same request."
            // Success, a definitive failure, or an ambiguous write all require
            // fresh server state; an acknowledgement alone never grants membership.
            revision=UUID()
            return false
        }
    }
}
