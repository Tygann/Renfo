import Foundation
import SwiftUI

actor CountFixture {
    var calls = 0
    var fail = false
    func read(_ id: String) async throws -> [FestivalSubmission] {
        calls += 1
        let fails = fail
        // Deliberately complete after cancellation to exercise generation guards.
        try? await Task.sleep(nanoseconds: 30_000_000)
        if fails { throw APIError.http(statusCode: 403, message: "Denied") }
        return [PendingReviewCountTests.item("pending"), PendingReviewCountTests.item("approved")]
    }
    func deny() { fail = true }
}
@main struct PendingReviewCountTests {
    static func item(_ status: String) -> FestivalSubmission {
        FestivalSubmission(key: "aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa", kind: .edit, festivalID: 1, festivalName: nil, status: status, createdAt: nil, reviewedAt: nil, notes: nil, reviewerNotes: nil, changes: [:], schedule: [:], assets: [])
    }
    @MainActor static func main() async throws {
        let fixture = CountFixture()
        var clock = Date()
        let cache = PendingReviewCountStore(now: { clock }, load: { try await fixture.read($0) })
        await cache.refresh()
        let calls25 = await fixture.calls
        try expect(calls25 == 0 && cache.count == nil, "Guest triggered private read")
        cache.setAccount("account-a", reviewer: true)
        let first = Task { await cache.refresh() }
        let second = Task { await cache.refresh() }
        await first.value; await second.value
        let calls30 = await fixture.calls
        try expect(calls30 == 1 && cache.count == 1, "Concurrent requests not coalesced or status count wrong")
        await cache.refresh()
        let calls32 = await fixture.calls
        try expect(calls32 == 1, "Fresh cache reloaded")
        clock = clock.addingTimeInterval(61)
        await cache.refresh()
        let calls35 = await fixture.calls
        try expect(calls35 == 2, "Expired cache did not refresh")
        print("PASS: guest access, pending-only counts, coalescing and 60-second expiry")
        cache.invalidate()
        let older = Task { await cache.refresh() }
        while await fixture.calls < 3 { try await Task.sleep(nanoseconds: 1_000_000) }
        cache.replace([item("approved")], userID: "account-a")
        await older.value
        try expect(cache.count == 0, "Older count overwrote fresh review queue")
        await cache.refresh()
        let calls44 = await fixture.calls
        try expect(calls44 == 3, "Queue replacement did not refresh TTL")
        print("PASS: fresh queue replacement wins against old in-flight count")
        cache.invalidate()
        let accountRead = Task { await cache.refresh() }
        while await fixture.calls < 4 { try await Task.sleep(nanoseconds: 1_000_000) }
        cache.setAccount(nil, reviewer: false)
        await accountRead.value
        try expect(cache.count == nil, "Signed-out count leaked")
        cache.setAccount("account-b", reviewer: true)
        cache.replace([item("pending")], userID: "account-a")
        try expect(cache.count == nil, "Other user's queue accepted")
        await cache.refresh()
        cache.setAccount("account-b", reviewer: false)
        try expect(cache.count == nil, "Role revocation retained count")
        print("PASS: sign-out, account changes and role revocation invalidate cached results")
        cache.setAccount("account-b", reviewer: true)
        await fixture.deny()
        await cache.refresh()
        try expect(cache.count == nil, "Failed read masqueraded as zero")
        let previous = await fixture.calls
        await cache.refresh()
        let calls65 = await fixture.calls
        try expect(calls65 == previous + 1, "Failure retained a fresh cache")
        print("PASS: read failures hide count and remain retryable")
    }
}
