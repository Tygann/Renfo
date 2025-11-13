//import Foundation
//
//// MARK: - MerchantStore (NEW)
//// Placeholder for merchant persistence. Implement when Merchant model is ready.
//struct MerchantStore {
//    private let fileURL: URL = {
//        let folder = (try? FileStore.appSupportSubfolder("data")) ?? URL(fileURLWithPath: NSTemporaryDirectory())
//        return folder.appendingPathComponent("merchants.json")
//    }()
//
//    func load() -> [Merchant] {
//        // TODO: replace with real Merchant model when available
//        // For now, return empty array to keep things compiling.
//        return []
//    }
//
//    func save(_ merchants: [Merchant]) {
//        // TODO: implement once Merchant conforms to Codable
//        // let encoder = JSONEncoder()
//        // let data = try? encoder.encode(merchants)
//        // try? data?.write(to: fileURL, options: [.atomic])
//    }
//}
//
//// Temporary stub to avoid compile errors if Merchant is not yet defined.
//// Remove this when your real Merchant model exists.
//struct Merchant: Codable, Identifiable, Hashable {
//    var id: Int
//    var name: String
//}
