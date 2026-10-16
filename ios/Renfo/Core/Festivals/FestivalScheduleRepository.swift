import Foundation

actor FestivalScheduleRepository {
    static let shared = FestivalScheduleRepository()
    private let client: APIClient

    init(client: APIClient = .shared) {
        self.client = client
    }

    struct Collection: Decodable, Sendable {
        let scheduleVersion: Int
        var items: [FestivalSeason]
        let nextOffset: Int?
    }

    func collection(festivalID: Int) async throws -> Collection {
        var result: Collection?
        var offset = 0
        while true {
            try Task.checkCancellation()
            let url = RenfoAPIConfig.apiBaseURL.appending(path: "api/v1/festivals/\(festivalID)/seasons")
            var components = URLComponents(url: url, resolvingAgainstBaseURL: false)!
            components.queryItems = [URLQueryItem(name: "limit", value: "100"), URLQueryItem(name: "offset", value: String(offset))]
            let response = try await client.request(url: components.url!, headers: ["Cache-Control": "no-cache"])
            let page = try client.decode(Collection.self, from: response)
            if var prior = result {
                guard prior.scheduleVersion == page.scheduleVersion else { throw APIError.invalidResponse }
                prior.items.append(contentsOf: page.items)
                result = prior
            } else { result = page }
            guard let next = page.nextOffset else { return result! }
            guard next > offset else { throw APIError.invalidResponse }
            offset = next
        }
    }

    func seasons(festivalID: Int) async throws -> [FestivalSeason] {
        try await readAll(path: "api/v1/festivals/\(festivalID)/seasons")
    }

    func openings(seasonID: UUID) async throws -> [FestivalOpening] {
        try await readAll(path: "api/v1/seasons/\(seasonID.uuidString)/dates")
    }

    private func readAll<Item: Decodable & Sendable>(path: String) async throws -> [Item] {
        var result: [Item] = []
        var offset = 0
        while true {
            try Task.checkCancellation()
            var components = URLComponents(url: RenfoAPIConfig.apiBaseURL.appending(path: path), resolvingAgainstBaseURL: false)!
            components.queryItems = [URLQueryItem(name: "limit", value: "100"), URLQueryItem(name: "offset", value: String(offset))]
            let response = try await client.request(url: components.url!, headers: ["Cache-Control": "no-cache"])
            let page = try client.decode(FestivalSchedulePage<Item>.self, from: response)
            result.append(contentsOf: page.items)
            guard let next = page.nextOffset else { return result }
            guard next > offset else { throw APIError.invalidResponse }
            offset = next
        }
    }
}
