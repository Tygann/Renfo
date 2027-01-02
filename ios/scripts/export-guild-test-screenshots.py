#!/usr/bin/env python3
"""Export only named PNGs from the synthetic Guild XCTest fixtures."""
import argparse
import json
from pathlib import Path
import re
import shutil

# Do not upload full result bundles, debug descriptions, or arbitrary screenshots
# from PRs. Pair each approved synthetic fixture with its literal attachment names.
ALLOWED = {
    "testDeviceNotificationSettingsUnverifiedProviderIsDisabled": ("Device notification settings unavailable without provider",),
    "testPrivateMessagesFriendRetryAndModeration": ("Private message retry and report confirmation",),
    "testPrivateMessagesRevocationClearsConfirmedContent": ("Revoked private conversation hides prior content",),
    "testPrivateGuildMessageEntry": ("Private guild conversation",),
    "testPartyRendezvousAndSelfReportedArrivalWithoutSharing": ("Party rendezvous recovered point", "Party manual arrival without sharing"),
    "testNativeTabsPartyRendezvousAtAccessibilitySize": ("Native People rendezvous empty accessibility", "Native People rendezvous editor accessibility"),
    "testPersonalFriendLinkPreviewAndReceiptRecovery": ("Personal Friend QR", "Friend link explicit preview"),
    "testNativeTabsPersonalFriendLinkAtAccessibilitySize": ("Native People Friend QR accessibility", "Native People friend preview accessibility"),
    "testGuildEventCoordinationSharedRSVPAndPlanningActions": ("Guild event shared RSVP roster", "Guild event planning calendar and reminder"),
    "testFestivalAttendanceExplicitVisibilityAndInterruptedReceipt": ("Attendance default private and dates", "Attendance shared friend plans"),
    "testContributionInitialJournalCheckBlocksEditingAndSubmission": ("Contribution journal loading locks form", "Contribution journal confirmed empty"),
    "testExistingScheduleDraftReopensWithOriginalSeason": ("Existing schedule draft restored",),
    "testPublishedScheduleKeepsConfirmedOpeningsAcrossRefreshFailure": ("Festival schedule retained after refresh failure", "Festival schedule fresh empty result"),
    "testSubmissionDetailHidesPrivateSnapshotWhenAccessRevokedOnResume": ("Submission detail access revoked on resume",),
    "testSubmissionLoadingNavigationAndMemberAccess": ("Submission history initial loading", "Submission history warm return"),
    "testReviewerQueueComparisonAndNotesDismissal": ("Reviewer keyboard dismissal bar",),
    "testGuildPostReactionsRetryChangeAndRemove": ("Guild post reaction confirmed", "Guild post reaction removed"),
    "testFaireProfilePrivacyRetryAndStopSharing": ("Faire profile sharing defaults off", "Faire profile editing keyboard dismissed", "Faire profile interrupted save recovery", "Faire profile sharing stopped"),
    "testFriendFaireProfilePurgesAfterRevocation": ("Friend shared historic Faire profile",),
    "testGuildAnnouncementPreferenceOptInRetryOptOut": ("Guild announcement default off", "Guild announcement opt-out"),
    "testGuildPhotoPostUsesActualPickerAndRetriesIndependently": ("Guild photo native composer preview", "Guild photo confirmed private post"),

    "testNativeTabsFriendFocusPreservesBrowsingPreferenceAndRevocation": ("Native temporary authorized friend focus", "Native browsing camera restored after friend revocation"),
    "testNativeTabsPeopleHubShowsFriendsAndRequestsWithoutLocationConsent": ("Native People hub direct friends and incoming request", "Native People hub nonsharing friend details", "Native People hub accepted request"),
    "testFestivalDetailWeatherLoadingKeepsNativeRowStable": ("Festival detail stable weather loading", "Festival detail stable weather forecast", "Festival detail cached forecast on reentry"),
    "testNativeTabsFullScreenMapControlsAndSearch": ("Native full-screen map toolbar", "Native map search results", "Native map search opens festival detail"),
    "testNativeTabsFestivalMarkerSheetAndRememberedMapList": ("Native Festivals map marker detail sheet", "Native Festivals list remembered after relaunch"),
    "testNativeTabsFriendsEmptyPrimaryActionContrast": ("Native People Add Friend empty light", "Native People Add Friend empty dark"),
    "testNativeTabsMapListAndPeopleLocateAcrossDestinations": (
        "Native Festivals tab list and toolbar", "Native Festivals tab map",
        "Native People tab friends and parties", "Native Guilds tab empty join or create",
    ),
    "testNativeTabsPrimaryGuildAndIndependentNavigationAtAccessibilitySize": (
        "Native primary Guild root accessibility", "Native Guild Members tab accessibility",
    ),
    "testNativeTabsPeopleRecoveryAndWideLayout": (
        "Native People tab recoverable availability error", "Native People tab wide layout", "Native Festivals tab wide map",
    ),
    "testFestivalSearchParityWithCachedFeedAndLargeText": ("Festival search matches full state from cache", "Festival search city accessibility", "Cached search refresh warning remains reachable"),
    "testHideDiscontinuedPreferenceFiltersCatalogAndMapAcrossRelaunch": (
        "Hide discontinued persisted in native Settings", "Discontinued festival removed from native map",
        "Discontinued festival excluded from native search", "Hidden-only catalog accessibility recovery",
    ),
    "testNearbyCheckInDiscoveryOrderingRetryAndFestivalDetailEntry": (
        "Festival nearby check-in loading", "Festival nearby check-in choices", "Festival nearby check-in retry",
        "Festival nearby check-in confirmed", "Festival detail preselected check-in",
    ),
    "testNearbyCheckInPermissionDeniedAndNoCandidatesKeepManualChoice": (
        "Festival nearby permission recovery", "Festival nearby no eligible choices",
    ),
    "testDistanceSortUsesExplicitPermissionAndRecoveryWithoutInlineRows": (
        "Distance sort native Settings recovery","Distance sort native unavailable retry","Distance sort clean nearest first list",
    ),
    "testDistanceSortPersistedAndRestrictedNeverPromptOnEntry": ("Distance sort restricted native alert",),
    "testDistanceSortAndMetadataFromNativeBrowser": ("Festival Sort By native submenu", "Festival Sort By unavailable location"),
    "testFestivalMapFilterUsesCircularNativeGlassInRegularLayout": (
        "Festival map filter regular circles","Festival map filter regular submenu",
    ),
    "testFestivalMapFilterUsesCircularNativeGlassInWideLayout": (
        "Festival map filter wide circles","Festival map filter wide submenu",
    ),
    "testFestivalMapFilterUsesCircularNativeGlassInAccessibilityLayout": (
        "Festival map filter accessibility circles","Festival map filter accessibility submenu",
    ),
    "testMapFestivalSubmenusRemainNativeInWideLayout": (
        "Festival wide options native menu","Festival wide Group By native submenu","Festival wide Sort By native submenu",
    ),
    "testFestivalDetailsCanBeReopenedAfterGoingBack": (
        "Festival options map menu", "Festival Group By native submenu",
        "Festival map grouping selected", "Festival map sort selected",
    ),
    "testGuildEmblemUnsupportedServerDoesNotFallbackWrite": ("Old service preserves emblem draft",),
    "testGuildEmblemUnclaimedOwnerRoundTripAndSameReceipt": (
        "Unclaimed emblem owner preview", "Claimed emblem round-trip",
        "Native emblem symbol options", "Native emblem color options", "Native emblem shape options",
    ),
    "testAddFriendQuerySurvivesAppSwitchWithoutStaleResults": ("Add Friend query after app switch",),
    "testAccountGuildEmblemHeaderCompactAndAccessible": ("Account emblem header compact", "Account emblem header accessibility"),
    "testAccountPrivacyAndBadgesEmptyRecovery": ("Account privacy no primary", "Account Badges empty"),
    "testAccountPrivacyToggleRecoveryAndOwnerIsolation": ("Account privacy enabled",),
    "testAccountGuildBadgeToggleRespondsBeforeReceiptAndGuardsScope": (
        "Guild badge enable intent pending", "Guild badge definite rejection rolled back",
        "Guild badge ambiguous result retains confirmed setting", "Guild badge disable receipt confirmed",
        "Guild badge primary switch resets pending intent", "Guild badge pending intent excluded from replacement owner",
    ),
    "testGuildCreateDraftSurvivesAppSwitchAndCancel": (
        "Create Guild toolbar disabled", "Create Guild toolbar enabled", "Create Guild draft after app switch", "Create Guild standalone emblem preview",
    ),
    "testGuildIdentityPrimaryBadgeConsent": (
        "Guild creation form", "Guild membership list", "Guild overview",
        "Owner members and Add Members", "Add Members invitation sheet",
        "Manage guild sheet", "Invite friends chooser", "Confirmed pending invitation",
        "Guild edit form", "Guild identity form", "Choose primary in Guild More menu",
        "Confirmed primary selection HUD", "Primary marker in Guild list",
        "Profile badge visibility off", "Profile badge visibility on", "Own profile badge",
        "Switched primary within multiple memberships", "Changed badge remains private",
        "Primary action in Guild row context menu",
    ),
    "testGuildIdentityHUDAtAccessibilitySize": (
        "Confirmed primary selection HUD at accessibility size",
    ),
    "testAccountOpensPrimaryGuildAndBackKeepsFullList": ("My Guilds sheet from primary detail",),
    "testAccountMyGuildsSwitchesWithoutChangingPrimary": (
        "My Guilds selector standard", "Switched guild without changing primary",
        "My Guilds selector AX5", "Switched guild without changing primary AX5",
        "Primary crown remains original", "Primary crown remains original AX5",
    ),
    "testAccountPrimaryKnownIdentityStableDuringNativeEntryAndWarmSections": (
        "Guild known primary resolving cold", "Guild known primary settled cold",
        "Guild known primary resolving warm", "Guild known primary settled warm",
        "Guild Members repeated selection and toolbar add",
        "Guild Members initial portrait", "Guild Members retained portrait after rapid switching",
    ),
    "testGuildActivityDefinitiveDenialRequiresFreshMembershipAcrossSections": (
        "Guild activity denial clears prior authorized rows",
        "Guild activity denial remains after failed membership read",
        "Guild membership freshly authorized after activity denial",
        "Guild membership revoked after cross-section denial",
    ),
    "testAccountPrimaryFromLaterPageAndUnavailableFallback": (
        "Account Guilds native navigation row", "Guild destination resolves after native push", "Primary Guild after one native stack update",
        "Guild destination before unavailable fallback", "Guild destination resolving warm AX5", "Guild warm revocation waits inside destination AX5",
    ),
    "testGuildContextMenuClearPrimaryHUD": (
        "Confirmed primary removal HUD", "After primary removal HUD disappears",
    ),
    "testGuildCodeRequiresExplicitPreviewAndJoin": ("Guild members list",),
    "testGuildMemberTitleOwnerPreviewDraftReceiptAndClear": ("Guild member live title preview", "Guild member saved trailing title"),
    "testGuildMemberTitleRoleIsolationAndAccessibility": ("Guild member separate cosmetic title accessibility",),
    "testGuildMembersArtworkAlignedAtRegularAndAccessibilitySize": ("Guild members aligned regular", "Guild members aligned accessibility"),
    "testGuildFeedCenteredLoadingErrorEmptyAndWarmReentry": ("Guild feed centered loading", "Guild feed centered error", "Centered No Guild Activity Yet", "Guild feed retained empty on reentry"),
    "testGuildHubShortContentKeepsRestingGeometryAcrossDrags": (
        "Guild Feed short content after repeated drags", "Guild Events short content after repeated drags",
        "Guild Events compact-height after repeated drags", "Guild Feed compact-height after repeated drags", "Guild Feed compact-height scrolled activity", "Guild Events compact-height scrolled activity",
    ),
    "testGuildPickerGlassAppearance": ("Guild Glass picker Feed light", "Guild Glass picker Feed dark", "Guild Glass picker Members light", "Guild Glass picker Members dark"),
    "testGuildHubNativeSegmentsPinnedHeaderAndSectionActions": ("Guild hub initial Feed", "Guild hub pinned segments and compact title", "Guild hub inline Events", "Guild hub Events pinned segments", "Guild hub inline Members", "Guild hub grouped Members pinned segments"),
    "testGuildFeedLoadsFromGuildDetailAndCommentsOpen": ("Guild feed toolbar composer", "Guild new post sheet", "Guild post ambiguous receipt"),
    "testGuildEventsRetainCenteredEmptyStateAndRecoverAcrossNavigation": ("Guild events centered loading", "Guild events centered empty", "Guild events empty refresh error"),
    "testGuildEventsShowLinkedFaireAndEventDetails": ("Guild event details refreshed",),
    "testGuildEventEditorUsesNativeToolbarAndForm": ("Guild events list standard", "Guild events list AX5", "Guild event creation standard", "Guild event creation AX5"),
    "testFriendGuildBadgeReportRetriesWithoutGuildDisclosure": ("Accepted friend badge",),
    "testGuildDirectoryBrowseSearchRequestAndWithdraw": ("Guild directory offline recovery", "Guild directory paginated browse", "Discoverable guild detail", "Guild join request pending"),
    "testGuildDirectoryAtAccessibilitySize": ("Guild directory accessibility initial", "Guild directory accessibility card", "Guild directory accessibility request"),
    "testGuildDirectoryQuerySurvivesAppSwitchWithoutStaleResults": ("Guild directory restored query fresh results",),
    "testGuildDirectoryOwnerOptInAndManagerDecisions": ("Guild discovery private default", "Guild discovery confirmed owner opt in", "Guild manager join requests"),
    "testGuildUnifiedOwnerDraftConflictAndAtomicSave": ("Unified owner draft after app switch", "Unified editor stale conflict", "Unified confirmed atomic edit", "Unified standalone emblem preview", "Unified owner resume diagnostics"),
    "testGuildUnifiedAdminMetadataAndRevokedDraft": ("Unified admin metadata editor", "Unified admin resume diagnostics"),
    "testGuildUnifiedUnclaimedMetadataAndOldService": ("Unified edit unsupported service",),
    "testGuildUnifiedEditorRecoversInterruptedAuthorizationRead": ("Unified interrupted read pending", "Unified interrupted read recovery"),
    "testGuildUnifiedLandingPreservesAmbiguousReceipt": ("Unified landing protected receipt", "Unified landing confirmed recovery"),
    "testGuildTagAvailabilityDebouncesAndRecovers": ("Inline guild tag availability",),
    "testGuildLandingAtAccessibilitySize": ("Guilds accessibility empty state", "Guild labeled fields accessibility", "Guild standalone emblem accessibility"),
}
PNG_MAGIC = b"\x89PNG\r\n\x1a\n"
UUID = r"[a-fA-F0-9]{8}(?:-[a-fA-F0-9]{4}){3}-[a-fA-F0-9]{12}"
NAME = re.compile(rf"(.+)_\d+_{UUID}\.png")
FILE = re.compile(rf"{UUID}\.png")


