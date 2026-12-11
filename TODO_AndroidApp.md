# Bridge Up Android - Implementation Plan

## Summary

| Platform | Stack | Car Support | Status |
|----------|-------|-------------|--------|
| iOS | Swift + SwiftUI | CarPlay | ✅ Done |
| Android | Kotlin + Compose | Android Auto | 📋 This plan |

**Effort**: 94-130 hours (was 80-110 before the Material 3 direction and the 2026-12-10 iOS boat features, see Timeline) | **Cost**: $25 one-time Play Store fee

---

## Design direction

The owner's direction: "basically the main idea is to create an app using these colours and icons and flow but using the Google design guidelines style."

The Android app keeps the iOS app's colours, its custom status icons and its screens and flow. Every component, layout pattern and interaction follows Material Design 3, not an imitation of iOS. No Liquid Glass look, no SF Symbols, no iOS-style sheets or tab bar. Sources are listed under References ("Material 3 and Android design").

### Carries over exactly from iOS

- **Status colours:** the values in `bridge-up-app/docs/status-colours.json` (see "Status Colours and Icons" under Key Patterns). They carry meaning, so no M3 colour role replaces, tints or harmonizes them.
- **Custom status icon artwork:** `bridge-up-marketing/design/status-icons/svg/`, used as drawn on every surface (list rows, detail header, map pins, boat bridge lines, notifications, widgets).
- **Map pin and vessel marker designs:** the solid pin disc with the status icon centred, the boat icon in a circle (the bundled Google Noto boat images, not emoji: see "Boat Icons" under Key Patterns), the dashed highlight border for responsible boats, the wake dots, and the colours listed under "Other app colours".
- **Info text phrasing and highlighted times:** same generator rules and wording as iOS, highlighted times orange (light) / yellow (dark). Same closure-duration chart colours.
- **Screens and flow:** the screens, their order and the moves between them (next section). Same strings in en, fr-CA and es-419.

### Becomes Material 3

| iOS piece | Android piece |
|-----------|---------------|
| Floating tab bar (Home, List, Map, Settings) | `NavigationBar` on compact windows, `NavigationRail` on medium and expanded, both through `NavigationSuiteScaffold`. Fixed, no minimize-on-scroll |
| Navigation bars, large title on Settings | `TopAppBar` on Home, List, Map; `LargeTopAppBar` with `exitUntilCollapsedScrollBehavior` on Settings |
| Bridge and boat detail sheet (iPhone) | Bottom sheet. Standard (`BottomSheetScaffold`) when opened from Home or Map, so the map stays live. Modal (`ModalBottomSheet`) when opened from the List tab. Open question 3 |
| iPad and Mac floating panel and pin popovers | Navigation rail plus a list-detail / supporting-pane layout (`NavigableListDetailPaneScaffold`, `NavigableSupportingPaneScaffold`): map as the main pane, bridge list as the side pane, detail in the supporting pane |
| Glass close X | `IconButton` with the Material Symbol `close` at the end of the detail header |
| Glass map control capsule (My Location, Nearby, All Bridges) | One `FloatingActionButton` (My Location) with two `SmallFloatingActionButton` (Nearby, All Bridges) above it |
| Navigate, Seaway site, Notify buttons | `Button` (filled, leading icon) for Navigate, `FilledTonalIconButton` for the Seaway site, `FilledTonalIconToggleButton` (bell / bell off) for Notify |
| Arm toast under the action row | `Snackbar`. The "Will notify you..." line that stays while watching is a tonal `Surface` text row |
| Closure tags | Chips (Phase 3 `ClosureTag.kt`) |
| Cards (stats, closure durations, ship strip) | `Card` (filled) on `surfaceContainer` roles. No blur or material backgrounds |
| Settings form (sections, menu pickers, toggles) | `LazyColumn` of `ListItem`. Pickers are a list item showing the current value, opening a single-choice (radio) `AlertDialog`. Toggles are `Switch` |
| List rows | `ListItem` (overline: status text, headline: name, supporting: info text and closure chips, leading: status icon) |
| Pull to refresh, error alert, offline banner | `PullToRefreshBox`, `AlertDialog`, an indefinite `Snackbar` with a Retry action |
| SF Symbols | Material Symbols, except the custom status icons, the bundled boat icons ("Boat Icons") and the closure emoji |
| SF type, fixed point sizes | M3 type scale through `MaterialTheme.typography`, in sp so system font scale applies. Map each iOS size to the nearest role, no hard-coded sizes |
| Haptics (`sensoryFeedback`) | `LocalHapticFeedback`, only for meaningful events (selection change, Notify armed), not every tap |
| Swipe-back, sheet dismissal | System back with predictive back. Back closes the open detail |
| WidgetKit widgets | Jetpack Glance (`GlanceTheme`) |
| Live Activities | Live Updates (Android 16, API 36): promoted ongoing notification with `Notification.ProgressStyle` and a status chip |
| CarPlay | Android Auto Car App Library templates. Host-drawn, so M3 does not apply |
| Notify / watch (APNs, `POST /watch`) | Notification channels plus FCM. The backend push is APNs-only today, so this needs backend work |

### Status colours next to M3 colour roles

- Status colours live in their own `StatusColors` object, provided through a `CompositionLocal`. They are not part of `ColorScheme` and are never mapped onto `primary`, `tertiary` or `error`. The `error` role stays for real errors (load failure).
- They are not harmonized. Material's harmonization (`MaterialColors.harmonizeWithPrimary`) shifts a colour's hue toward the primary colour, which would make Android's red and green differ from iOS and the website.
- Pin disc, vessel, chart and live-indicator colours are fixed the same way.
- Everything else (surfaces, text, navigation bar, buttons, sheets, cards) uses M3 roles, so it follows light and dark and, if chosen, dynamic colour.
- The app accent (0xFF0088FF / 0xFF0091FF) is the seed for the fixed brand scheme. It is also the fallback where dynamic colour is off or missing (dynamic colour needs Android 12, API 31).
- Contrast: the fixed status values were chosen for iOS surfaces. Dynamic colour changes the surfaces with the wallpaper. Test status text and icons on `surface`, `surfaceContainer` and the sheet container, light and dark, with several wallpapers. If status text fails 4.5:1 (WCAG AA), report it to the owner before changing anything.

