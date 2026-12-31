import { useEffect, useState } from "react";
import { AppIcon } from "../shared/AppIcon";
import { SocialAction, SocialEmpty, useSocialBackAction } from "./SocialPresentation";
import { StockRowDisclosureGlyph } from "../shared/StockToolbarGlyph";
import {
  refreshPeople,
  selectPeopleMember,
  startPeopleShare,
  stopPeopleShare,
  usePeople,
  type PeopleMember,
} from "./PeopleState";
import { stopSharing, useMeetups } from "./MeetupState";

function Portrait({ person }: { person: PeopleMember }) {
  const [failed, setFailed] = useState(false);
  useEffect(() => setFailed(false), [person.id, person.avatar_url]);
  return (
    <span className="friendsAvatar" aria-hidden="true">
      {failed ? (
        person.alias.slice(0, 1).toUpperCase()
      ) : (
        <img src={person.avatar_url} alt="" onError={() => setFailed(true)} />
      )}
    </span>
  );
}
export function PeopleStopButton() {
  const people = usePeople(),
    party = useMeetups();
  const direct = people.active.length > 0 || !!people.pending;
  return direct || party.sharing ? (
    <button
      type="button"
      className="meetupStopButton toolbarButton toolbarButton--text"
      onClick={() => {
        if (direct) void stopPeopleShare();
        if (party.sharing) void stopSharing();
      }}
    >
      Stop Sharing
    </button>
  ) : null;
}
export function PeopleContent({
  friends,
  parties,
}: {
  friends: () => void;
  parties: () => void;
}) {
  const s = usePeople();
  const person = s.members?.find((m) => m.id === s.selected);
  const [confirm, setConfirm] = useState<string | null>(null);
  const select = (id: string | null) => {
    setConfirm(null);
    selectPeopleMember(id);
  };
  useSocialBackAction(!!s.selected, () => select(null), person?.alias ?? "Friend");
  useEffect(() => {
    return () => {
      selectPeopleMember(null);
    };
  }, []);
  useEffect(() => {
    if (!person || person.id !== confirm || s.busy) setConfirm(null);
  }, [person?.id, confirm, s.busy]);
  const status = person?.location ? "Approximate location live" : "Location unavailable";
  return (
    <div className="friendsContent socialContent" aria-busy={s.busy}>
      {s.error && (
        <div role="alert">
          <p>{s.error}</p>
          <SocialAction disabled={s.busy} onClick={refreshPeople}>
            Refresh People
          </SocialAction>
        </div>
      )}
      {s.notice && <p role="status">{s.notice}</p>}
      {s.selected ? (
        person ? (
          <>
            <div className="peopleIdentity">
              <Portrait person={person} />
              <h3>{person.alias}</h3>
              <p>{status}</p>
            </div>
            {s.active.includes(person.id) || s.pending === person.id ? (
              <SocialAction onClick={() => void stopPeopleShare(person.id)}>
                Stop Sharing
              </SocialAction>
            ) : person.outgoingDeadline > performance.now() ? (
              <>
                <p>Location sharing may be active on another device.</p>
                <SocialAction
                  disabled={s.busy}
                  onClick={() => void stopPeopleShare(person.id)}
                >
                  Stop Sharing
                </SocialAction>
              </>
            ) : confirm === person.id ? (
              <section aria-label="Confirm location sharing">
                <p>
                  Share your approximate location with {person.alias} while Renfo is open,
                  for up to four hours. You can stop at any time.
                </p>
                <div className="socialEmptyActions">
                  <SocialAction onClick={() => setConfirm(null)}>Cancel</SocialAction>
                  <SocialAction
                    onClick={() => {
                      setConfirm(null);
                      void startPeopleShare(person.id);
                    }}
                  >
                    Share Location
                  </SocialAction>
                </div>
              </section>
            ) : (
              <SocialAction
                disabled={s.busy || s.active.length >= 8}
                onClick={() => setConfirm(person.id)}
              >
                Share My Location
              </SocialAction>
            )}
            {s.busy && <p role="status">Updating…</p>}
            <p className="sectionRowMeta peopleNote">
              Only this friend receives your approximate location. Sharing is not
              reciprocal. Precision finding is available only on supported native devices.
            </p>
          </>
        ) : (
          <SocialEmpty
            icon="users"
            title="Friend unavailable"
            description="Refresh People or return to your friends."
          />
        )
      ) : (
        <>
          {s.members === null && !s.error ? (
            <p role="status">Loading People…</p>
          ) : s.members?.length ? (
            <section aria-label="Friends">
              <p className="panelSectionHeading">Friends</p>
              <div className="sectionList panelSurface detailCard">
                {s.members.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    className="settingsRow panelRow panelRow--interactive sectionRow sectionRowMultiline"
                    onClick={() => select(m.id)}
                  >
                    <Portrait person={m} />
                    <span className="settingsRowCopy panelRowCopy sectionRowBody">
                      <span className="settingsRowLabel panelRowLabel sectionRowTitle">
                        {m.alias}
                      </span>
                      <span className="sectionRowMeta">
                        {m.location
                          ? "Approximate location live"
                          : "Location unavailable"}
                      </span>
                    </span>
                    {s.active.includes(m.id) && (
                      <span aria-label="Sharing with this friend">
                        <AppIcon name="map-pin" width={18} height={18} />
                      </span>
                    )}
                    <span
                      className="settingsChevron panelRowTrailing sectionRowTrailing"
                      aria-hidden="true"
                    >
                      <StockRowDisclosureGlyph />
                    </span>
                  </button>
                ))}
              </div>
            </section>
          ) : (
            !s.error && (
              <SocialEmpty
                icon="users"
                title="No friends yet"
                description="Adding friends never shares your location."
              />
            )
          )}
          <div className="sectionList panelSurface detailCard">
            <button
              type="button"
              className="settingsRow panelRow panelRow--interactive sectionRow"
              onClick={friends}
            >
              <span
                className="settingsRowIcon panelRowIcon sectionRowIcon"
                data-tint="blue"
                aria-hidden="true"
              >
                <AppIcon name="users" weight="fill" width={18} height={18} />
              </span>
              <span className="settingsRowCopy panelRowCopy sectionRowBody">
                Manage Friends
              </span>
              <span
                className="settingsChevron panelRowTrailing sectionRowTrailing"
                aria-hidden="true"
              >
                <StockRowDisclosureGlyph />
              </span>
            </button>
            <button
              type="button"
              className="settingsRow panelRow panelRow--interactive sectionRow"
              onClick={parties}
            >
              <span
                className="settingsRowIcon panelRowIcon sectionRowIcon"
                data-tint="green"
                aria-hidden="true"
              >
                <AppIcon name="map-pin" weight="fill" width={18} height={18} />
              </span>
              <span className="settingsRowCopy panelRowCopy sectionRowBody">Parties</span>
              <span
                className="settingsChevron panelRowTrailing sectionRowTrailing"
                aria-hidden="true"
              >
                <StockRowDisclosureGlyph />
              </span>
            </button>
          </div>
        </>
      )}
    </div>
  );
}
