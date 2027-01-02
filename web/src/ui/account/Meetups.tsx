import { SocialAction, SocialEmpty, useSocialBackAction } from "./SocialPresentation";
import { InviteQRCode } from "./InviteQRCode";
import { isInvitationOrigin } from "./InvitationOrigin";
import { useEffect, useRef, useState } from "react";
import { PartyCoordinationPanel } from "./PartyCoordination";
import {
  createMeetup,
  inviteFriend,
  previewInvitation,
  clearInvitationPreview,
  acceptInvitationPreview,
  leaveMeetup,
  loadMeetups,
  refreshMeetup,
  removeMeetupMember,
  selectMeetup,
  showMeetupList,
  startSharing,
  stopSharing,
  useMeetups,
} from "./MeetupState";
type Friend = { id: string; username: string; status: string };
function token() {
  return [...crypto.getRandomValues(new Uint8Array(16))]
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}
function partyToken(raw: string): string | null {
  const value = raw.trim();
  if (/^[a-f0-9]{32}$/i.test(value)) return value.toLowerCase();
  try {
    const url = new URL(value);
    if (
      !isInvitationOrigin(url.origin) ||
      url.username ||
      url.password ||
      url.pathname !== "/" ||
      url.search
    )
      return null;
    return url.hash.match(/^#meetup=([a-f0-9]{32})$/i)?.[1]?.toLowerCase() ?? null;
  } catch {
    return null;
  }
}
export function MeetupStopButton() {
  const state = useMeetups();
  return state.sharing ? (
    <button
      className="meetupStopButton toolbarButton toolbarButton--text"
      onClick={() => void stopSharing()}
      type="button"
    >
      Stop Sharing
    </button>
  ) : null;
}
export function MeetupsContent({
  loadFriends,
}: {
  loadFriends: () => Promise<Friend[]>;
}) {
  const state = useMeetups();
  const [landing, setLanding] = useState<"create" | "join" | null>(null);
  const [name, setName] = useState("");
  const [code, setCode] = useState("");
  const [friends, setFriends] = useState<Friend[]>([]);
  const [friendError, setFriendError] = useState("");
  const createKey = useRef<string | null>(null),
    inviteKey = useRef<{
      target: string;
      token: string;
      groupId: string;
      deadline: number;
    } | null>(null);
  useEffect(() => {
    if (!state.current && !state.groups) void loadMeetups();
  }, []); // fresh mounted panel, no automatic join
  useEffect(() => {
    let active = true;
    if (!state.current?.isOwner) return;
    setFriendError("");
    void loadFriends()
      .then((list) => {
        if (active) setFriends(list.filter((f) => f.status === "friend"));
      })
      .catch(() => {
        if (active) setFriendError("Friends unavailable. Refresh and try again.");
      });
    return () => {
      active = false;
    };
  }, [state.current?.id, state.current?.isOwner]);
  const disabled = state.busy || state.sharing;
  function joinCode(value: string) {
    const parsed = partyToken(value);
    if (parsed) void previewInvitation(undefined, parsed);
  }
  const current = state.current;
  useSocialBackAction(
    !current && !!(landing || state.preview),
    () => {
      if (state.busy) return;
      if (state.preview) {
        clearInvitationPreview();
        return;
      }
      setLanding(null);
      setCode("");
      setName("");
      createKey.current = null;
    },
    state.preview
      ? "Invitation"
      : landing === "create"
        ? "Create Meetup"
        : landing === "join"
          ? "Join Meetup"
          : null,
  );
  return (
    <div className="friendsContent socialContent" aria-busy={state.busy}>
      {(current || landing || state.preview) && (
        <p className="detailEditHelpText">
          Meetups are private and expire in four hours. Only accepted friends who both
          actively share can see each other’s approximate location. Sharing stops when you
          leave Renfo or go offline.
        </p>
      )}
      {state.error && (
        <div role="alert">
          <p>{state.error}</p>
          <button
            type="button"
            className="toolbarButton toolbarButton--text"
            disabled={disabled}
            onClick={() => void refreshMeetup()}
          >
            Refresh
          </button>
        </div>
      )}
      {current ? (
        <>
          <div className="friendsActions">
            <button
              className="toolbarButton toolbarButton--text"
              type="button"
              disabled={state.busy}
              onClick={() => {
                setLanding(null);
                showMeetupList();
              }}
            >
              All Meetups
            </button>
            <button
              className="toolbarButton toolbarButton--text"
              type="button"
              disabled={state.busy}
              onClick={() => {
                if (
                  confirm(
                    current.isOwner
                      ? "End this meetup for everyone?"
                      : "Leave this meetup?",
                  )
                )
                  void leaveMeetup();
              }}
            >
              {current.isOwner ? "End Meetup" : "Leave Meetup"}
            </button>
          </div>
          <h3>{current.name}</h3>
          <p className="detailEditHelpText">
            Ends{" "}
            {new Date(current.expiresAt).toLocaleTimeString([], {
              hour: "numeric",
              minute: "2-digit",
            })}
          </p>
          {state.sharing ? (
            <>
              <p role="status">Sharing approximate location.</p>
              <button
                className="toolbarButton toolbarButton--text"
                type="button"
                onClick={() => void stopSharing()}
              >
                Stop Sharing
              </button>
            </>
          ) : (
            <button
              className="toolbarButton toolbarButton--text"
              type="button"
              disabled={state.busy}
              onClick={() => void startSharing()}
            >
              {state.busy ? "Connecting…" : "Share My Approximate Location"}
            </button>
          )}
          {state.busy && !state.sharing && (
            <button
              className="toolbarButton toolbarButton--text"
              type="button"
              onClick={() => void stopSharing()}
            >
              Cancel
            </button>
          )}
          <section>
            <h3>Friends in this meetup</h3>
            <ul className="friendsList">
              {current.members.map((person) => (
                <li className="friendsRow" key={person.id}>
                  <span className="friendsAvatar" aria-hidden="true">
                    {person.alias.slice(0, 1).toUpperCase()}
                  </span>
                  <span className="friendsName">
                    {person.alias}
                    {person.id === current.memberId ? " (You)" : ""}
                  </span>
                  <span>
                    {state.sharing && state.markers.some((m) => m.id === person.id)
                      ? "Approximate location live"
                      : person.id === current.memberId && state.sharing
                        ? "Sharing"
                        : "Location unavailable"}
                  </span>
                  {current.isOwner && person.id !== current.memberId && (
                    <button
                      type="button"
                      className="toolbarButton toolbarButton--text"
                      disabled={state.busy}
                      aria-label={`Remove ${person.alias}`}
                      onClick={() => {
                        if (confirm(`Remove ${person.alias} from this meetup?`))
                          void removeMeetupMember(person.id);
                      }}
                    >
                      Remove
                    </button>
                  )}
                </li>
              ))}
            </ul>
          </section>
          <PartyCoordinationPanel key={current.id} groupId={current.id} />
          {current.isOwner && (
            <section>
              <h3>Invite a Friend</h3>
              {friendError && <p role="status">{friendError}</p>}
              {friends.length === 0 && !friendError && (
                <p className="detailEditHelpText">Add accepted friends first.</p>
              )}
              <ul className="friendsList">
                {friends.map((friend) => (
                  <li key={friend.id} className="friendsRow">
                    <span className="friendsName">{friend.username}</span>
                    <button
                      className="toolbarButton toolbarButton--text"
                      type="button"
                      disabled={disabled}
                      aria-label={`Invite ${friend.username}`}
                      onClick={() => {
                        if (
                          !inviteKey.current ||
                          inviteKey.current.target !== friend.id ||
                          inviteKey.current.groupId !== current.id ||
                          inviteKey.current.deadline <= performance.now()
                        )
                          inviteKey.current = {
                            target: friend.id,
                            groupId: current.id,
                            token: token(),
                            deadline: performance.now() + 10 * 60 * 1000,
                          };
                        void inviteFriend(
                          friend.id,
                          inviteKey.current.token,
                          inviteKey.current.deadline,
                        );
                      }}
                    >
                      Invite
                    </button>
                  </li>
                ))}
              </ul>
              {state.inviteLink && (
                <div>
                  <InviteQRCode
                    key={state.inviteLink}
                    link={state.inviteLink}
                    deadline={state.inviteLinkDeadline}
                    disabled={state.busy}
                    inputId="meetupInviteLink"
                    description="Only the selected signed-in friend can use this invitation, for up to ten minutes."
                  />
                </div>
              )}
            </section>
          )}
        </>
      ) : (
        <>
          {state.groups === null && !state.error ? (
            <p role="status">Loading meetups…</p>
          ) : (
            !landing &&
            !state.preview && (
              <section className="socialLanding">
                {!state.groups?.length &&
                !state.invitations.length &&
                !state.invitationToken ? (
                  <SocialEmpty
                    icon="map-pin"
                    title="No active meetups."
                    description="Create a private meetup or join with an invitation. Location sharing is always optional."
                  >
                    <SocialAction
                      disabled={disabled}
                      onClick={() => setLanding("create")}
                    >
                      Create Meetup
                    </SocialAction>
                    <button
                      className="socialTextButton"
                      disabled={disabled}
                      onClick={() => setLanding("join")}
                    >
                      Join Meetup
                    </button>
                  </SocialEmpty>
                ) : (
                  <ul className="friendsList">
                    {state.groups?.map((g) => (
                      <li key={g.id} className="friendsRow">
                        <span className="friendsName">{g.name}</span>
                        <button
                          className="toolbarButton toolbarButton--text"
                          type="button"
                          disabled={state.busy}
                          onClick={() => void selectMeetup(g.id)}
                        >
                          Open
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
                {(!!state.groups?.length ||
                  !!state.invitations.length ||
                  !!state.invitationToken) && (
                  <div className="socialListActions">
                    <SocialAction
                      disabled={disabled}
                      onClick={() => setLanding("create")}
                    >
                      Create Meetup
                    </SocialAction>
                    <button
                      className="socialTextButton"
                      disabled={disabled}
                      onClick={() => setLanding("join")}
                    >
                      Join Meetup
                    </button>
                  </div>
                )}
              </section>
            )
          )}
          {state.preview ? (
            <section aria-label="Invitation Preview">
              <h3>{state.preview.name}</h3>
              <p>
                Invitation expires{" "}
                {new Date(state.preview.expiresAt).toLocaleTimeString([], {
                  hour: "numeric",
                  minute: "2-digit",
                })}
                .
              </p>
              <h4>Members you know</h4>
              <ul className="friendsList">
                {state.preview.members.map((person) => (
                  <li className="friendsRow" key={person.id}>
                    <span className="friendsAvatar" aria-hidden="true">
                      {person.alias.slice(0, 1).toUpperCase()}
                    </span>
                    <span className="friendsName">{person.alias}</span>
                  </li>
                ))}
              </ul>
              <p>
                Joining never shares your location. Choose whether to share after joining.
              </p>
              <div className="friendsActions">
                <button
                  type="button"
                  className="toolbarButton toolbarButton--text"
                  disabled={state.busy}
                  onClick={() => void acceptInvitationPreview()}
                >
                  Accept Invitation
                </button>
                <button
                  type="button"
                  className="toolbarButton toolbarButton--text"
                  disabled={state.busy}
                  onClick={clearInvitationPreview}
                >
                  Cancel
                </button>
              </div>
            </section>
          ) : null}
          {!state.preview && state.invitations.length > 0 && (
            <section>
              <h3>Invitations</h3>
              <ul className="friendsList">
                {state.invitations.map((i) => (
                  <li className="friendsRow" key={i.id}>
                    <span className="friendsName">
                      {i.name} · {i.invitedBy}
                    </span>
                    <button
                      className="toolbarButton toolbarButton--text"
                      type="button"
                      disabled={state.busy}
                      aria-label={`Review ${i.name}`}
                      onClick={() => void previewInvitation(i.id)}
                    >
                      Review
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}
          {!state.preview && state.invitationToken && (
            <section>
              <p>
                You opened a private meetup invitation. Join only if you recognize the
                sender.
              </p>
              <button
                className="toolbarButton toolbarButton--text"
                type="button"
                disabled={state.busy}
                onClick={() => void previewInvitation(undefined, state.invitationToken)}
              >
                Review Invitation
              </button>
            </section>
          )}
          {!state.preview && landing === "create" && (
            <form
              className="socialEditor"
              onSubmit={(event) => {
                event.preventDefault();
                if (!createKey.current) createKey.current = crypto.randomUUID();
                void createMeetup(name.trim(), createKey.current);
              }}
            >
              <label htmlFor="meetupName">Meetup name</label>
              <div>
                <input
                  id="meetupName"
                  value={name}
                  maxLength={60}
                  onChange={(event) => {
                    setName(event.target.value);
                    createKey.current = null;
                  }}
                  disabled={state.busy}
                />
                <button
                  type="submit"
                  className="toolbarButton toolbarButton--text"
                  disabled={state.busy || !name.trim()}
                >
                  Create Meetup
                </button>
              </div>
            </form>
          )}
          {!state.preview && landing === "join" && (
            <form
              className="socialEditor"
              onSubmit={(event) => {
                event.preventDefault();
                joinCode(code);
              }}
            >
              <label htmlFor="meetupCode">Invitation link or code</label>
              <div>
                <input
                  id="meetupCode"
                  value={code}
                  maxLength={200}
                  onChange={(event) => setCode(event.target.value)}
                  disabled={state.busy}
                />
                <button
                  className="toolbarButton toolbarButton--text"
                  type="submit"
                  disabled={state.busy || !partyToken(code)}
                >
                  Preview Invitation
                </button>
              </div>
            </form>
          )}
        </>
      )}
    </div>
  );
}
