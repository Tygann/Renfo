import { IconToolbarButton } from "../shared/TouchToolbar";
import { StockToolbarGlyph } from "../shared/StockToolbarGlyph";
// Stable sibling overlay: no moving nodes belonging to React's component tree.
export function AvatarCropDialog() {
  return (
    <div id="avatarCropModal" data-avatar-crop="" hidden>
      <button
        type="button"
        className="avatarCropBackdrop"
        data-avatar-cancel=""
        aria-label="Cancel photo crop"
      />
      <section
        className="avatarCropPanel glassOutline"
        role="dialog"
        aria-modal="true"
        aria-labelledby="avatarCropTitle"
      >
        <header className="settingsPageHeader">
          <p id="avatarCropTitle" className="settingsPageTitle">
            {"Adjust Photo"}
          </p>
          <IconToolbarButton
            type="button"
            toolbarClassName="dialogCloseToolbar"
            data-avatar-cancel=""
            aria-label="Close photo editor"
          >
            <StockToolbarGlyph name="x" />
          </IconToolbarButton>
        </header>
        <div className="avatarCropBody">
          <p id="avatarCropHelp" className="avatarCropHint">
            {
              "\n                          Drag to position. Use the corners or zoom buttons to adjust.\n                        "
            }
          </p>
          <div className="avatarCropStage" data-lg-ignore>
            <canvas
              data-avatar-canvas=""
              width={512}
              height={512}
              tabIndex={0}
              aria-label="Position photo"
              aria-describedby="avatarCropHelp avatarKeyboardHelp"
            />
            <div className="avatarCropMask" aria-hidden="true" />
            <div className="avatarCropBounds" aria-hidden="true" />
            <button
              type="button"
              className="avatarCropHandle"
              data-avatar-corner="nw"
              aria-label="Adjust crop from top left"
            />
            <button
              type="button"
              className="avatarCropHandle"
              data-avatar-corner="ne"
              aria-label="Adjust crop from top right"
            />
            <button
              type="button"
              className="avatarCropHandle"
              data-avatar-corner="sw"
              aria-label="Adjust crop from bottom left"
            />
            <button
              type="button"
              className="avatarCropHandle"
              data-avatar-corner="se"
              aria-label="Adjust crop from bottom right"
            />
          </div>
          <div className="avatarZoomButtons" aria-label="Photo zoom controls">
            <button
              type="button"
              className="toolbarButton toolbarButton--icon"
              data-avatar-zoom="out"
              aria-label="Zoom out"
            >
              <i data-lucide="minus" aria-hidden="true" />
            </button>
            <output data-avatar-zoom-value="" aria-live="polite">
              {"100%"}
            </output>
            <button
              type="button"
              className="toolbarButton toolbarButton--icon"
              data-avatar-zoom="in"
              aria-label="Zoom in"
            >
              <i data-lucide="plus" aria-hidden="true" />
            </button>
          </div>
          <div className="avatarPositionControls">
            <p id="avatarKeyboardHelp" className="avatarKeyboardHelp">
              {
                "\n                            Arrow keys move the photo. + and − adjust zoom.\n                          "
              }
            </p>
            <div
              className="avatarPhotoActions"
              role="group"
              aria-label="Photo position controls"
            >
              <button
                type="button"
                className="toolbarButton toolbarButton--icon"
                data-avatar-pan="left"
                aria-label="Move photo left"
              >
                <i data-lucide="arrow-left" aria-hidden="true" />
              </button>
              <button
                type="button"
                className="toolbarButton toolbarButton--icon"
                data-avatar-pan="up"
                aria-label="Move photo up"
              >
                <i data-lucide="arrow-up" aria-hidden="true" />
              </button>
              <button
                type="button"
                className="toolbarButton toolbarButton--icon"
                data-avatar-pan="down"
                aria-label="Move photo down"
              >
                <i data-lucide="arrow-down" aria-hidden="true" />
              </button>
              <button
                type="button"
                className="toolbarButton toolbarButton--icon"
                data-avatar-pan="right"
                aria-label="Move photo right"
              >
                <i data-lucide="arrow-right" aria-hidden="true" />
              </button>
            </div>
            <button
              type="button"
              className="toolbarButton avatarCropReset"
              data-avatar-reset=""
              aria-label="Reset crop"
            >
              {"\n                            Reset\n                          "}
            </button>
          </div>
          <p className="avatarCropError" data-avatar-error="" role="alert" hidden />
        </div>
        <footer className="avatarPhotoActions avatarCropActions">
          <button type="button" className="toolbarButton" data-avatar-cancel="">
            {"\n                          Cancel\n                        "}
          </button>
          <button
            type="button"
            className="toolbarButton toolbarButton--primary"
            data-avatar-save=""
          >
            {"\n                          Save\n                        "}
          </button>
        </footer>
      </section>
    </div>
  );
}