### Screens and flow (matches iOS as of 2026-12-10)

**Root.** Four destinations in this order: Home, List, Map, Settings. A "No internet connection" notice shows at the top while offline.
- **Home:** the map with the My Bridges list. List under the map in portrait, beside it in landscape. On Android the list is a standard bottom sheet over the map in portrait and a side pane on wide windows.
- **List:** the same My Bridges list on its own. A flat list in the chosen sort order. It is not grouped by region.
- **Map:** the map on its own.
- **Settings.**

**My Bridges list.** Header "My Bridges" with the live indicator, or "Updated ..." text while disconnected. Rows: status icon, name, status text, info text with highlighted times, closure tags. Skeleton rows while loading. Empty state "No Bridges Selected" with a Settings button. Pull to refresh.

**Map.** Bridge pins (status icon on a disc), boat markers (always on, see Data), three focus buttons (My Location, Nearby, All Bridges), and a location permission card when location is needed.

**Opening a detail.** A pin, a list row, a ship in the canal strip, a boat marker, a bridge line in the boat detail or a deep link opens a detail.
- **Only one detail is open at a time.** Opening the other kind replaces the open one in the same sheet (or pane). One `DetailSelection` state (`Bridge(id)`, `Boat(mmsi)`, none) drives it, like iOS `MapDetailSelection`. `bridgeup://bridge/{id}` sets it too.
- **Every detail has a close control:** an `IconButton` at the end of the header. The drag handle, scrim tap and back also close it.

**Bridge detail, top to bottom:**
1. Header: status icon, name, info text, close.
2. Divider, then the action row: Navigate, Notify (bell, or bell off while watching), Seaway site.
3. The promise line ("Will notify you when it opens"), only while watching.
4. Upcoming closures, only if there are any.
5. Statistics card.
6. **Canal strip** (new 2026-12-10), under the statistics card and above Closure durations. Shown only while the bridge is Closing soon, Closing or Closed, and only for ships that have boat data. No title.
   - A line through the bridge with the Bridge Up logo in a gap in the middle. A compass letter at each end. Each bridge has its own canal direction: the left end is the northern end, or west if the canal runs exactly east-west.
   - Each ship from `responsible_vessel_mmsi_list` sits on its side of the logo by distance (square-root scale, pushed apart so ships do not overlap), faces its direction of travel, shows the map's wake, and has a paler dashed status border.
   - Under the line, one text line per ship, nearest first on each side: name and distance. Speed is shown by the wake only.
   - Tapping a ship or its line opens that boat's detail.
7. Closure durations chart, confidence interval, statistics footnote.

**Boat detail, top to bottom:**
1. Header: boat icon (the same bundled image as the map, see "Boat Icons"), name, type, close.
2. Statistics card: Speed, Heading, Size; MMSI, Destination.
3. One line per visible bridge closing for this ship, red first (Closing, Closed, then Closing soon). Text reads "Carlton St. is closed", "is closing" or "is closing soon". Always one line: a long bridge name ends in "..." and the status never does. Only the name is bold. The line is tinted with the status colour (20% in dark, 7% in light). Tapping a line opens that bridge's detail.
4. Plain text "Ship data received ..." with the source ("Antenna N", or the AISHub credit).

**Settings.** General display (Sort list by, Focus map on, Navigation app), one section per region with a switch per bridge, Links (Website, Privacy policy, Terms and conditions, Seaway bridges), the AISHub credit, the copyright footer. There is no boats setting: boats are always on.

**Port, do not redesign:** `bridge-up-app/BridgeUpApp/Utilities/ResponsibleBoats.swift` (`ResponsibleBoats` ordering and filtering, `CanalStrip` per-bridge bearings, side, distance, facing and push-apart layout) and `BridgeUpAppTests/ResponsibleBoatsTests` (8 tests). Reference design notes: `bridge-up-app/docs/TODO-responsible-boats-list.md`.

### Open questions for the owner

1. **Dynamic colour or a fixed brand scheme?** (A) Dynamic colour on Android 12+ with the brand scheme as fallback. (B) Always the brand scheme, seeded from the accent blue, so the app looks the same everywhere. (C) Dynamic by default with a Settings switch. Status colours stay fixed in all three. A and C change surface colours with the wallpaper, so the contrast check above matters. The plan assumes A until decided.
2. **Navigation bar: four destinations or three?** Four (Home, List, Map, Settings) matches iOS and fits `NavigationBar`. But Home, List and Map show the same two views. Three would be Home (map with the list as a bottom sheet), List, Settings.
3. **Standard or modal bottom sheet for bridge and boat detail?** Standard keeps the map live (tap another pin and the content swaps) and matches "one detail at a time". Modal dims and blocks the map. The plan assumes standard from Home and Map, modal from List.
4. **Material You theming of widgets?** Glance defaults to dynamic, wallpaper-derived colours; the other option is the app's brand scheme. Status colours stay fixed either way.
5. **Notify and Live Updates: in V1 or later?** Neither is in the hour estimate. Live Updates need API 36 (so target SDK 36), must be user-initiated (Notify is) and need an Unpin action. The backend sends push through APNs only, so Android needs FCM support from the backend dev. Fallback below API 36 is a normal ongoing notification.
6. **Status text contrast.** If the fixed status colours fail contrast for text on some dynamic surfaces, may the text switch to `onSurface` while the icon keeps the status colour?

---

## Architecture

```
┌─────────────────────────────────────────────────────┐
│  PRESENTATION                                        │
│  ┌─────────────────┐    ┌─────────────────────┐     │
│  │   Phone UI      │    │   Android Auto      │     │
│  │   (Compose)     │    │   (Car App Library) │     │
│  │ MapScreen       │    │ MainCarScreen       │     │
│  │ ListScreen      │    │ DetailCarScreen     │     │
│  │ SettingsScreen  │    │                     │     │
│  └────────┬────────┘    └──────────┬──────────┘     │
│           └──────────┬─────────────┘                │
│                      ▼                              │
│           ┌──────────────────┐                      │
│           │    ViewModels    │                      │
│           └────────┬─────────┘                      │
├────────────────────┼────────────────────────────────┤
│  DATA              ▼                                │
│  ┌────────────────────────────────────────────┐    │
│  │ Repositories                                │    │
│  │ • BridgeRepository (REST + WebSocket)      │    │
│  │ • VesselRepository (WS boat channels)      │    │
│  │ • SettingsRepository (DataStore)           │    │
│  │ • LocationRepository (GPS)                 │    │
│  └────────────────────────────────────────────┘    │
│                                                     │
│  Models: Bridge, Vessel, BridgeStatus, Region      │
├─────────────────────────────────────────────────────┤
│  CORE: Hilt DI • Constants • DistanceCalculator    │
└─────────────────────────────────────────────────────┘
```

