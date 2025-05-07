import SwiftUI
import SDWebImageSwiftUI
import MapKit

// MARK: - Map View
struct MapView: View {
    // Environment and State Variables
    @EnvironmentObject var dataManager: DataManager
    @Environment(\.horizontalSizeClass) var horizontalSizeClass
    @StateObject private var locationManager = LocationManager()
    @State private var position = MapCameraPosition.automatic
    @State private var isHybridStyle = false
    @State private var selectedFestival: Festival?
    @State private var isSheetPresented = false
    @State private var showFestivalPreview = false
    @State private var showSearchBar = true
    @State private var showSearchList = false
    @State private var searchText = ""
    @State private var isEditing = false
    @State private var isCenteredOnUser = false
    @FocusState private var isFocused: Bool
    
    // Observed Objects
    @ObservedObject private var favoritesManager = FavoritesManager.shared
    
    // Computed Properties
    private var festivals: [Festival] { dataManager.festivals }
    
    // MARK: - View Body
    var body: some View {
        map
            .safeAreaInset(edge: .top) {
                Color.clear
                    .frame(height: 0)
                    .background(.ultraThinMaterial)
            }
            .sheet(isPresented: $isSheetPresented) {
//            .fullScreenCover(isPresented: $isSheetPresented) {
                if let festival = selectedFestival {
                    NavigationStack {
                        FestivalDetailView(festival: festival)
                            .toolbar {
                                ToolbarItem(placement: .navigationBarLeading) {
                                    // Close Button
                                    ColoredButton(systemImage: "xmark", tint: .secondary) {
                                        isSheetPresented = false
                                    }
                                }
                            }
                    }
                    .presentationDragIndicator(.visible)
                    .presentationDetents([.fraction(0.99)])
//                    .presentationSizing(.form)
                }
            }
            .onChange(of: position) { _, newPosition in
                // Update isCenteredOnUser when the camera position changes
                updateIsCenteredOnUser()
            }
            .onChange(of: selectedFestival) { oldFestival, newFestival in
                withAnimation(.smooth(duration: 0.1)) {
                    showSearchBar = newFestival == nil
                    showFestivalPreview = newFestival != nil // Present the sheet when a marker is selected
                }
                
//                if newFestival == nil {
//                    withAnimation {
//                        position = MapCameraPosition.automatic
//                    }
//                }
            }
            .overlay(alignment: .topTrailing) {
                buttons
            }
            .overlay(
                Group {
                    if let festival = selectedFestival, showFestivalPreview {
                        festivalPreview(festival: festival, showFestivalPreview: $showFestivalPreview)
                            .transition(.move(edge: .bottom))
                            .animation(.spring(), value: showFestivalPreview)
                    }
                    
                    if showSearchBar {
                        searchSheet
                    }
                }
            )
//            .overlay {
//                if dataManager.isLoading {
//                    LoadingCrown()
//                }
//            }
    }
    
