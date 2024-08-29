import SwiftUI

struct MerchantView: View {
    @State private var merchants: [Merchant] = []
    var festivalID: String?

    var body: some View {
        List(merchants) { merchant in
            NavigationLink(destination: MerchantDetailView(merchant: merchant)) {
                HStack {
                    if !merchant.logo.isEmpty {
                        Image(merchant.logo)
                            .resizable()
                            .scaledToFit()
                            .frame(width: 40, height: 40)
                    }
                    Text(merchant.name)
                }
            }
        }
        .navigationTitle("Merchants")
        .onAppear {
//            fetchVendors()
        }
    }

//    private func fetchVendors() {
//        FirestoreService().fetchAllVendors { fetchedVendors in
//            DispatchQueue.main.async {
//                if let festivalID = festivalID {
//                    let festivalIDLowercased = festivalID.lowercased()
//                    self.vendors = fetchedVendors.filter { vendor in
//                        let vendorFestivalIDsLowercased = vendor.festivalIDs.map { $0.lowercased() }
//                        return vendorFestivalIDsLowercased.contains { $0 == festivalIDLowercased }
//                    }
//                } else {
//                    self.vendors = fetchedVendors
//                }
//            }
//        }
//    }
}

// MARK: - Preview Provider
#Preview {
    NavigationStack {
        MerchantView(festivalID: "trf")
    }
}














//import Foundation
//import SwiftUI
//
//struct VendorListView: View {
//    var festivalID: String?
//    var vendors: [VendorData] = [trfDragonSlayer] // Add all vendors here
//
//    var filteredVendors: [VendorData] {
//        if let festivalID = festivalID {
//            return vendors.filter { $0.festivalIDs.contains(festivalID) }
//        } else {
//            return vendors
//        }
//    }
//
//    var body: some View {
//            List(filteredVendors, id: \.name) { vendor in
//                NavigationLink(destination: VendorView(vendor: vendor)) {
//                    HStack {
//                        Image(vendor.logoImageName)
//                            .resizable()
//                            .scaledToFit()
//                            .frame(width: 40, height: 40)
//                        Text(vendor.name)
//                    }
//                }
//            }
//        .navigationTitle("Vendors")
//        .navigationTitle(festivalID != nil ? "\(festivalID!) Vendors" : "Vendors")
//        .navigationBarTitleDisplayMode(festivalID != nil ? .inline : .large)
//    }
//}
//
//// MARK: - Preview Provider
//struct VendorListView_Previews: PreviewProvider {
//    static var previews: some View {
//        NavigationStack {
//            VendorListView()
////            VendorListView(festivalID: "TRF")
//        }
//    }
//}