---

## Tech Stack

| Category | Technology | Purpose |
|----------|------------|---------|
| Language | Kotlin 2.0 | Primary language |
| Min SDK | API 26 (Android 8.0+) | Target audience |
| Target SDK | API 35 (36 if Live Updates ship, see open question 5) | Edge-to-edge is enforced from 35; predictive back is on by default from 36 |
| UI (Phone) | Jetpack Compose + Material 3 (`material3`, `material3-adaptive`, `material3-adaptive-navigation-suite`) | Declarative UI, M3 components, adaptive navigation and panes |
| Icons | Material Symbols + the custom status icons (VectorDrawable) | No SF Symbols look-alikes |
| UI (Car) | Car App Library 1.4 | Android Auto |
| Widgets (later) | Jetpack Glance + `glance-material3` | Home screen widgets, not in the estimate |
| DI | Hilt | Dependency injection |
| Networking | Ktor | HTTP + WebSocket |
| JSON | Kotlinx Serialization | Parsing |
| Storage | DataStore | User preferences |
| Location | Play Services | GPS |
| Maps | Mapbox SDK | Map rendering |

---

## File Checklist (~69 files)

### Phase 1: Project Setup (4-6 hrs)

- [ ] Create project: `app.bridgeup.android`, API 26, Compose template
- [ ] `build.gradle.kts` - Dependencies + ProGuard/R8 minification enabled
- [ ] `local.properties` - Add `MAPBOX_TOKEN`
- [ ] `AndroidManifest.xml` - Permissions, Activity, CarAppService, deep links
- [ ] `BridgeUpApplication.kt` - Hilt entry point, Timber init (debug only)
- [ ] `proguard-rules.pro` - Keep rules for Ktor, Serialization

### Phase 2: Data Layer (13-18 hrs; was 12-16, +1-2 for boat channel subscriptions)

**Models** (`data/model/`)
- [ ] `Bridge.kt` - id, name, region, regionShort, lat/lng, status, prediction, statistics, upcomingClosures, `responsibleVesselMmsiList` (optional; `allResponsibleVesselMmsis` falls back to the single `responsible_vessel_mmsi`, then to empty, backend order kept)
- [ ] `BridgeStatus.kt` - Enum with colors (light/dark aware), `fromApi()` mapper
- [ ] `Region.kt` - Enum with codes (SCT, PC, MSS, SBS, K) and full names
- [ ] `Vessel.kt` - mmsi, name, typeName, typeCategory, lat/lng, heading, course, speedKnots, destination, dimensions (length, width), lastSeen, source, region (same fields as iOS `Vessel.swift`; the boat detail shows all of them)
- [ ] `AppSettings.kt` - selectedBridges, sortMode, mapDisplayMode, navApp. No `showBoats`: boats are always on
- [ ] `Statistics.kt` - averageClosureDuration, closureCI, closureDurations
- [ ] `UpcomingClosure.kt` - type, time, longer, endTime, expectedDurationMinutes

**DTOs** (`data/dto/`)
- [ ] `BridgeResponseDto.kt` - Full API response with availableBridges + bridges map
- [ ] `BoatsMessageDto.kt` - the WebSocket `boats` message (`last_updated`, `vessel_count`, `vessels`), same shape as iOS `BoatsResponse`

**API** (`data/api/`)
- [ ] `BridgeApi.kt` - GET /bridges (HTTP fallback) via Ktor. The iOS app never calls GET /boats, so neither does this one
- [ ] `WebSocketManager.kt` - Connect, ping every 30s, exponential backoff reconnect (1s→60s, max 10 attempts). Subscribe to the channels from `VesselRegionMapper.webSocketChannels(selectedBridges)` and re-subscribe when the selection changes (wire format: backend `docs/ws-client-guide.md`)
- [ ] `core/VesselRegionMapper.kt` - port of `bridge-up-app/BridgeUpApp/Utilities/VesselRegionMapper.swift`: bridge prefix to boat region, bridge channels, boat channels, `channelsCover`, `filteredVessels`

