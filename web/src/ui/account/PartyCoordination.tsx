import { useEffect, useId, useRef, useState } from "react";
import {
  fetchPartyCoordination,
  MeetupCommandError,
  type PartyCoordination,
  type PartyCoordinationCommand,
  type PartyPoint,
} from "./MeetupState";
type Coordinates = { latitude: number; longitude: number };
type MapInstance = {
  region: { center: Coordinates };
  addAnnotations?: (annotations: unknown[]) => void;
  removeAnnotations?: (annotations: unknown[]) => void;
  destroy?: () => void;
  addEventListener?: (name: string, handler: () => void) => void;
  removeEventListener?: (name: string, handler: () => void) => void;
};
type MapSDK = {
  Map: new (id: string, options: Record<string, unknown>) => MapInstance;
  Coordinate: new (latitude: number, longitude: number) => Coordinates;
  CoordinateSpan: new (latitudeDelta: number, longitudeDelta: number) => unknown;
  CoordinateRegion: new (center: Coordinates, span: unknown) => { center: Coordinates };
  MarkerAnnotation: new (
    coordinate: Coordinates,
    options: Record<string, unknown>,
  ) => unknown;
};
function validCoordinate(value: Coordinates) {
  return (
    Number.isFinite(value.latitude) &&
    Number.isFinite(value.longitude) &&
    Math.abs(value.latitude) <= 90 &&
    Math.abs(value.longitude) <= 180
  );
}
function rounded(value: number) {
  return Math.round(value * 100000) / 100000;
}
// MapKit owns only the empty host below. No user position controls or
// geolocation API are enabled; the user explicitly chooses a stationary point.
function MeetingMap({
  point,
  editable,
  onCenter,
}: {
  point: PartyPoint | null;
  editable: boolean;
  onCenter: (center: Coordinates) => void;
}) {
  const hostId = useId(),
    instance = useRef<MapInstance | null>(null),
    sdkRef = useRef<MapSDK | null>(null),
    initial = useRef(point);
  const marker = useRef<unknown>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const sdk = (window as unknown as { mapkit?: MapSDK }).mapkit;
    if (!sdk?.Map || !sdk.Coordinate || !sdk.CoordinateSpan || !sdk.CoordinateRegion)
      return;
    try {
      const map = new sdk.Map(hostId, {
        showsUserLocation: false,
        showsUserLocationControl: false,
        showsZoomControl: true,
      });
      instance.current = map;
      sdkRef.current = sdk;
      const start = initial.current ?? { latitude: 39.83, longitude: -98.58 };
      const span = initial.current ? 0.025 : 35;
      map.region = new sdk.CoordinateRegion(
        new sdk.Coordinate(start.latitude, start.longitude),
        new sdk.CoordinateSpan(span, span),
      );
      if (initial.current && sdk.MarkerAnnotation && map.addAnnotations) {
        marker.current = new sdk.MarkerAnnotation(
          new sdk.Coordinate(start.latitude, start.longitude),
          { title: initial.current.label },
        );
        map.addAnnotations([marker.current]);
      }
      setReady(true);
    } catch {
      instance.current?.destroy?.();
      instance.current = null;
      sdkRef.current = null;
    }
    return () => {
      instance.current?.destroy?.();
      instance.current = null;
      sdkRef.current = null;
      marker.current = null;
    };
  }, [hostId]);
  function useCenter() {
    const map = instance.current,
      sdk = sdkRef.current;
    if (!map || !sdk || !validCoordinate(map.region.center)) return;
    const next = {
      latitude: rounded(map.region.center.latitude),
      longitude: rounded(map.region.center.longitude),
    };
    if (marker.current) map.removeAnnotations?.([marker.current]);
    if (sdk.MarkerAnnotation && map.addAnnotations) {
      marker.current = new sdk.MarkerAnnotation(
        new sdk.Coordinate(next.latitude, next.longitude),
        { title: "Meeting Spot" },
      );
      map.addAnnotations([marker.current]);
    }
    onCenter(next);
  }
  return (
    <div>
      <div
        id={hostId}
        style={{ width: "100%", height: ready ? 240 : 0 }}
        role="region"
        aria-label="Meeting spot map"
        aria-hidden={!ready}
      />
      {ready && editable && (
        <button
          type="button"
          className="toolbarButton toolbarButton--text"
          onClick={useCenter}
        >
          Use Map Center
        </button>
      )}
      {!ready && (
        <p className="detailEditHelpText">
          {editable
            ? "Map unavailable. Enter a known meeting spot's coordinates instead."
            : "Map unavailable. The meeting coordinates are shown above."}
        </p>
      )}
    </div>
  );
}
export function PartyCoordinationPanel({ groupId }: { groupId: string }) {
  const [snapshot, setSnapshot] = useState<PartyCoordination | null>(null);
  const [error, setError] = useState(""),
    [notice, setNotice] = useState(""),
    [loading, setLoading] = useState(true),
    [mutating, setMutating] = useState(false);
  const [pending, setPending] = useState<PartyCoordinationCommand | null>(null),
    pendingRef = useRef<PartyCoordinationCommand | null>(null);
  const [editor, setEditor] = useState<{
    revision: string;
    point: PartyPoint | null;
  } | null>(null);
  const [label, setLabel] = useState(""),
    [lat, setLat] = useState(""),
    [lon, setLon] = useState(""),
    [showMap, setShowMap] = useState(false);
  const inflight = useRef<{ controller: AbortController; mutation: boolean } | null>(
      null,
    ),
    active = useRef(true),
    expiry = useRef<number | undefined>(undefined);
  function retainPending(command: PartyCoordinationCommand | null) {
    pendingRef.current = command;
    setPending(command);
  }
  function clearPrivatePoint() {
    setSnapshot(null);
    setEditor(null);
    setShowMap(false);
    setLat("");
    setLon("");
    setLabel("");
  }
  async function run(body: PartyCoordinationCommand, mutation = false) {
    if (!active.current || document.visibilityState !== "visible" || !navigator.onLine)
      return;
    if (inflight.current) {
      if (!mutation || inflight.current.mutation) return;
      inflight.current.controller.abort();
    }
    if (!mutation && pendingRef.current) return;
    const controller = new AbortController();
    inflight.current = { controller, mutation };
    const started = performance.now(),
      timeout = window.setTimeout(() => controller.abort(), 8000);
    if (mutation) {
      retainPending(body);
      setMutating(true);
      setError("");
      setNotice("");
      setLoading(false);
    }
    try {
      const data = await fetchPartyCoordination(groupId, body, controller.signal);
      if (
        !active.current ||
        inflight.current?.controller !== controller ||
        controller.signal.aborted
      )
        return;
      const ms =
        Math.min(30000, Date.parse(data.expiresAt) - Date.parse(data.serverNow)) -
        (performance.now() - started);
      if (ms <= 0 || !Number.isFinite(ms))
        throw new Error("Party ended or its status expired.");
      setSnapshot(data);
      setError("");
      window.clearTimeout(expiry.current);
      expiry.current = window.setTimeout(() => {
        clearPrivatePoint();
        setError("Party status expired. Refresh to check access.");
      }, ms);
      if (mutation) {
        retainPending(null);
        setNotice(
          body.op === "set_arrival" ? "Arrival status updated." : "Rendezvous updated.",
        );
      }
    } catch (e) {
      if (!active.current || inflight.current?.controller !== controller) return;
      clearPrivatePoint();
      setError(
        controller.signal.aborted
          ? "Connection interrupted. Refresh or retry."
          : e instanceof Error
            ? e.message
            : "Party status unavailable.",
      );
      if (e instanceof MeetupCommandError && [400, 401, 403, 404, 409].includes(e.status))
        retainPending(null);
    } finally {
      window.clearTimeout(timeout);
      if (inflight.current?.controller === controller) {
        inflight.current = null;
        if (active.current) {
          setLoading(false);
          setMutating(false);
        }
      }
    }
  }
  useEffect(() => {
    active.current = true;
    void run({ op: "coordination" });
    const poll = window.setInterval(() => void run({ op: "coordination" }), 15000);
    function visibility(event: Event) {
      if (
        event.type !== "pagehide" &&
        document.visibilityState === "visible" &&
        navigator.onLine
      ) {
        void run({ op: "coordination" });
        return;
      }
      inflight.current?.controller.abort();
      inflight.current = null;
      window.clearTimeout(expiry.current);
      clearPrivatePoint();
      retainPending(null);
      setNotice("");
      setMutating(false);
      setLoading(false);
      setError("Party status unavailable. Refresh when connected.");
    }
    document.addEventListener("visibilitychange", visibility);
    window.addEventListener("offline", visibility);
    window.addEventListener("online", visibility);
    window.addEventListener("pagehide", visibility);
    window.addEventListener("pageshow", visibility);
    return () => {
      active.current = false;
      inflight.current?.controller.abort();
      inflight.current = null;
      window.clearTimeout(expiry.current);
      window.clearInterval(poll);
      document.removeEventListener("visibilitychange", visibility);
      window.removeEventListener("offline", visibility);
      window.removeEventListener("online", visibility);
      window.removeEventListener("pagehide", visibility);
      window.removeEventListener("pageshow", visibility);
    };
    // All request functions are bound to this keyed group; mutable request
    // state is in refs so the interval does not restart after a response.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [groupId]);
  useEffect(() => {
    if (editor && editor.revision !== snapshot?.meetingRevision) {
      setEditor(null);
      setLat("");
      setLon("");
      setLabel("");
    }
  }, [editor, snapshot?.meetingRevision]);
  function edit(state: PartyCoordination) {
    setEditor({ revision: state.meetingRevision, point: state.rendezvous });
    setShowMap(false);
    setLabel(state.rendezvous?.label ?? "");
    setLat(state.rendezvous?.latitude.toString() ?? "");
    setLon(state.rendezvous?.longitude.toString() ?? "");
  }
  const pointInput = { latitude: Number(lat), longitude: Number(lon) };
  const clean = label.trim(),
    valid =
      !!clean &&
      clean.length <= 60 &&
      !/[\u0000-\u001f\u007f]/.test(clean) &&
      !!lat.trim() &&
      !!lon.trim() &&
      validCoordinate(pointInput);
  const myArrival =
    snapshot?.members.find((member) => member.id === snapshot.memberId)?.arrived === true;
  return (
    <section aria-label="Rendezvous">
      <h3>Rendezvous</h3>
      {loading && <p role="status">Loading rendezvous…</p>}
      {snapshot && (
        <>
          {snapshot.rendezvous ? (
            <>
              <p>{snapshot.rendezvous.label}</p>
              <p className="detailEditHelpText">
                {snapshot.rendezvous.latitude.toFixed(5)},{" "}
                {snapshot.rendezvous.longitude.toFixed(5)}
              </p>
              <button
                type="button"
                className="toolbarButton toolbarButton--text"
                onClick={() => setShowMap((v) => !v)}
              >
                {showMap ? "Hide Meeting Map" : "View Meeting Spot"}
              </button>
              {showMap && (
                <MeetingMap
                  key={snapshot.meetingRevision}
                  point={snapshot.rendezvous}
                  editable={false}
                  onCenter={() => {}}
                />
              )}
              <button
                type="button"
                className="toolbarButton toolbarButton--text"
                disabled={mutating}
                onClick={() =>
                  void run(
                    {
                      op: "set_arrival",
                      expectedMeetingRevision: snapshot.meetingRevision,
                      expectedArrivalRevision: snapshot.arrivalRevision,
                      arrived: !myArrival,
                    },
                    true,
                  )
                }
              >
                {myArrival ? "Undo Arrived" : "I've Arrived"}
              </button>
              <ul className="friendsList">
                {snapshot.members.map((member) => (
                  <li key={member.id} className="friendsRow">
                    <span className="friendsName">
                      {member.alias}
                      {member.id === snapshot.memberId ? " (You)" : ""}
                    </span>
                    <span>{member.arrived ? "Arrived" : "Not marked arrived"}</span>
                  </li>
                ))}
              </ul>
            </>
          ) : (
            <p role="status">No meeting spot yet.</p>
          )}
          {snapshot.isOwner && (
            <div className="friendsActions">
              <button
                type="button"
                className="toolbarButton toolbarButton--text"
                disabled={mutating}
                onClick={() => edit(snapshot)}
              >
                {snapshot.rendezvous ? "Change Meeting Spot" : "Set Meeting Spot"}
              </button>
              {snapshot.rendezvous && (
                <button
                  type="button"
                  className="toolbarButton toolbarButton--text"
                  disabled={mutating}
                  onClick={() => {
                    if (confirm("Clear the meeting spot and reset arrival status?"))
                      void run(
                        {
                          op: "clear_rendezvous",
                          expectedMeetingRevision: snapshot.meetingRevision,
                        },
                        true,
                      );
                  }}
                >
                  Clear Meeting Spot
                </button>
              )}
            </div>
          )}
          <p className="detailEditHelpText">
            Arrival is self-reported. The meeting spot is shared with the party, not your
            live location.
          </p>
        </>
      )}
      {editor && snapshot?.isOwner && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            if (!valid || mutating) return;
            const expectedMeetingRevision = editor.revision;
            setEditor(null);
            void run(
              {
                op: "set_rendezvous",
                expectedMeetingRevision,
                label: clean,
                latitude: rounded(pointInput.latitude),
                longitude: rounded(pointInput.longitude),
              },
              true,
            );
          }}
        >
          <MeetingMap
            point={editor.point}
            editable
            onCenter={(center) => {
              setLat(center.latitude.toString());
              setLon(center.longitude.toString());
            }}
          />
          <label>
            Meeting spot name
            <input
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              maxLength={60}
            />
          </label>
          <label>
            Latitude
            <input
              type="number"
              step="0.00001"
              min="-90"
              max="90"
              value={lat}
              onChange={(e) => setLat(e.target.value)}
            />
          </label>
          <label>
            Longitude
            <input
              type="number"
              step="0.00001"
              min="-180"
              max="180"
              value={lon}
              onChange={(e) => setLon(e.target.value)}
            />
          </label>
          <p className="detailEditHelpText">
            Saving a new point resets everyone's arrival status.
          </p>
          <button
            type="submit"
            className="toolbarButton toolbarButton--text"
            disabled={!valid || mutating}
          >
            Save Meeting Spot
          </button>
          <button
            type="button"
            className="toolbarButton toolbarButton--text"
            onClick={() => setEditor(null)}
          >
            Cancel
          </button>
        </form>
      )}
      {mutating && <p role="status">Updating rendezvous…</p>}
      {error && (
        <div role="alert">
          <p>{error}</p>
          {pending && (
            <button
              type="button"
              className="toolbarButton toolbarButton--text"
              disabled={mutating}
              onClick={() => void run(pending, true)}
            >
              Retry
            </button>
          )}
          <button
            type="button"
            className="toolbarButton toolbarButton--text"
            disabled={mutating}
            onClick={() => {
              retainPending(null);
              void run({ op: "coordination" });
            }}
          >
            Refresh Rendezvous
          </button>
        </div>
      )}
      {notice && <p role="status">{notice}</p>}
    </section>
  );
}
