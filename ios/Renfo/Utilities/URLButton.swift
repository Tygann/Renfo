import SwiftUI

private func normalizedExternalURL(_ value: String?) -> URL? {
    let raw = String(value ?? "").trimmingCharacters(in: .whitespacesAndNewlines)
    guard raw.isEmpty == false else { return nil }

    let candidate: String
    if raw.contains("://") || raw.hasPrefix("mailto:") || raw.hasPrefix("tel:") {
        candidate = raw
    } else {
        candidate = "https://\(raw)"
    }

    guard let url = URL(string: candidate) else { return nil }
    let allowedSchemes = ["http", "https", "mailto", "tel"]
    guard let scheme = url.scheme?.lowercased(), allowedSchemes.contains(scheme) else {
        return nil
    }
    return url
}

private func openExternalURL(_ value: String?) {
    guard let url = normalizedExternalURL(value), UIApplication.shared.canOpenURL(url) else {
        return
    }
    UIApplication.shared.open(url)
}

struct URLButton: View {
    let label: String
    let systemImage: String
    let urlString: String

    var body: some View {
        Button(action: {
            openExternalURL(urlString)
        }) {
            Label(label, systemImage: systemImage)
        }
        .buttonStyle(PlainButtonStyle())
    }
}

struct URLButtonCustom: View {
    let label: String
    let image: Image
    let urlString: String

    var body: some View {
        Button(action: {
            openExternalURL(urlString)
        }) {
            Label {
                Text(label)
            } icon: {
                image
            }
        }
        .buttonStyle(PlainButtonStyle())
    }
}

struct SocialLabelButton: View {
    let label: String
    let image: Image
    let handle: String
    let urlString: String

    var body: some View {
        Button(action: {
            openExternalURL(urlString)
        }) {
            HStack {
                Label {
                    Text(handle)
                        .foregroundColor(.primary)
                        .lineLimit(1)
                } icon: {
                    image
                }
                Spacer()
                Image(systemName: "chevron.up")
                    .foregroundStyle(.placeholder)
                    .foregroundColor(.primary)
                    .fontWeight(.bold)
                    .rotationEffect(.degrees(45))
                    .font(.system(size: 13))
            }
        }
    }
}

struct SocialButton: View {
    let image: Image
    let url: String

    var body: some View {
//        Button(action: {
//            openExternalURL(url)
//        }) {
//            Label {
//                Text("")
//            } icon: {
//                image
//               
//            }
//        }
      
      Button(action: {openExternalURL(url)}, label: {
          image
              .resizable()
              .scaledToFit()
              .frame(width: 25, height: 25)
              .padding(5.5)
      })
      .buttonStyle(.borderedProminent)
      .buttonBorderShape(.circle)
      .tint(.white.opacity(0.15))
      .foregroundStyle(.white)
      
    }
}

struct URLButtonInApp: View {
    let label: String
    let systemImage: String
    let urlString: String

    @State private var showingSafariView = false
    @State private var normalizedURL: URL?

    var body: some View {
        Button(action: {
            normalizedURL = normalizedExternalURL(urlString)
            showingSafariView = normalizedURL != nil
        }) {
            Label {
                Text(label)
                    .foregroundColor(.primary)
            } icon: {
                Image(systemName: systemImage)
            }
        }
        .fullScreenCover(isPresented: $showingSafariView) {
            if let normalizedURL {
                SafariView(url: normalizedURL)
                    .ignoresSafeArea()
            }
        }
    }
}