**Repositories** (`data/repository/`)
- [ ] `BridgeRepository.kt` - bridges StateFlow, availableBridges, isLoading, error, filterBySelected()
- [ ] `VesselRepository.kt` - vessels StateFlow fed by the WebSocket boat channels (`boats:welland`, `boats:montreal` for the selected bridges' regions; `boats` if none are selected). No REST polling. Always subscribed, no on/off setting. filterByRegions()
- [ ] `SettingsRepository.kt` - DataStore for all preferences (see Section 5 of parity spec)
- [ ] `LocationRepository.kt` - FusedLocationProvider, permission check, lastKnownLocation cache

### Phase 3: Phone UI (37-50 hrs; was 24-32, see Timeline for why)

Each task names the M3 component it uses. Component facts: see References, "Material 3 and Android design".

**Theme** (`ui/theme/`)
- [ ] `Color.kt` - Status colors with light/dark variants (values: "Status Colours and Icons" under Key Patterns below; source of truth `bridge-up-app/docs/status-colours.json`). Also the M3 `lightColorScheme` / `darkColorScheme` generated with Material Theme Builder, seeded from the accent blue (used as the brand scheme and as the dynamic-colour fallback)
- [ ] `StatusColors.kt` - `StatusColors` + `LocalStatusColors` (`CompositionLocal`). Not in `ColorScheme`, never harmonized. Also holds the pin, vessel, chart and live-indicator colours
- [ ] `Theme.kt` - BridgeUpTheme: `MaterialTheme(colorScheme, typography, shapes)` with light AND dark schemes via `isSystemInDarkTheme()`. On API 31+ it uses `dynamicLightColorScheme` / `dynamicDarkColorScheme` if open question 1 says so, else the brand schemes. Provides `LocalStatusColors`. Shapes are the default M3 shape scale
- [ ] `Type.kt` - M3 `Typography`. Map the iOS sizes to roles: bridge name in the detail header `headlineSmall` (24 sp), list name `titleMedium`, info text `bodyMedium`, status text `labelLarge`, closure chip `labelSmall`, footnotes `bodySmall`

**Components** (`ui/components/`)
- [ ] `BridgeStatusIcon.kt` - The app's custom status icons (see "Status Colours and Icons"); Closing soon's warning triangle is part of its icon, not a separate badge. Draw with `Image(painterResource(...))`, not `Icon`, so no tint is applied (the artwork carries its colours). Light and dark VectorDrawables through `drawable` / `drawable-night`. `contentDescription` is the status text
- [ ] `BridgeListItem.kt` - M3 `ListItem`: leading `BridgeStatusIcon`, overline status text (uppercase, status colour), headline name, supporting info text plus closure chips. Whole row `clickable`, 48 dp minimum height. If the chips need more room than the supporting slot gives, use a `Row` with the same slots
- [ ] `BridgeInfoText.kt` - Generated info text with highlighted time values (orange/yellow), an `AnnotatedString` in `bodyMedium`
- [ ] `ClosureTag.kt` - Emoji + type label as an M3 `AssistChip` (`AssistChipDefaults.assistChipColors`: container = type colour at 10% light / 20% dark, label = type colour), `onClick` opens the bridge detail like the row. M3 chips are about 32 dp tall and the iOS tags are smaller, so check row density. If two tap targets in one row read badly in TalkBack, fall back to a read-only `Surface` with the same colours and `shapes.extraSmall` (Compose chips are always interactive)
- [ ] `LiveIndicator.kt` - Green dot with a ripple ring (0.8 to 0 opacity) in the list header, replaced by "Updated ..." in `labelSmall` while disconnected
- [ ] `VesselMarker.kt` - Boat icon in circle (bundled Noto image, rotated to the heading as in "Boat Icons"), responsible vessel border, wake animation. Same design as iOS; drawn as a Mapbox annotation, not an M3 component
- [ ] `WakeAnimation.kt` - 0-3 animated dots based on speed (stationary/slow/moderate/fast), `rememberInfiniteTransition`
- [ ] `DetailSelection.kt` - `sealed interface DetailSelection { Bridge(id), Boat(mmsi) }`, held as nullable state. One detail at a time; setting it replaces the open one
- [ ] `DetailSheetHost.kt` - The one host for both detail kinds. Standard variant: `BottomSheetScaffold` with `SheetState` (Home, Map). Modal variant: `ModalBottomSheet` (List tab). On medium and expanded windows it puts the detail in the supporting pane instead. `BackHandler` closes it
- [ ] `BridgeDetailSheet.kt` - Bridge detail content (not tied to a sheet, so the host or a pane can show it): header `Row` (status icon, name, info text, close `IconButton` with Material Symbol `close`), `HorizontalDivider`, action row (`Button` Navigate with leading `navigation`, `FilledTonalIconToggleButton` Notify with `notifications` / `notifications_off`, `FilledTonalIconButton` Seaway site with `open_in_new`), promise line in a tonal `Surface`, `ClosureDetails`, statistics `Card`, `ShipStrip`, closure durations `Card`, confidence interval, footnote. Notify arm confirmation is a `Snackbar`
- [ ] `ShipStrip.kt` - Canal strip `Card` under the statistics card, only while Closing soon / Closing / Closed and only for ships with boat data (spec: "Screens and flow"). Custom `Layout` / `Canvas` for the line, logo, end letters and ship circles; each ship circle and its text line is a 48 dp tap target (Android minimum, iOS uses 44) that opens the boat detail. Text lines use `bodyMedium` / `labelMedium`
- [ ] `BoatDetailSheet.kt` - Boat detail content: header (boat icon, see "Boat Icons"; name `titleLarge`, type `bodyMedium`, close `IconButton`), statistics `Card` (Speed, Heading, Size; MMSI, Destination), `ClosingBridgeLine`s, plain-text source line in `bodySmall`
- [ ] `ClosingBridgeLine.kt` - One line per visible bridge closing for the ship, red first. Clickable `Card` (`onClick` opens the bridge): status icon, name (bold, `maxLines = 1`, ellipsis) then the status phrase (never truncated), `chevron_right`. Container = status colour at 20% (dark) / 7% (light) over the surface
- [ ] `core/ResponsibleBoats.kt` - Port of `ResponsibleBoats` (ships for a bridge, bridges closing for a ship, red first). Compare statuses lowercased
- [ ] `core/CanalStrip.kt` - Port of `CanalStrip` (per-bridge canal bearing, ship side, distance, facing, push-apart layout, distance text) plus the 8 `ResponsibleBoatsTests` cases as unit tests
- [ ] `StatisticsChart.kt` - Simple horizontal bar chart for closure durations inside a `Card` (no library needed). Bar colours are the fixed chart colours, not M3 roles
- [ ] `LoadingState.kt` - Skeleton rows for the list while bridges load (the iOS list shows skeletons, not a spinner). `CircularProgressIndicator` only where there is no list
- [ ] `ErrorState.kt` - Error message in `bodyLarge` with a `FilledTonalButton` Retry. One-off errors use an `AlertDialog` with an OK button, like the iOS alert
- [ ] `EmptyBridgesState.kt` - "No Bridges Selected" empty state: icon, text, `FilledTonalButton` that opens Settings

**Phone Screens** (`ui/phone/`)
- [ ] `MainActivity.kt` - Hilt entry, splash, `enableEdgeToEdge()` (edge-to-edge is enforced at target SDK 35; handle insets with `Scaffold` padding), deep link, permission request. Manifest: `android:enableOnBackInvokedCallback="true"` for predictive back below Android 16
- [ ] `Navigation.kt` - `NavigationSuiteScaffold` with four destinations (Home, List, Map, Settings; open question 2), NavHost. Compact windows get `NavigationBar`, wider ones `NavigationRail`. Icons are Material Symbols (`home`, `list`, `map`, `settings`), filled when selected. Hosts the `SnackbarHost` for the offline notice (indefinite `Snackbar` "No internet connection" with Retry)
- [ ] `home/HomeScreen.kt` - Map plus My Bridges list. Compact: `BottomSheetScaffold` with the list as the standard bottom sheet over the map (peek height about the first rows, like the iOS 100-280 pt list). Wide windows: `NavigableListDetailPaneScaffold` / `NavigableSupportingPaneScaffold` with the map as the main pane and the list beside it. Tablet and foldable behaviour is part of the estimate

**Map** (`ui/phone/map/`)
- [ ] `MapScreen.kt` - MapboxMap behind the system bars, bridge pins, vessel markers (always on), `FloatingActionButton` group, location permission card (`Card` + `Button`). `Scaffold` supplies insets and the `SnackbarHost`
- [ ] `MapViewModel.kt` - bridges, vessels, `DetailSelection`, mapDisplayMode
- [ ] `MapFloatingButtons.kt` - 3 buttons: My Location as a `FloatingActionButton` (Material Symbol `my_location`), Nearby and All Bridges as `SmallFloatingActionButton` above it. Bottom end, above the bottom sheet's peek

**List** (`ui/phone/list/`)
- [ ] `ListScreen.kt` - `Scaffold` with a small `TopAppBar` ("My Bridges", `LiveIndicator` in `actions`), `PullToRefreshBox` around a `LazyColumn` of `BridgeListItem`. A flat list in the chosen sort order, not grouped by region (the iOS list is not grouped). Skeleton rows while loading, `EmptyBridgesState` when none are selected
- [ ] `ListViewModel.kt` - filteredBridges, sortMode, triggerRefresh()

**Settings** (`ui/phone/settings/`)
- [ ] `SettingsScreen.kt` - `LargeTopAppBar` with `exitUntilCollapsedScrollBehavior`, `LazyColumn` of `ListItem`, section subheaders. Pickers: `ListItem` with the value as supporting text, tap opens a single-choice `AlertDialog`
- [ ] `SettingsViewModel.kt` - all preferences, toggle bridge selection
- [ ] `BridgeSelectionSection.kt` - Region subheader + `ListItem` with a trailing `Switch` for each bridge

**Settings Layout:**
```
├── General display (section)
│   ├── Sort list by (Name A-Z, Name Z-A, Distance, Status)
│   ├── Focus map on (My Location, All Bridges, Nearby)
│   └── Navigation app (Google Maps, Waze)
│   (footer: "Your location is used to map nearby bridges.")
├── St. Catharines (section)
│   ├── Carlton St (Switch)
│   ├── Glendale Ave (Switch)
│   └── ... (alphabetical)
├── Port Colborne (section)
├── Montreal South Shore (section)
├── South Beauharnois (section)
├── Kahnawake (section)
├── Links (section)
│   ├── Website → bridgeup.app
│   ├── Privacy policy → bridgeup.app/privacy
│   ├── Terms and conditions → bridgeup.app/terms
│   └── Seaway bridges → greatlakes-seaway.com bridge status page
├── Some vessel data provided by: (section)
│   └── AISHub → aishub.net
└── Footer: "© <current year> Bridge Up"
```
There is no "Show boats on map" setting. Boats are always on.

**Permission Flow**
- [ ] Request `ACCESS_FINE_LOCATION` when the user first needs it (My Location, Nearby, distance sort), after the in-app card that explains why, as on iOS. Offer coarse as well, since Android 12+ lets the user pick approximate
- [ ] Handle denied/permanently denied states gracefully (card with an "Open App Settings" `Button`)

**Haptic Feedback** (`LocalHapticFeedback`, meaningful events only)
- [ ] Bridge row tap: none beyond what the system gives a `clickable`
- [ ] Notify armed / cancelled: confirm feedback
- [ ] Picker change and switch toggle: selection feedback

### Phase 4: Android Auto (16-22 hrs)

**Car Screens** (`ui/car/`)
- [ ] `BridgeCarAppService.kt` - CarAppService, creates Session
- [ ] `BridgeCarSession.kt` - Session, lifecycle observer, MainCarScreen
- [ ] `MainCarScreen.kt` - PlaceListMapTemplate, 6 bridges max, throttled updates (10s min)
- [ ] `BridgeDetailCarScreen.kt` - PaneTemplate, Navigate action
- [ ] `CarServiceLocator.kt` - Static repository access (Hilt workaround)
- [ ] `CarThrottler.kt` - Enforces 10s list / 60s POI / 2.5m ETA update intervals
- [ ] `EtaCalculator.kt` - Google Maps SDK Distance Matrix for closest open bridge ETA

**Resources**
- [ ] `res/xml/automotive_app_desc.xml` - POI capability declaration

**Car-Specific Requirements**
- [ ] Car templates are drawn by the host (not Material 3), so only the status icons, status wording and info text carry over. Check on the DHU how templates handle colour (`CarColor`) and untinted `CarIcon`s before promising the exact status colours in the car
- [ ] Boats are not shown in the car (iOS CarPlay gets no boat data either)
- [ ] Observe repository updates, call `invalidate()` with throttling
- [ ] Support light/dark via `CarContext.isDarkMode`
- [ ] Max 5 screens in navigation stack
- [ ] Format: "Status • Xm drive • distance" (ETA for closest open bridge only)
- [ ] ETA refresh every 2.5 minutes (not on every list update)

### Phase 5: Deep Linking (2-3 hrs)

- [ ] URL scheme: `bridgeup://bridge/{bridge_id}`
- [ ] Handle in MainActivity.onCreate via intent.data
- [ ] Handle onNewIntent for when app is already running
- [ ] Set `DetailSelection.Bridge(bridgeId)` so the detail opens (replacing any open detail)

### Phase 6: Localization (4-6 hrs)

- [ ] `res/values/strings.xml` - English (copy from parity spec)
- [ ] `res/values-fr-rCA/strings.xml` - French Canadian (~60% from iOS, rest needs translation)
- [ ] `res/values-es-r419/strings.xml` - Latin American Spanish (~60% from iOS, rest needs translation)

**Already translated (copy from iOS):**
- Boat detail and closing-bridge lines ("is closed", "is closing", "is closing soon"), canal strip text
- Status strings (Open now, Closed now, etc.)
- Statistics footer

**Needs translation:**
- Info text templates
- Settings labels
- Error messages
- Navigation strings

### Phase 7: Testing & Release (6-8 hrs)

**Test Matrix**

| Feature | Phone | Auto |
|---------|-------|------|
| App launches < 10s | ☐ | ☐ |
| Content loads < 10s | ☐ | ☐ |
| Button response < 2s | ☐ | ☐ |
| List shows selected bridges | ☐ | ☐ |
| Map + markers | ☐ | — |
| Vessel markers (always on, no setting) | ☐ | — |
| Boat channels follow the selected regions | ☐ | — |
| Canal strip: closing statuses only, ship tap opens boat detail | ☐ | — |
| Boat detail bridge lines (red first), tap opens the bridge | ☐ | — |
| One detail at a time; close control on every detail; back closes it | ☐ | — |
| Status colours readable on dynamic surfaces (light/dark, 3 wallpapers) | ☐ | — |
| Navigation rail and panes on tablet / foldable | ☐ | — |
| TalkBack, font scale 200% | ☐ | — |
| Bridge detail + statistics | ☐ | ☐ |
| WebSocket live updates | ☐ | ☐ |
| Sort modes work | ☐ | — |
| Location sorting | ☐ | ☐ |
| Bridge selection persists | ☐ | — |
| Deep link opens bridge | ☐ | — |
| Pull-to-refresh | ☐ | — |
| Navigate action | ☐ | ☐ |
| EN/FR/ES | ☐ | ☐ |
| Light mode | ☐ | ☐ |
| Dark mode | ☐ | ☐ |
| Empty state (no bridges) | ☐ | ☐ |
| Error state (no network) | ☐ | ☐ |

**Android Auto Testing**
```bash
# Desktop Head Unit: SDK Manager → SDK Tools → Android Auto DHU
~/Library/Android/sdk/extras/google/auto/desktop-head-unit
```

**Release Checklist**
- [ ] Build release AAB (not APK)
- [ ] Enroll in Play App Signing
- [ ] Timber logs disabled in release build
- [ ] ProGuard/R8 minification enabled
- [ ] Test release build on physical device
- [ ] Version code incremented
- [ ] **New accounts only**: 20 testers, 14-day closed test

**Play Store Assets**
- [ ] App icon 512x512
- [ ] Feature graphic 1024x500
- [ ] Screenshots: Phone (Home, List, Map, Settings, bridge detail with canal strip, boat detail) + Android Auto
- [ ] Short description (80 chars)
- [ ] Full description
- [ ] Privacy policy URL

---

## Key Patterns

### API Endpoints
```
GET  https://api.bridgeup.app/bridges
GET  https://api.bridgeup.app/boats   # not used by the iOS app; boats come from the WebSocket boat channels only
WSS  wss://api.bridgeup.app/ws
```

### Status Colours and Icons (Light / Dark)
Source of truth: `bridge-up-app/docs/status-colours.json` (what the iOS app's iOS 26 system
colours resolve to; an app test fails if they drift). Copy values from it, never by eye. Use the
light value on light surfaces and the dark value on dark ones; surfaces that are always dark
(e.g. a dark map) use the dark values whatever the system theme.

```kotlin
// Status icon and status text colour
OPEN          → 0xFF34C759 / 0xFF30D158 (green)
CLOSING_SOON  → 0xFF34C759 / 0xFF30D158 (green; the icon adds a warning triangle 0xFFFF8D28 / 0xFFFFD600)
CLOSING       → 0xFFFF383C / 0xFFFF4245 (red)
CLOSED        → 0xFFFF383C / 0xFFFF4245 (red)
OPENING       → 0xFFFF8D28 / 0xFFFFD600 (orange / yellow)
CONSTRUCTION  → 0xFFFF383C / 0xFFFF4245 (red)
UNKNOWN       → 0xFFAC7F5E / 0xFFB78A66 (brown, icon and text)
```

**Icons.** The app uses custom status icons (approved 2026-12-09), not the old SF Symbols:
- Artwork: `bridge-up-marketing/design/status-icons/svg/` (light and dark SVGs; import as
  VectorDrawables). Use the unclipped files; the `-clipped` ones are only for an icon that must fit
  inside a circle exactly the ring's size. PNGs in `png/` are for marketing only.
- Every icon except Opening has an outer ring in the status colour at 55% opacity.
- Closing soon: green check with the warning triangle built in (orange light / yellow dark).
- Opening: clock with arrows. Hands 0xFF2C2C2E / 0xFFFFD600; the two arcs fade from 30% to 100%
  green (0xFF34C759 / 0xFF30D158) into green arrowheads.
- Construction: two-tone hammer. Head 0xFF8E8E93 / 0xFFEBEBF5, handle red. With high contrast on
  (iOS Increase Contrast), the head is the status red too, so the whole hammer is red.
- Closing and Closed share the X icon.

**Other app colours**
```kotlin
ACCENT                 → 0xFF0088FF / 0xFF0091FF
LIVE_INDICATOR         → 0xFF34C759 / 0xFF30D158 (dot + ripple ring, 0.8 → 0 opacity)
// Map pin: solid disc, no border, status icon centred (38 dp disc, icon ring 28 dp, ratio 0.737)
MAP_PIN_DISC           → 0xFFFFFFFF / 0xFF000000
MAP_PIN_PRESSED        → 0xFFE5E5EA / 0xFF2C2C2E
// Upcoming-closure chips: text in the type colour, background the same colour at 10% / 20%
CLOSURE_CONSTRUCTION   → 0xFFFF8D28 / 0xFFFF9230
CLOSURE_OTHER          → 0xFF8E8E93 / 0xFF8E8E93 (commercial vessel, pleasure craft, next arrival)
// Closure-duration chart bars
CHART_UNDER_9M, 10_15M → 0xFF34C759 / 0xFF30D158
CHART_16_30M           → 0xFF00C3D0 / 0xFF00D2E0
CHART_31_60M           → 0xFFFF8D28 / 0xFFFF9230
CHART_OVER_60M         → 0xFFFF383C / 0xFFFF4245
// Vessel markers (same in light and dark)
VESSEL_HIGHLIGHT_CLOSING_SOON → 0xFFFBBF24 (1 dp dashed border, dash 3 gap 2)
VESSEL_HIGHLIGHT_CLOSED       → 0xFFEF4444 (wins over closing soon)
VESSEL_NORMAL_BORDER          → white at 15%
VESSEL_WAKE                   → 0xFF78B4FF
```
Responsible vessels: the API's `responsible_vessel_mmsi_list` holds every boat a bridge is closing
for (a meet is two); fall back to `responsible_vessel_mmsi` for older data. Vessel source
`udp:udpN` reads "Antenna N"; `aishub` needs the AISHub credit.

### Boat Icons

Android can't show Apple's emoji, and Android's system emoji differ by device maker (Samsung draws
its own), so the app uses the same bundled boat images the website shows every non-Apple visitor. Apple devices (the iOS app, and the website
on Mac, iPhone and iPad) keep Apple's emoji. Decided by Avery, 2026-12-11.

