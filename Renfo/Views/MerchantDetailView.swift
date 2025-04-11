import SwiftUI

struct MerchantDetailView: View {
    let merchant: Merchant
    
    var body: some View {
        VStack {
            headerSection
            Form {
                detailsSection
                socialSection
            }
        }
        .scrollBounceBehavior(.basedOnSize, axes: [.vertical])
        .fontDesign(.rounded)
//        .listSectionSpacing(.compact)
//        .safeAreaInset(edge: .top) {
//            headerSection
////                .background(Color.white)
////                .background(.ultraThinMaterial)
//        }
    }
    
    // MARK: - Header Section
    private var headerSection: some View {
        ZStack {
            // (1) Blurred profile image for background
//            Image(merchant.logo)
//            Image("Icon")
            Image("TRFDragonSlayerLogo")
                .resizable()
                .aspectRatio(contentMode: .fill)
                .blur(radius: 32)
            
            // (2) Overlayed content
            VStack {
                // (2a) clipped profile image for display
//                Image(merchant.logo)
//                Image("Icon")
                Image("TRFDragonSlayerLogo")
                    .resizable()
                    .aspectRatio(contentMode: .fill)
                    .frame(width: 200, height: 200)
                    .clipShape(Circle())
                    .shadow(radius: 3)
                
                // (2b) Text content
                Text(merchant.name)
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
        .frame(height: 350)
        .fontDesign(.rounded)
//        .listRowInsets(EdgeInsets())
    }
    
    // MARK: - Details Section
    private var detailsSection: some View {
        Group {
            Section {
//            Section(header: Text("")) {
                // Category
                HStack {
                    Text("Category")
                        .foregroundColor(.gray)
                    Spacer()
                    Text("Vendor")
                        .multilineTextAlignment(.trailing)
                }
            }
            
            Section {
//            Section(header: Text("")) {
                // Phone Number
                HStack {
                    Text("Phone")
                        .foregroundColor(.gray)
                    Spacer()
                    Button(action: {
                        if let url = URL(string: "tel:\(merchant.phone.filter { $0.isNumber })") {
                            UIApplication.shared.open(url)
                        }
                    }) {
//                        Text(merchant.phone)
                        Text(merchant.phone.formattedPhoneNumber())
                            .foregroundColor(.blue)
                            .multilineTextAlignment(.trailing)
                    }
                }
                
                // Email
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
                
                // Website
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
    
    // MARK: - Socials Section
    private var socialSection: some View {
        Section {
            // Social Buttons
            HStack {
                // Facebook
                if let facebookHandle = merchant.facebook, !facebookHandle.isEmpty {
                    SocialButton(image: Image("facebook"), url: "https://www.facebook.com/\(facebookHandle)")
                }
                
                // Instagram
                if let instagramHandle = merchant.instagram, !instagramHandle.isEmpty {
                    SocialButton(image: Image("instagram"), url: "https://www.instagram.com/\(instagramHandle)")
                }
                
                // X
                if let xHandle = merchant.x, !xHandle.isEmpty {
                    SocialButton(image: Image("x"), url: "https://www.x.com/\(xHandle)")
                }
                
                // YouTube
                if let youtubeHandle = merchant.youtube, !youtubeHandle.isEmpty {
                    SocialButton(image: Image("youtube"), url: "https://www.youtube.com/\(youtubeHandle)")
                }
            }
        }
        .frame(maxWidth: .infinity)
        .listRowBackground(Color.clear)
        .listRowSeparator(.hidden)
    }
}

#Preview {
    NavigationStack {
        MerchantDetailView(merchant: Merchant.sample)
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
