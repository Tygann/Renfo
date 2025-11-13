import SwiftUI
import SDWebImageSwiftUI
import MapKit

// MARK: - Map View
struct MapViewTabs: View {
    // Environment and State Variables
    @EnvironmentObject var dataManager: DataManager
    @Environment(\.horizontalSizeClass) var horizontalSizeClass
    @StateObject private var locationManager = LocationManager()
    @State private var position = MapCameraPosition.automatic
    @State private var isHybridStyle = false
    @State private var selectedFestival: Festival?
    @State private var isSheetPresented = false
    @State private var isCenteredOnUser = false
    @State private var searchText = ""
//    @Binding var searchText: String
    @State private var showFullDetails = false
    @State private var scrollOffset: CGFloat = 0
    @State private var detent: PresentationDetent = .height(200)
    
    // Observed Objects
    @ObservedObject private var favoritesManager = FavoritesManager.shared
    
    // Computed Properties
    private var festivals: [Festival] { dataManager.festivals }
    private var filteredFestivals: [Festival] {
        searchText.isEmpty ? festivals : festivals.filter { $0.name.localizedCaseInsensitiveContains(searchText) }
    }

    // MARK: - View Body
    var body: some View {
        NavigationStack {
            map
                .searchable(text: $searchText)
                .searchToolbarBehavior(.minimize)
                .searchPresentationToolbarBehavior(.avoidHidingContent)
                .toolbar {
//                    // Settings Button
//                    ToolbarItem(placement: .primaryAction) {
//                        Button(action: {
////                        showSettingsView.toggle()
//                        }) {
//                            Image(systemName: "person.crop.circle.fill")
//                                .symbolRenderingMode(.palette)
//                                .foregroundStyle(.primary, .clear)
//                                .scaleEffect(1.5)
//                        }
//                    }
                    
//                    ToolbarItem(placement: .bottomBar){
//                        Button("Search"){}
//                    }
                    
                    ToolbarSpacer(.flexible, placement: .bottomBar)
                    
                    // Search Button
                    DefaultToolbarItem(kind: .search, placement: .bottomBar)
                }
//                .ignoresSafeArea(edges: .all)
                .ignoresSafeArea(.keyboard)
                .sheet(isPresented: $isSheetPresented) {
                    if let festival = selectedFestival {
                        NavigationStack {
                            Group {
                                if showFullDetails {
                                    FestivalDetailView(festival: festival)
                                } else {
                                    festivalPreview(festival: festival)
                                }
                            }
                            .toolbar {
                                ToolbarItem(placement: .navigationBarLeading) {
                                    // Close Button
                                    Button(role: .close) {
                                        selectedFestival = nil
                                        detent = .height(200)
                                        showFullDetails = false
                                    }
                                }
                            }
                        }
//                        .presentationBackground(.clear)
                        .presentationBackgroundInteraction(.enabled)
                        .presentationDetents([.height(200), .large], selection: $detent)
//                        // MARK: iPad Only Modifiers
//                        .if(horizontalSizeClass == .regular) { view in
//                            view
//                                .presentationDetents([.height(316), .large], selection: $detent)
//                        }
//
//                        // MARK: iPhone Only Modifiers
//                        .if(horizontalSizeClass != .regular) { view in
//                            view
//                                .presentationDetents([.height(194), .large], selection: $detent)
//                        }
                        
                        .onChange(of: detent) { oldValue, newValue in
                            withAnimation {
                                if newValue == .large {
                                    // Show or hide UI as you need
                                    showFullDetails = true
                                } else {
                                    showFullDetails = false
                                }
                            }
                        }
//                        .presentationDetents([.fraction(0.99)])
//                        .presentationDetents([.height(194), .medium, .large])

//                        .presentationDetents([.height(194), .large])
//                        .presentationStyle(.pageSheet)
//                        .presentationDetents([.medium])
//                        .presentationSizing(.form)
                    }
                    
                }
                .onChange(of: position) { _, newPosition in
                    // Update isCenteredOnUser when the camera position changes
                    updateIsCenteredOnUser()
                }
                .onChange(of: selectedFestival) { oldFestival, newFestival in
                    isSheetPresented = newFestival != nil
                }
//                .overlay(alignment: .topTrailing) {
                .safeAreaBar(edge: .top, alignment: .trailing) {
                    VStack {
                        // Settings Button
                        Button(action: {
//                        showSettingsView.toggle()
                        }) {
                            Image(systemName: "person.crop.circle.fill")
                        }
                        .symbolRenderingMode(.palette)
                        .foregroundStyle(.primary, .clear)
                        .font(.largeTitle)
                        .padding(.vertical, 2)
                        .padding(.horizontal, 2)
//                        .buttonStyle(.glass)
                        .glassEffect(.regular.interactive(), in: .circle)

                        // Map buttons
                        mapButtons
                    }
                    .padding()
                }
//                .backgroundExtensionEffect()
        }
    }
    