- **Artwork:** Google Noto Emoji 2D, Apache 2.0. Sources and licence texts are in
  `bridge-up-marketing/design/vessel-emoji/noto/`. Ship the licence in the app's open-source
  licences screen.
- **Ready-made images:** `bridge-up-marketing/public/vessel-emoji/noto/*.png`, at 4× (xxxhdpi).
  Already mirrored, centred and nudged, so use them as they are. Display sizes in CSS px (= dp) are
  in `src/components/map/vesselEmojiAssets.ts`. To change one, edit the table in
  `design/vessel-emoji/build-noto.mjs` and re-run it, rather than editing the PNGs.
- **Which icon:** same mapping as iOS `VesselInfoGenerator` and the website (`getVesselEmoji`):

  | Vessel | Icon file |
  |---|---|
  | sailing | `sailboat.png` (⛵) |
  | passenger, ferry, cruise | `ferry.png` (⛴️) |
  | tanker | `passenger-ship.png` (🛳️) |
  | cargo, bulk, container, freighter | `ship.png` (🚢) |
  | everything else (tug, pleasure, fishing, other) | `motor-boat.png` (🛥️) |

- **Facing:** every image faces left, as Google draws them (bow on the left). Turn it like the iOS
  emoji:
  - **No known heading:** leave it unrotated (the default left-facing pose).
  - **Heading strictly between 0° and 180°:** mirror horizontally, then rotate by (heading − 90°).
  - **Otherwise:** rotate by (heading + 90°).
  - **Pivot:** rotate about the image's centre. That centre is already the drawing's optical
    centre, so the boat stays centred at every angle.
  - **On a rotated map:** use the heading less the map's bearing (iOS `screenHeading`), so the
    boat keeps pointing its real way.
