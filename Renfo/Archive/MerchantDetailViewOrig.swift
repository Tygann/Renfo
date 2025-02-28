import SwiftUI

struct MerchantDetailViewOrig: View {
    let merchant: Merchant

    var body: some View {
        VStack {
            if !merchant.logo.isEmpty {
                Image(merchant.logo)
                    .resizable()
                    .scaledToFit()
                    .frame(height: 200)
            }
            Text(merchant.name)
                .font(.title3)
                .fontWeight(.bold)
                .padding(.bottom, 9)
            Text(merchant.description)
                .font(.body)
                .padding(.bottom)
            if !merchant.email.isEmpty {
                Text("Email: \(merchant.email)")
                    .padding(.bottom)
            }
            if !merchant.phone.isEmpty {
                Text("Phone: \(merchant.phone)")
                    .padding(.bottom)
            }
            if !merchant.website.isEmpty {
                Link("Visit Website", destination: URL(string: merchant.website)!)
                    .padding(.bottom)
            }
            Spacer()
        }
//        .navigationTitle(vendor.name)
    }
}

// MARK: - Preview Provider
#Preview {
    NavigationStack {
        MerchantDetailViewOrig(merchant: Merchant.sample)
    }
}
