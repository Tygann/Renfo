import Foundation
import CoreLocation

@main
struct FestivalFeedContractTests {
    static func main() async throws {
        let temp = FileManager.default.temporaryDirectory.appendingPathComponent(UUID().uuidString, isDirectory: true)
        try FileManager.default.createDirectory(at: temp, withIntermediateDirectories: true)
        defer { try? FileManager.default.removeItem(at: temp) }
        let store = FestivalStore(fileURL: temp.appendingPathComponent("fixture-feed.json"))
        let configuration = URLSessionConfiguration.ephemeral
        configuration.protocolClasses = [AccountStubProtocol.self]
        let repository = FestivalRepository(
            apiClient: APIClient(session: URLSession(configuration: configuration)),
            festivalStore: store
        )

        AccountStubProtocol.reset(status: 503, body: "{\"error\":\"fixture offline\"}")
        do {
            _ = try await repository.loadFestivalFeed(forceRefresh: true)
            throw ContractFailure(message: "A first-load failure was reported as an empty feed")
        } catch APIError.http(let status, _) {
            try expect(status == 503, "Initial request failure was lost")
        }

        AccountStubProtocol.reset(body: "[{\"id\":901,\"name\":\"Fixture Festival\"}]")
        let live = try await repository.loadFestivalFeed(forceRefresh: true)
        try expect(live.festivals.map(\.id) == [901] && live.dataState != "stale",
                   "Confirmed live catalog was not accepted")
        guard let saved = store.loadFeed() else { throw ContractFailure(message: "Successful feed not cached") }

        AccountStubProtocol.reset(status: 503, body: "{\"error\":\"fixture offline\"}")
        let stale = try await repository.loadFestivalFeed(forceRefresh: true)
        try expect(stale.festivals.map(\.id) == [901] && stale.dataState == "stale"
                    && stale.dataSource == "local-cache" && stale.staleAsOf != nil,
                   "Failed refresh was not marked as cached data")
        try expect(stale.cachedAt == saved.cachedAt && store.loadFeed()?.dataState != "stale",
                   "Failed refresh rewrote the persisted successful feed")

        AccountStubProtocol.reset(body: "[]")
        let empty = try await repository.loadFestivalFeed(forceRefresh: true)
        try expect(empty.festivals.isEmpty && empty.dataState != "stale", "A confirmed empty response was not accepted")
        AccountStubProtocol.reset(body: "{\"error\":\"not a catalog\"}")
        let malformed = try await repository.loadFestivalFeed(forceRefresh: true)
        try expect(malformed.festivals.isEmpty && malformed.dataState == "stale",
                   "Malformed successful response was confused with a confirmed empty feed")
        // Exact same public feed callers share the actual HTTP request.
        AccountStubProtocol.reset(body:"[{\"id\":901,\"name\":\"Coalesced Festival\"}]")
        async let firstRead=repository.loadFestivalFeed(forceRefresh:true)
        async let secondRead=repository.loadFestivalFeed(forceRefresh:true)
        let (firstShared,secondShared)=try await (firstRead,secondRead)
        try expect(firstShared.festivals.map(\.id)==[901] && secondShared.festivals==firstShared.festivals && AccountStubProtocol.captured().count==1,"Concurrent public catalog loads were not coalesced")
        AccountStubProtocol.reset(body:"[{\"id\":902,\"name\":\"Manual Refresh\"}]")
        let ordinary=Task {try await repository.loadFestivalFeed()}
        while AccountStubProtocol.captured().isEmpty {try await Task.sleep(nanoseconds:1_000_000)}
        async let forcedA=repository.loadFestivalFeed(forceRefresh:true)
        async let forcedB=repository.loadFestivalFeed(forceRefresh:true)
        _=try await ordinary.value
        _=try await (forcedA,forcedB)
        try expect(AccountStubProtocol.captured().count==2,"Manual refresh did not preserve force semantics while sharing identical work")

        let weather=FestivalWeatherService(apiClient:APIClient(session:URLSession(configuration:configuration)))
        let weatherBody=#"{"currentWeather":{"temperature":72,"conditionCode":"Clear","metadata":{"units":"us"}},"forecastDaily":{"metadata":{"units":"us"},"days":[{"forecastStart":"2027-01-01","temperatureMax":76,"temperatureMin":62,"conditionCode":"Clear","precipitationChance":0.1}]}}"#
        AccountStubProtocol.reset(body:weatherBody)
        async let weatherA=weather.fetchForecast(latitude:30,longitude:-97)
        async let weatherB=weather.fetchForecast(latitude:30,longitude:-97)
        let (sunnyA,sunnyB)=try await (weatherA,weatherB)
        try expect(sunnyA==sunnyB && sunnyA.current?.temperature=="72°" && AccountStubProtocol.captured().count==1,"Same-place weather did not share the real request")
        _=try await weather.fetchForecast(latitude:30,longitude:-97)
        try expect(AccountStubProtocol.captured().count==1,"Fresh forecast was not retained")
        AccountStubProtocol.reset(status:503,body:"{}")
        do { _=try await weather.fetchForecast(latitude:31,longitude:-97);throw ContractFailure(message:"Other place reused a stale forecast") }
        catch APIError.http(let code,_) {try expect(code==503,"Weather error was hidden")}
        AccountStubProtocol.reset(body:weatherBody)
        _=try await weather.fetchForecast(latitude:31,longitude:-97)
        try expect(AccountStubProtocol.captured().count==1,"Failed weather lookup poisoned the cache")
        print("PASS: joined public catalog/weather loads; forced refresh and place scoping preserved")

        let imageProbe=ImageAvailabilityProbe(session:URLSession(configuration:configuration))
        let imageURL=URL(string:"https://fixture.invalid/map.png")!
        AccountStubProtocol.reset(status:503,body:"")
        let uncertain=await imageProbe.status(url:imageURL)
        try expect(uncertain == .unknown,"Temporary asset failure was treated as missing")
        AccountStubProtocol.reset(status:200,body:"")
        async let imageA=imageProbe.status(url:imageURL)
        async let imageB=imageProbe.status(url:imageURL)
        let (availableA,availableB)=await (imageA,imageB)
        try expect(availableA == .available && availableB == .available && AccountStubProtocol.captured().count==1,"Asset retry was poisoned or not coalesced")
        let absentURL=URL(string:"https://fixture.invalid/map-absent.png")!
        AccountStubProtocol.reset(status:404,body:"")
        let absent=await imageProbe.status(url:absentURL)
        let absentAgain=await imageProbe.status(url:absentURL)
        try expect(absent == .missing && absentAgain == .missing && AccountStubProtocol.captured().count==1,"Definite missing asset was not cached")
        print("PASS: only authoritative image availability cached; transient failures recover")
        // The same production predicate used by the list and MapKit includes
        // sorted/grouped/favorite inputs unchanged, and handles cached feeds.
        var ash=Festival.sample;ash.id=10;ash.name="Ashen Faire";ash.city="Denton";ash.state="TX";ash.stateName="TX"
        ash.dateBegin="2099-01-01";ash.dateEnd="2099-02-01";ash.discontinued=false
        var birch=ash;birch.id=11;birch.name="Birch Faire";birch.city="Salem";birch.state="Oregon";birch.stateName="Oregon"
        birch.dateBegin="2000-01-01";birch.dateEnd="2000-02-01"
        var closedFaire=birch;closedFaire.id=12;closedFaire.name="Closed Faire";closedFaire.city=nil;closedFaire.state="WA";closedFaire.stateName="Washington";closedFaire.discontinued=true
        let catalog=[ash,birch,closedFaire]
        func IDs(_ query:String, hide:Bool=false)->[Int] {FestivalCatalogFilter.visible(catalog,query:query,hideDiscontinued:hide).map(\.id)}
        try expect(IDs("  dEnToN  ")==[10] && IDs("TX Texas")==[10],"City, state code/full-name or trim/case search failed")
        try expect(IDs("OR Oregon")==[11],"Full state code normalization failed")
        try expect(IDs("Upcoming")==[10] && IDs("Inactive")==[11] && IDs("Discontinued")==[12],"Visible status match failed")
        try expect(IDs("active")==[11],"Literal web substring semantics must also match Inactive")
        try expect(IDs("Ashen Faire Denton")==[10] && IDs("Denton Ashen").isEmpty,"Web's contiguous field-order search changed")
        try expect(IDs(" \n ")==[10,11,12] && IDs("missing").isEmpty,"Whitespace or empty query failed")
        try expect(IDs("Discontinued",hide:true).isEmpty && IDs("",hide:true)==[10,11] && IDs("")==[10,11,12],"Reversible hide filter failed")
        try expect(FestivalCatalogFilter.visible([closedFaire],query:"",hideDiscontinued:true).isEmpty && catalog.count==3,"Hidden-all filter modified the published catalog")
        print("PASS: native search parity and reversible discontinued catalog filter")
        let origin = CLLocationCoordinate2D(latitude: 0, longitude: 0)
        var nearby = Festival.sample
        nearby.id = 2; nearby.name = "Same"; nearby.latitude = 0; nearby.longitude = 0
        var tied = nearby; tied.id = 1
        var far = nearby; far.id = 3; far.name = "Far"; far.latitude = 1
        var missing = nearby; missing.id = 4; missing.name = "A Missing"; missing.latitude = nil
        var invalid = nearby; invalid.id = 5; invalid.name = "Invalid"; invalid.latitude = 91
        let festivals = [missing, nearby, far, invalid, tied]
        try expect(FestivalDistance.sorted(festivals, from: origin).map(\.id) == [1, 2, 3, 4, 5], "Distance order, ties or unknown-last failed")
        try expect(FestivalDistance.sorted(festivals, from: nil).map(\.id) == [4, 3, 5, 1, 2], "Unknown location must use deterministic name order")
        try expect(abs((FestivalDistance.miles(from: origin, to: far.coordinate) ?? 0) - 69.0934) < 0.001, "Straight-line distance mismatch")
        try expect(FestivalDistance.miles(from: origin, to: invalid.coordinate) == nil, "Invalid latitude accepted")
        try expect(FestivalDistance.label(miles: 0, locale: Locale(identifier: "en_US")) == "<0.1 mi", "Zero distance lost")
        try expect(FestivalDistance.label(miles: 1, locale: Locale(identifier: "fr_FR")) == "1,6 km", "Metric locale ignored")
        try expect(FestivalDistance.label(miles: nil) == nil, "Unknown distance fabricated")
        let day=DateFormatter();day.calendar=Calendar.current;day.locale=Locale(identifier:"en_US_POSIX");day.dateFormat="yyyy-MM-dd"
        nearby.dateBegin=day.string(from:Date().addingTimeInterval(-172800))
        nearby.dateEnd=day.string(from:Date().addingTimeInterval(172800));nearby.discontinued=false
        tied=nearby;tied.id=1
        var second=nearby;second.id=6;second.latitude=0.005
        far=nearby;far.id=3;far.latitude=1
        missing=nearby;missing.id=4;missing.latitude=nil
        invalid=nearby;invalid.id=5;invalid.latitude=91
        var closed=nearby;closed.id=7;closed.dateBegin="2000-01-01";closed.dateEnd="2000-01-02"
        var discontinued=nearby;discontinued.id=8;discontinued.discontinued=true
        var justOutside=nearby;justOutside.id=9;justOutside.latitude=0.015
        var justInside=nearby;justInside.id=10;justInside.latitude=0.014
        let candidates=FestivalNearbyCheckIn.candidates([second,far,closed,nearby,tied,invalid,missing,discontinued,justOutside,justInside],from:origin)
        try expect(candidates.map(\.id)==[1,2,6,10],"Nearby discovery must shortlist active valid coordinates within one mile, nearest first")
        try expect(FestivalNearbyCheckIn.candidates([nearby],from:.init(latitude:91,longitude:0)).isEmpty,"Invalid user fix cannot produce a candidate")
        try expect(!FestivalNearbyCheckIn.hasCheckInLocation(discontinued) && !FestivalNearbyCheckIn.hasCheckInLocation(missing),"Unavailable facilities must not offer a detail check-in")
        print("PASS: nearby check-in advisory radius, status, invalid coordinate and deterministic tie ordering")
        print("PASS: catalog straight-line distance and stable ordering")
        // Exercise the actual public place resolver with a deterministic provider.
        let lookup = GeocodeFixture()
        let resolver = FestivalPlaceResolver(lookup: { await lookup.resolve($0) })
        var addressA = Festival.sample
        addressA.latitude = nil; addressA.longitude = nil; addressA.address = "Fixture Address A"
        let addressAValue = addressA
        async let mapLookup = resolver.resolveCoordinate(for: addressAValue)
        async let detailLookup = resolver.resolveCoordinate(for: addressAValue)
        let (mapResult, detailResult) = await (mapLookup, detailLookup)
        let initialCalls = await lookup.count
        try expect(initialCalls == 1 && mapResult?.latitude == 31 && detailResult?.latitude == 31,
                   "Concurrent map/detail place resolution duplicated work")
        var addressB = addressA; addressB.address = "Fixture Address B"
        try expect(resolver.lookupKey(for: addressA) != resolver.lookupKey(for: addressB), "Address correction did not invalidate place key")
        let corrected = await resolver.resolveCoordinate(for: addressB)
        let old = await resolver.resolveCoordinate(for: addressA)
        let correctedCalls = await lookup.count
        try expect(corrected?.latitude == 32 && old?.latitude == 31 && correctedCalls == 2, "Address correction reused stale cached geography")
        var published = addressB; published.latitude = 35; published.longitude = -90
        let exact = await resolver.resolveCoordinate(for: published)
        let publishedCalls = await lookup.count
        try expect(exact?.latitude == 35 && publishedCalls == 2 && resolver.lookupKey(for: published) != resolver.lookupKey(for: addressB),
                   "Published coordinates did not override the geocode")
        var retry = addressA; retry.address = "Fixture Retry"
        let firstFailure = await resolver.resolveCoordinate(for: retry)
        let recovered = await resolver.resolveCoordinate(for: retry)
        try expect(firstFailure == nil && recovered?.latitude == 31, "Transient geocode error was cached as a permanent miss")
        var canceled = addressA; canceled.address = "Fixture Canceled"
        let canceledValue = canceled
        let beforeCancel = await lookup.count
        let waiter = Task { await resolver.resolveCoordinate(for: canceledValue) }
        while await lookup.count == beforeCancel { try await Task.sleep(nanoseconds: 1_000_000) }
        waiter.cancel()
        let canceledResult = await waiter.value
        let other = await resolver.resolveCoordinate(for: canceledValue)
        try expect(canceledResult == nil && other != nil, "Canceled caller published a location or spoiled same-place lookup")
        print("PASS: place resolution coalescing, address identity, published coordinates, transient recovery and cancellation")
        let schedule = FestivalScheduleRepository(client: APIClient(session: URLSession(configuration: configuration)))
        let scope = FestivalScheduleScope(festivalID: 901, catalogRevision: Date(timeIntervalSince1970: 1))
        AccountStubProtocol.reset(body: "{\"items\":[],\"scheduleVersion\":14,\"nextOffset\":null}")
        async let visitorA = schedule.visitorSchedule(scope: scope)
        async let visitorB = schedule.visitorSchedule(scope: scope)
        let (emptyA, emptyB) = try await (visitorA, visitorB)
        try expect(emptyA.season == nil && emptyB.openings.isEmpty && AccountStubProtocol.captured().count == 1,
                   "Concurrent public schedule reads did not coalesce or confused confirmed empty")
        _ = try await schedule.collection(festivalID: 901)
        try expect(AccountStubProtocol.captured().count == 2, "Editing version preflight was inappropriately cached")
        let newRevision = FestivalScheduleScope(festivalID: 901, catalogRevision: Date(timeIntervalSince1970: 2))
        AccountStubProtocol.reset(status: 503, body: "{\"error\":\"fixture schedule unavailable\"}")
        do {
            _ = try await schedule.visitorSchedule(scope: newRevision)
            throw ContractFailure(message: "New catalog revision reused previous empty schedule")
        } catch APIError.http(let status, _) {
            try expect(status == 503, "Schedule refresh error was mistaken for an empty schedule")
        }
        AccountStubProtocol.reset(body: "{\"items\":[],\"scheduleVersion\":15,\"nextOffset\":null}")
        _ = try await schedule.visitorSchedule(scope: newRevision)
        try expect(AccountStubProtocol.captured().count == 1, "Schedule error poisoned later retry")
        print("PASS: public schedule coalescing, fresh editing versions, revision and retry")
        print("PASS: initial failure, live catalog, cached offline fallback, recovery and malformed feed")
    }
}

private actor GeocodeFixture {
    private var requests: [String] = []
    var count: Int { requests.count }
    func resolve(_ query: String) async -> CLLocationCoordinate2D? {
        requests.append(query)
        let attempt = requests.filter { $0 == query }.count
        try? await Task.sleep(nanoseconds: 60_000_000)
        if query.contains("Retry"), attempt == 1 { return nil }
        return CLLocationCoordinate2D(latitude: query.contains("Address B") ? 32 : 31, longitude: -90)
    }
}