- **Size:** the website draws the drawing's longer side at 14.2 dp in a 26 dp disc, about 0.55 of
  the disc. On the app's 22 dp disc, scale the box sizes by 22 / 26. The motor boat is already 1.15×
  in its image.
- **Centring values, already baked into the PNGs:** centre of mass, plus a nudge in the boat's own
  frame (x toward the stern, y down, at the website size), tuned by eye:

  | Boat | x | y | Size |
  |---|---|---|---|
  | Motor boat | −0.1 | 0.5 | 1.15× |
  | Ship | 0 | 0.8 | |
  | Passenger ship | 0 | 0.7 | |
  | Ferry | 0.3 | 0.4 | |
  | Sailboat | 1.0 | 0.5 | |

### Info Text Highlighting
Time values like "10m", "3 - 7m" should be highlighted:
- Light mode: Orange (0xFFFF8D28)
- Dark mode: Yellow (0xFFFFD600)

### UI State Pattern
```kotlin
sealed class UiState<out T> {
    object Loading : UiState<Nothing>()
    data class Success<T>(val data: T) : UiState<T>()
    data class Error(val message: String) : UiState<Nothing>()
    object Empty : UiState<Nothing>()  // No bridges selected
}
```

### Nearby Bridge Threshold
```kotlin
// 4km OR 150% of closest bridge distance
fun nearbyBridges(bridges: List<Bridge>, location: Location): List<Bridge> {
    val sorted = bridges.sortedBy { it.distanceTo(location) }
    val threshold = maxOf(4000.0, sorted.first().distanceTo(location) * 1.5)
    return sorted.filter { it.distanceTo(location) <= threshold }
}
```