    // MARK: - Map Components
    private var map: some View {
        Map(position: $position, selection: $selectedFestival) {
            // ForEach to iterate through festivals and place markers
            ForEach(festivals) { festival in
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
        .safeAreaInset(edge: .top) {
            Color.clear
                .frame(height: 160)
        }
        .mapFeatureSelectionAccessory(.callout)
        .mapStyle(isHybridStyle ? .hybrid(elevation: .realistic) : .standard)
        .ignoresSafeArea(edges: .all)
//        .task {
//            do {
//                festivals = try await fetchFestivals()
//            } catch {
//                // Handle error (e.g., show an alert)
//                print("Failed to fetch festivals: \(error)")
//            }
//        }
        .mapControls {
            MapCompass()
            MapPitchToggle()
        }
    }
    
    // MARK: - Map Style & Location Buttons
    private var buttons: some View {
        VStack(spacing: 0) {
            Button(action: {
                isHybridStyle.toggle()
            }) {
                Image(systemName: isHybridStyle ? "globe.americas.fill" : "map.fill")
                    .frame(width: 44, height: 44)
            }
            
            Divider()
            
            Button(action: {
                withAnimation {
                    if isCenteredOnUser {
                        position = .automatic
                    } else {
                        centerOnUserLocation()
                    }
                    selectedFestival = nil
                }
//                centerOnUserLocation()
            }) {
//                Image(systemName: "location.fill")
                Image(systemName: isCenteredOnUser ? "location.fill" : "location")
                    .frame(width: 44, height: 44)
            }
        }
        .frame(width: 44)
        .foregroundColor(.blue)
        .background(.ultraThinMaterial)
        .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
        .padding(.top, 15)
        .padding(.trailing, 5)
    }
    
    // MARK: - Search Sheet
    private var searchSheet: some View {
        VStack {
            Spacer()
            VStack {
                searchBar
                
                if showSearchList {
                    searchList
                }
            }
//            .frame(maxWidth: .infinity)
            .frame(maxWidth: horizontalSizeClass == .compact ? .infinity : 400)
            .background(.ultraThinMaterial)
            .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
            .shadow(color: Color.black.opacity(0.2), radius: 20)
            .overlay(
                RoundedRectangle(cornerRadius: 10, style: .continuous)
                    .stroke(.ultraThinMaterial, lineWidth: 1)
//                    .strokeBorder(.ultraThinMaterial, lineWidth: 1)
            )
            .padding()
        }
    }
    
    private var searchBar: some View {
        HStack {
            Image(systemName: "magnifyingglass")
                .foregroundColor(.secondary)
            TextField("Search", text: $searchText, onEditingChanged: { (editingChanged) in
                if editingChanged {
//                    print("TextField focused")
//                    withAnimation {
                    showSearchList = true
//                    }
                } else {
//                    print("TextField focus removed")
                }
            })
            .focused($isFocused)
            .foregroundColor(.primary)
            .autocorrectionDisabled()
            
            if searchText != "" {
                Button(action: {
                    searchText = ""
                }) {
                    Image(systemName: "multiply.circle.fill")
                        .foregroundColor(.gray)
                        .padding(.trailing, 8)
                }
            }
            
            if showSearchList {
                Button(action: {
//                    withAnimation {
                    isFocused = false
                    showSearchList = false
                    searchText = ""
//                    }
                }) {
                    Text("Cancel")
                }
            }
        }
        .padding(10)
//        .overlay(
//            RoundedRectangle(cornerRadius: 10, style: .continuous)
//                .stroke(.ultraThinMaterial, lineWidth: 2)
//        )
    }
    
    private var searchList: some View {
        List {
            ForEach(festivals.filter { $0.name.contains(searchText) || searchText.isEmpty }.sorted(by: { $0.name < $1.name })) { festival in
//                FestivalRow(festival: festival)
                festivalRow(for: festival)
                    .onTapGesture {
                        withAnimation {
                            isFocused = false
                            showSearchList = false
                        }
                        selectFestival(festival)
                    }
            }
            .listRowBackground(Color.clear)
        }
        .listStyle(PlainListStyle())
    }
    
    // Festival Row
    private func festivalRow(for festival: Festival) -> some View {
        HStack {
            LogoImage(festival: festival)
                .frame(width: 40, height: 40)
                .clipShape(Circle())
            
            Text(festival.name)
                .fontDesign(.rounded)
        }
    }
    // MARK: - Festival Preview Sheet
    private func festivalPreview(festival: Festival, showFestivalPreview: Binding<Bool>) -> some View {
        VStack {
            Spacer()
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
//            .frame(maxWidth: .infinity)
            .frame(maxWidth: horizontalSizeClass == .compact ? .infinity : 400)
            .frame(height: 200)
            .background(.ultraThinMaterial)
            .clipShape(RoundedRectangle(cornerRadius: 10, style: .continuous))
            .shadow(color: Color.black.opacity(0.2), radius: 20)
            .overlay(
                RoundedRectangle(cornerRadius: 10, style: .continuous)
                    .stroke(.ultraThinMaterial, lineWidth: 1)
            )
            .overlay(alignment: .topLeading) {
                // Close Button
                ColoredButton(systemImage: "xmark", tint: .secondary) {
                    selectedFestival = nil
                }
                .padding(10)
            }
            .overlay(alignment: .topTrailing) {
                // Learn More Button
                ColoredButton(systemImage: "info", tint: .blue) {
                    isSheetPresented = true
                }
                .padding(10)
            }
        }
        .padding()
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
    MapView()
        .environmentObject(DataManager())
}
