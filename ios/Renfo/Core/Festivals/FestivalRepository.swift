import Foundation

actor FestivalRepository {
    static let shared = FestivalRepository()

    private struct FestivalFeedItemDTO: Decodable {
        let id: Int
        let slug: String?
        let name: String?
        let abbreviation: String?
        let address: String?
        let city: String?
        let state: String?
        let stateName: String?
        let zip: StringOrNumber?
        let latitude: DoubleOrString?
        let longitude: DoubleOrString?
        let phone: String?
        let email: String?
        let dateBegin: String?
        let dateEnd: String?
        let timeBegin: String?
        let timeEnd: String?
        let attendance: StringOrNumber?
        let established: StringOrNumber?
        let discontinued: Bool?
        let description: String?
        let website: String?
        let tickets: String?
        let lostAndFound: String?
        let facebook: String?
        let instagram: String?
        let x: String?
        let youtube: String?
        let status: String?
        let modified: String?
        let placeId: String?
        let logoKey: String?
        let badgeKey: String?
        let mapKey: String?
        let campKey: String?
    }

    private struct StringOrNumber: Decodable {
        let stringValue: String?
        let intValue: Int?

        init(from decoder: Decoder) throws {
            let container = try decoder.singleValueContainer()
            if let string = try? container.decode(String.self) {
                let trimmed = string.trimmingCharacters(in: .whitespacesAndNewlines)
                stringValue = trimmed.isEmpty ? nil : trimmed
                intValue = Int(trimmed)
                return
            }
            if let int = try? container.decode(Int.self) {
                stringValue = String(int)
                intValue = int
                return
            }
            if let double = try? container.decode(Double.self) {
                let int = Int(double)
                stringValue = String(int)
                intValue = int
                return
            }
            stringValue = nil
            intValue = nil
        }
    }

    private struct DoubleOrString: Decodable {
        let value: Double?

        init(from decoder: Decoder) throws {
            let container = try decoder.singleValueContainer()
            if let double = try? container.decode(Double.self) {
                value = double
                return
            }
            if let string = try? container.decode(String.self) {
                value = Double(string.trimmingCharacters(in: .whitespacesAndNewlines))
                return
            }
            value = nil
        }
    }

    private let apiClient: APIClient
    private let festivalStore: FestivalStore
    private var inFlight:(id:UUID,force:Bool,task:Task<CachedFestivalFeed,Error>)?

    init(apiClient: APIClient = .shared, festivalStore: FestivalStore = FestivalStore()) {
        self.apiClient = apiClient
        self.festivalStore = festivalStore
    }

    func loadFestivalFeed(forceRefresh: Bool = false) async throws -> CachedFestivalFeed {
        try Task.checkCancellation()
        if let pending=inFlight {
            if forceRefresh && !pending.force {
                // A manual reload must still perform an unconditional
                // request; identical reloads join that single request.
                _=try? await pending.task.value
                try Task.checkCancellation()
                return try await loadFestivalFeed(forceRefresh:true)
            }
            let feed=try await pending.task.value
            try Task.checkCancellation()
            return feed
        }
        let id=UUID()
        // Public catalog reads outlive individual view tasks. A cancelled
        // observer cannot publish, but another active observer can join.
        let task=Task { [self] in
            defer {if inFlight?.id==id {inFlight=nil}}
            return try await fetchFestivalFeed(forceRefresh:forceRefresh)
        }
        inFlight=(id,forceRefresh,task)
        let feed=try await task.value
        try Task.checkCancellation()
        return feed
    }

    private func fetchFestivalFeed(forceRefresh:Bool) async throws -> CachedFestivalFeed {
        let cachedFeed = festivalStore.loadFeed()
        let requestHeaders = forceRefresh ? ["Cache-Control":"no-cache"] :
            (cachedFeed?.etag?.isEmpty == false ? ["If-None-Match":cachedFeed!.etag!] : [:])

        do {
            let response = try await apiClient.request(
                url: RenfoAPIConfig.festivalsURL,
                headers:requestHeaders,cachePolicy:.reloadIgnoringLocalCacheData
            )
            try Task.checkCancellation()

            if response.response.statusCode == 304, let cachedFeed {
                return cachedFeed
            }

            let decoder = JSONDecoder()
            let items = try apiClient.decode([FestivalFeedItemDTO].self, from: response, using: decoder)
            let festivals = items.map(Self.mapFestival(dto:))
            let feed = CachedFestivalFeed(
                festivals: festivals,
                etag: response.response.value(forHTTPHeaderField: "ETag"),
                lastModified: response.response.value(forHTTPHeaderField: "Last-Modified"),
                dataState: response.response.value(forHTTPHeaderField: "X-Renfo-Data-State"),
                dataSource: response.response.value(forHTTPHeaderField: "X-Renfo-Data-Source"),
                staleAsOf: response.response.value(forHTTPHeaderField: "X-Renfo-Stale-As-Of"),
                cachedAt: Date()
            )
            festivalStore.saveFeed(feed)
            return feed
        } catch {
            if Task.isCancelled { throw CancellationError() }
            if var cachedFeed {
                // Preserve the cached bytes/timestamp but distinguish an offline
                // fallback from a successful validation of the current feed.
                cachedFeed.dataState = "stale"
                cachedFeed.dataSource = "local-cache"
                cachedFeed.staleAsOf = cachedFeed.staleAsOf ?? cachedFeed.lastModified
                    ?? ISO8601DateFormatter().string(from: cachedFeed.cachedAt)
                return cachedFeed
            }
            throw error
        }
    }

    func loadFestivals(forceRefresh: Bool = false) async throws -> [Festival] {
        try await loadFestivalFeed(forceRefresh: forceRefresh).festivals
    }

    func cachedFeed() -> CachedFestivalFeed? {
        festivalStore.loadFeed()
    }

    static func findFestival(in festivals: [Festival], routeValue: String?) -> Festival? {
        let normalizedRouteValue = normalizeRouteValue(routeValue)
        guard let normalizedRouteValue else { return nil }

        return festivals.first { festival in
            normalizeRouteValue(festival.slug) == normalizedRouteValue ||
            String(festival.id) == normalizedRouteValue
        }
    }

    static func normalizeRouteValue(_ value: String?) -> String? {
        let normalized = String(value ?? "")
            .trimmingCharacters(in: .whitespacesAndNewlines)
            .lowercased()
        return normalized.isEmpty ? nil : normalized
    }

    private static func mapFestival(dto: FestivalFeedItemDTO) -> Festival {
        Festival(
            id: dto.id,
            slug: trim(dto.slug),
            name: trim(dto.name) ?? "Unknown Festival",
            abbreviation: trim(dto.abbreviation) ?? "",
            address: trim(dto.address),
            city: trim(dto.city),
            state: trim(dto.state) ?? "",
            stateName: trim(dto.stateName) ?? trim(dto.state) ?? "",
            zip: dto.zip?.stringValue,
            latitude: dto.latitude?.value,
            longitude: dto.longitude?.value,
            phone: trim(dto.phone),
            email: trim(dto.email),
            dateBegin: trim(dto.dateBegin),
            dateEnd: trim(dto.dateEnd),
            timeBegin: trim(dto.timeBegin),
            timeEnd: trim(dto.timeEnd),
            attendance: dto.attendance?.intValue,
            established: dto.established?.intValue,
            discontinued: dto.discontinued,
            description: trim(dto.description),
            website: trim(dto.website),
            tickets: trim(dto.tickets),
            lostAndFound: trim(dto.lostAndFound),
            facebook: trim(dto.facebook),
            instagram: trim(dto.instagram),
            x: trim(dto.x),
            youtube: trim(dto.youtube),
//            status: trim(dto.status),
            modified: parseModifiedDate(dto.modified),
            placeId: trim(dto.placeId),
            logoKey: trim(dto.logoKey),
            badgeKey: trim(dto.badgeKey),
            mapKey: trim(dto.mapKey),
            campKey: trim(dto.campKey),
            festival_dates: nil,
            festival_tags: nil
        )
    }

    private static func trim(_ value: String?) -> String? {
        let trimmed = String(value ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
        return trimmed.isEmpty ? nil : trimmed
    }

    private static func parseModifiedDate(_ value: String?) -> Date {
        guard let value = trim(value) else { return Date.distantPast }
        if let date = ISO8601DateFormatter().date(from: value) {
            return date
        }
        return Date.distantPast
    }
}
