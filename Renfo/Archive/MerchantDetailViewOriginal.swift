import SwiftUI

struct MerchantDetailViewOriginal: View {
    let merchant: Merchant
    
    var body: some View {
        VStack {
            // MARK: - Header
            ZStack {
                // (1) Blurred profile image for background
                Image(merchant.logo)
                    .resizable()
                    .aspectRatio(contentMode: .fill)
                    .blur(radius: 32)
                
                // (2) Overlayed content
                VStack {
                    // (2a) clipped profile image for display
                    Image(merchant.logo)
                        .resizable()
                        .aspectRatio(contentMode: .fill)
                        .frame(width: 200, height: 200)
                        .clipShape(Circle())
                        .shadow(radius: 3)
                    
                    // (2b) Text content
                    Text(merchant.name)
//                        .fontDesign(.rounded)
                        .font(.title)
                        .fontWeight(.bold)
                        .blendMode(.destinationOut)
                    
                    Text(merchant.description)
                        .font(.callout)
                        .foregroundStyle(.fill)
                }
                .frame(maxWidth: .infinity, maxHeight: .infinity, alignment: .center)
                .background(.regularMaterial)
                .compositingGroup()
            }
            .overlay(Divider(), alignment: .bottom)
            .frame(height: 300)
            
            // MARK: - Body
            Form {
                Section(header: Text("")) {
                    // Phone Number Row
                    HStack {
                        Text("Phone")
                            .foregroundColor(.gray)
                        Spacer()
                        Button(action: {
                            if let url = URL(string: "tel:\(merchant.phone.filter { $0.isNumber })") {
                                UIApplication.shared.open(url)
                            }
                        }) {
//                            Text(merchant.phone)
                            Text(merchant.phone.formattedPhoneNumber())
                                .foregroundColor(.blue)
                                .multilineTextAlignment(.trailing)
                        }
                    }
                    
                    // Email Row
                    HStack {
                        Text("Email")
                            .foregroundColor(.gray)
                        Spacer()
                        Link(destination: URL(string: "mailto:\(merchant.email)")!) {
                            Text(merchant.email)
                                .foregroundColor(.blue)
                                .multilineTextAlignment(.trailing)
                        }
                    }
                    
                    // Website Row
                    HStack {
                        Text("Website")
                            .foregroundColor(.gray)
                        Spacer()
                        Link(merchant.website, destination: URL(string: merchant.website)!)
                            .multilineTextAlignment(.trailing)
                    }
                }
            }
        }
        .fontDesign(.rounded)
    }
}

#Preview {
    NavigationStack {
        MerchantDetailViewOriginal(merchant: Merchant.sample)
    }
}

extension String {
    func formattedPhoneNumber() -> String {
        let cleanedNumber = self.filter { $0.isNumber }
        guard cleanedNumber.count == 10 else { return self }
        let areaCode = cleanedNumber.prefix(3)
        let centralOfficeCode = cleanedNumber.dropFirst(3).prefix(3)
        let lineNumber = cleanedNumber.suffix(4)
        return "(\(areaCode)) \(centralOfficeCode)-\(lineNumber)"
    }
}
