import Foundation

// MARK: - Merchant Struct
struct Merchant: Decodable, Identifiable {
    var id: Int?
    var festivalIDs: [String] = [] // Array to link the vendor to multiple festivals
    var name: String
    var description: String
    var logo: String
    var phone: String
    var email: String
    var website: String
    var facebook: String
    var instagram: String
    var x: String
    var youtube: String
}

// MARK: - Sample Merchant
// Extension to provide a sample instance of Merchant for use in SwiftUI previews and testing.
extension Merchant {
    static var sample: Merchant {
        let merchant = Merchant(
            id: 1,
            festivalIDs: ["trf"], // Array to link the vendor to multiple festivals
            name: "TRF DragonSlayer",
            description: "Making History Fashionable",
            logo: "TRFDragonSlayerLogo",
            phone: "1234567890",
            email: "sales@trfdragonslayer.com",
            website: "http://www.trfdragonslayer.com/",
            facebook: "sampleVendorFacebook",
            instagram: "sampleVendorInstagram",
            x: "sampleVendorX",
            youtube: "sampleVendorYouTube"
        )
        return merchant
    }
}
