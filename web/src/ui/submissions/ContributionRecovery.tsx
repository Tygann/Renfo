// Stable structural host for the existing submission form controller.
export function ContributionRecovery({
  prefix,
}: {
  prefix: "newFestival" | "detailEdit";
}) {
  return (
    <section id={`${prefix}Recovery`} className="detailEditPanel" hidden>
      <p id={`${prefix}RecoveryStatus`} role="status" aria-live="polite" />
      <div className="detailEditActions">
        <button id={`${prefix}Resume`} type="button" className="reviewApproveBtn" hidden>
          Resume Submission
        </button>
        <button
          id={`${prefix}Discard`}
          type="button"
          className="toolbarButton toolbarButton--text"
          hidden
        >
          Discard Saved Recovery
        </button>
      </div>
    </section>
  );
}
