import { IconToolbarButton } from "../shared/TouchToolbar";
import { StockToolbarGlyph } from "../shared/StockToolbarGlyph";
// React owns this stable structural panel; stateful child hosts are migrated independently.

export function NearbyCheckInDialog() {
  return (
    <div id="nearbyCheckInModal" hidden>
      <button
        id="nearbyCheckInBackdrop"
        type="button"
        aria-label="Cancel nearby check-in"
      />
      <section
        id="nearbyCheckInDialog"
        className="glassOutline"
        role="dialog"
        aria-modal="true"
        aria-labelledby="nearbyCheckInTitle"
      >
        <header className="nearbyCheckInHeader">
          <div>
            <p id="nearbyCheckInEyebrow">{"Nearby Check In"}</p>
            <h2 id="nearbyCheckInTitle">{"Choose a Festival"}</h2>
          </div>
          <IconToolbarButton
            id="nearbyCheckInCloseBtn"
            type="button"
            toolbarClassName="dialogCloseToolbar"
            aria-label="Close nearby check-in"
            title="Close"
          >
            <StockToolbarGlyph name="x" />
          </IconToolbarButton>
        </header>
        <p id="nearbyCheckInDescription" />
        <div id="nearbyCheckInList" />
      </section>
    </div>
  );
}