### Vessel Region Filtering and Boat Channels
Boats arrive over the WebSocket only, for the regions of the selected bridges. Port of `VesselRegionMapper.swift`.
```kotlin
fun boatRegion(prefix: String): String? = when (prefix) {   // prefix = bridge id before "_"
    "SCT", "PC" -> "welland"
    "MSS", "K", "SBS" -> "montreal"
    else -> null
}
// Channels to subscribe to for the selected bridges:
//   bridges:sct | bridges:pc | bridges:mss | bridges:k | bridges:sbs   (or "bridges" if none selected)
//   boats:welland | boats:montreal                                    (or "boats" if none selected)
// Re-subscribe when the selection changes. Boats are always on: there is no setting.
```

### Android Auto Constraints
| Constraint | Limit |
|------------|-------|
| List items | 6 max |
| Screen stack | 5 max |
| Row text | 2 lines |
| Actions per pane | 2 max |
| POI markers | 4 max |
| List update throttle | 10s min |
| POI update throttle | 60s min |

### Default Settings
```kotlin
val DEFAULT_SELECTED_BRIDGES = setOf(
    "SCT_Highway", "SCT_GlendaleAve", "SCT_QueenstonSt",
    "SCT_LakeshoreRd", "SCT_CarltonSt"
)
val DEFAULT_SORT_MODE = "name"
val DEFAULT_MAP_DISPLAY_MODE = "allBridges"
val DEFAULT_NAVIGATION_APP = "google_maps"
```

---

## V1 Scope Decisions