def collect(raw: Path, out: Path, require_all=False):
    manifest = json.loads((raw / "manifest.json").read_text())
    found = set()
    out.mkdir(parents=True, exist_ok=True)
    for test in manifest:
        identifier = test.get("testIdentifier", "")
        if not isinstance(identifier, str):
            continue
        for method, titles in ALLOWED.items():
            if identifier != f"RenfoUITests/{method}()":
                continue
            for attachment in test.get("attachments", []):
                name = NAME.fullmatch(attachment.get("suggestedHumanReadableName", ""))
                file = attachment.get("exportedFileName", "")
                if not name or name[1] not in titles or not FILE.fullmatch(file):
                    continue
                key = (method, name[1])
                source = raw / file
                if source.is_symlink() or not source.is_file():
                    raise ValueError(f"Missing regular screenshot for {name[1]}")
                with source.open("rb") as handle:
                    if handle.read(8) != PNG_MAGIC:
                        raise ValueError(f"Not PNG data for {name[1]}")
                if key in found:
                    raise ValueError(f"Duplicate screenshot for {name[1]}")
                found.add(key)
                shutil.copyfile(source, out / f"{name[1]}.png")
    missing = {(method, title) for method, titles in ALLOWED.items() for title in titles} - found
    if require_all and missing:
        raise ValueError("Missing synthetic screenshots: " + ", ".join(sorted(title for _, title in missing)))
    print(f"Collected {len(found)} named synthetic Guild screenshots.")
    return found


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("raw", type=Path)
    parser.add_argument("output", type=Path)
    parser.add_argument("--require-all", action="store_true")
    args = parser.parse_args()
    collect(args.raw, args.output, args.require_all)