    // MARK: - Map Components
    private var map: some View {
        Map(position: $position, selection: $selectedFestival) {
            // ForEach to iterate through filtered festivals and place markers
            ForEach(filteredFestivals) { festival in
                if let latitude = festival.latitude, let longitude = festival.longitude {
                    Marker(festival.name, systemImage: "crown.fill", coordinate: CLLocationCoordinate2D(latitude: latitude, longitude: longitude))
                        .tag(festival)
                        .tint(festival.festivalStatus == .active ? .green : .red)
//                        .tint(favoritesManager.isFavorite(festivalID: festival.id) ? .yellow : (festival.festivalStatus == "Active" ? .green : .red))
                }
            }
            UserAnnotation()
                .mapItemDetailSelectionAccessory(.callout)
        }
        .mapFeatureSelectionAccessory(.callout)
        .mapStyle(isHybridStyle ? .hybrid(elevation: .realistic) : .standard)
        .mapControls {
            MapCompass()
            MapPitchToggle()
//            MapUserLocationButton()
        }
    }

    // MARK: - Map Style & Location Buttons
    private var mapButtons: some View {
        VStack {
            // Map Style Button
            Button("Map Style", systemImage: isHybridStyle ? "globe.americas.fill" : "square.2.layers.3d.fill") {
                isHybridStyle.toggle()
            }
            .frame(width: 46, height: 46)
            
            // Location Button
            Button("Location", systemImage: isCenteredOnUser ? "location.fill" : "location") {
                withAnimation {
                    if isCenteredOnUser {
                        position = .automatic
                    } else {
                        centerOnUserLocation()
                    }
                    selectedFestival = nil
                }
            }
            .frame(width: 46, height: 46)
        }
        .glassEffect(.regular.interactive())
        .labelStyle(.iconOnly)
        .font(.title3)
        .foregroundStyle(Color.primary)
        .symbolRenderingMode(.hierarchical)
    }
    
    // MARK: - Festival Preview Sheet
    private func festivalPreview(festival: Festival) -> some View {
//        VStack {
//            Spacer()
            VStack {
                LogoImage(festival: festival)
                    .frame(width: 150, height: 150)
                    .clipShape(Circle())

                Text(festival.name)
                    .foregroundColor(.white)
                    .fontDesign(.rounded)
                    .font(.title3)
                    .fontWeight(.bold)
                    .padding(.horizontal)
                    .minimumScaleFactor(0.5) // Allows text to scale down
                    .lineLimit(1) // Ensures text stays on one line
            }
            .padding()
            .frame(maxWidth: .infinity)
            .frame(maxHeight: .infinity)
            .ignoresSafeArea(edges: .top)
//            .frame(maxWidth: horizontalSizeClass == .compact ? .infinity : 400)
//            .frame(height: 200)

       
//            .background(.ultraThinMaterial)
//            .glassEffect(in: .rect)
//            .clipShape(RoundedRectangle(cornerRadius: 30, style: .continuous))
//            .shadow(color: Color.black.opacity(0.2), radius: 20)
//            .overlay(
//                RoundedRectangle(cornerRadius: 10, style: .continuous)
//                    .stroke(.ultraThinMaterial, lineWidth: 1)
//            )
//            .toolbar {
//                Button("close", systemImage: "xmark") {
//                    selectedFestival = nil
//                }
//            }
//            .overlay(alignment: .topLeading) {
//                // Close Button
//
//                Button(action: {
//                    selectedFestival = nil
//                }) {
//                    Image(systemName: "xmark")
////                            .font(.system(size: 15, weight: .bold))
//                        .bold()
////                            .foregroundStyle(.secondary)
//                        .tint(.secondary)
////                            .padding(.vertical, 5)
//                        .padding()
//                }
//                .glassEffect(in: .circle)
//                .padding(10)
//            }
//            .overlay(alignment: .topTrailing) {
//                // Learn More Button
//                Button(action: {
//                    isSheetPresented = true
//                }) {
//                    Image(systemName: "info")
////                        .font(.system(size: 15, weight: .bold))
//                        .bold()
////                        .foregroundStyle(.blue)
//                        .tint(.blue)
////                        .padding(.vertical, 5)
//                        .padding()
//                }
//                .glassEffect(in: .circle)
//                .padding(10)
//            }
//        }
//        .padding()
    }
    
    // MARK: - Center on User Location
    private func centerOnUserLocation() {
        if let userLocation = locationManager.userLocation {
            withAnimation {
                position = .region(MKCoordinateRegion(
//                    center: userLocation,
                    center: userLocation.coordinate, // Use .coordinate to get CLLocationCoordinate2D
                    span: MKCoordinateSpan(latitudeDelta: 5, longitudeDelta: 5)
                ))
                isCenteredOnUser = true
            }
        }
    }
    
    // MARK: - Center on Selected Festival
    private func selectFestival(_ festival: Festival) {
        selectedFestival = festival
        if let latitude = festival.latitude, let longitude = festival.longitude {
            withAnimation {
                position = .region(MKCoordinateRegion(
                    center: CLLocationCoordinate2D(latitude: latitude, longitude: longitude),
                    span: MKCoordinateSpan(latitudeDelta: 0.05, longitudeDelta: 0.05)
                ))
            }
        }
    }
    
    // MARK: - Check Map Location
    private func updateIsCenteredOnUser() {
        if let userLocation = locationManager.userLocation {
            if position == .region(MKCoordinateRegion(
//                center: userLocation,
                center: userLocation.coordinate,
                span: MKCoordinateSpan(latitudeDelta: 5, longitudeDelta: 5)
            )) {
                isCenteredOnUser = true
            } else {
                isCenteredOnUser = false
            }
        }
    }
}

// MARK: - Preview Provider
#Preview {
//    @Previewable @State var searchText = ""
    MapViewTabs()
//    MapView(searchText: $searchText)
        .environmentObject(DataManager())
}