| Feature | V1 | Notes |
|---------|-----|-------|
| Bridge selection | ✅ | Core feature |
| Light + dark mode | ✅ | Required for parity |
| Statistics chart | ✅ | Simple bar chart |
| Android Auto ETA | ✅ | Google Maps SDK Distance Matrix, closest open bridge only |
| Wake animation | ✅ | 0-3 animated dots based on vessel speed |
| Responsible vessel borders | ✅ | Yellow dashed (closing soon), red dashed (closed) |
| Boats always on | ✅ | No toggle. WebSocket `boats:welland` / `boats:montreal` for the selected regions |
| Ships closing a bridge: canal strip + boat detail | ✅ | Matches iOS 2026-12-10. One detail at a time, close control on each |
| Material 3 UI, dynamic colour decision | ✅ | Open question 1 |
| Tablet / foldable layout (rail, panes) | ✅ | In the Phase 3 estimate |
| Glance widgets | Later | Not in the estimate. Open question 4 |
| Notify, Live Updates, FCM | Later | Not in the estimate. Needs backend FCM. Open question 5 |

---

## Timeline

| Phase | Hours |
|-------|-------|
| 1. Project Setup | 4-6 |
| 2. Data Layer | 13-18 |
| 3. Phone UI | 37-50 |
| 4. Android Auto | 16-22 |
| 5. Deep Linking | 2-3 |
| 6. Localization | 4-6 |
| 7. Testing & Release | 6-8 |
| **Total** | **94-130** |

*Added ~4 hrs for wake animation, ~6 hrs for Android Auto ETA*

**Estimate changes (2026-12-10).** Phase 2 +1-2 hrs for boat channel subscriptions. Phase 3 +13-18 hrs: ship strip, boat detail, bridge lines and the shared detail host with the ported `CanalStrip` / `ResponsibleBoats` logic and tests (+10-14, none of it was in the plan), and the adaptive rail and panes (+3-4). Material 3 theming itself is not added: the plan already had a theme and components, now with M3 names. Total = old 80-110 + 14-20. These are my estimates, not measured.

**Pre-existing inconsistency:** the phase rows of the old plan added up to 68-93 hrs, not 80-110. The total here keeps the old stated total and adds the deltas. Re-baseline the rows if the exact total matters.

Not in any estimate: Glance widgets, Live Updates, Notify with FCM (open questions 4 and 5).

---

## References

- [iOS Parity Spec](./iOS_PARITY_SPEC.md) - Detailed iOS implementation reference
- [Android Auto Quality Guidelines](https://developer.android.com/docs/quality-guidelines/car-app-quality)
- [Car App Library Training](https://developer.android.com/training/cars/apps)
- [Car Samples GitHub](https://github.com/android/car-samples)
- [App Architecture Guide](https://developer.android.com/topic/architecture)

### Material 3 and Android design (read 2026-12-10)

The m3.material.io pages render client-side and came back empty through the fetch tool, so their text was not read. The component facts above come from the Android developer docs and the Material Components for Android docs, which link to those M3 pages. Check the spec pages in a browser before pixel-level decisions.

- [Material Design 3 in Compose](https://developer.android.com/develop/ui/compose/designsystems/material3) - theming, `ColorScheme`, dynamic colour (Android 12+), type scale, shape scale, tonal elevation, button emphasis
- [Build adaptive navigation](https://developer.android.com/develop/ui/compose/layouts/adaptive/build-adaptive-navigation) - `NavigationSuiteScaffold`: navigation bar when compact, rail otherwise
- [Build a list-detail layout](https://developer.android.com/develop/ui/compose/layouts/adaptive/list-detail) - `NavigableListDetailPaneScaffold`, supporting pane, back behaviour, predictive back opt-in
- [Bottom sheets (Compose)](https://developer.android.com/develop/ui/compose/components/bottom-sheets) - `ModalBottomSheet`, `SheetState`
- [Bottom sheets (Material Components for Android)](https://github.com/material-components/material-components-android/blob/master/docs/components/BottomSheet.md) - standard vs modal: standard co-exists with the main UI and has no scrim, modal blocks the screen with a scrim; drag handle
- [App bars](https://developer.android.com/develop/ui/compose/components/app-bars) - top app bar types and scroll behaviour
- [Chips](https://developer.android.com/develop/ui/compose/components/chip) - assist, filter, input, suggestion
- [Floating action button](https://developer.android.com/develop/ui/compose/components/fab) - FAB, small, large, extended; "center location" on a map as a use case
- [Color theming (Material Components for Android)](https://github.com/material-components/material-components-android/blob/master/docs/theming/Color.md) - colour roles, surface container roles, dynamic colour, harmonization of reserved colours
- [System bar protection and edge-to-edge](https://developer.android.com/develop/ui/compose/system/system-bars) - edge-to-edge enforced at target SDK 35, `enableEdgeToEdge()`
- [Predictive back](https://developer.android.com/guide/navigation/custom-back/predictive-back-gesture) - `BackHandler`, `PredictiveBackHandler`
- [Material Symbols guide](https://developers.google.com/fonts/docs/material_symbols) - fill, weight, grade and optical size axes
- [Jetpack Glance](https://developer.android.com/develop/ui/compose/glance) and [Glance theme](https://developer.android.com/develop/ui/compose/glance/theme) - `GlanceTheme` uses dynamic colours where supported, else the Material baseline; custom `ColorProviders`
- [Live Update notifications](https://developer.android.com/develop/ui/views/notifications/live-update) - Android 16 (API 36); `ProgressStyle`, ongoing, `POST_PROMOTED_NOTIFICATIONS`, status chip, user-initiated and Unpin guidance
- [Notification channels](https://developer.android.com/develop/ui/compose/notifications/channels) - required from API 26
- [Car App Library overview](https://developer.android.com/training/cars/apps/library), [templates overview](https://developer.android.com/design/ui/cars/guides/templates/overview) and [POI apps](https://developer.android.com/training/cars/apps/poi) - Place List (map), Pane, List templates; POI category
- [M3 spec pages (not read, see above)](https://m3.material.io/components/navigation-bar/guidelines), [bottom sheets](https://m3.material.io/components/bottom-sheets/guidelines), [dynamic color](https://m3.material.io/styles/color/dynamic/user-generated-source)
- Backend: `~/Code/bridge-up/docs/ws-client-guide.md` (channels) and `docs/push-client-guide.md` (APNs only today)
- iOS reference: `bridge-up-app/docs/status-colours.json`, `docs/TODO-responsible-boats-list.md`, `BridgeUpApp/Views/{ContentView,HomeView,BridgesListView,BridgeDetailView,BoatDetailView,ShipStripView,SettingsView}.swift`
