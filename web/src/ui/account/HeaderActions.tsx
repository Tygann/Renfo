import { StockToolbarGlyph } from "../shared/StockToolbarGlyph";
import { IconToolbarButton } from "../shared/TouchToolbar";
import { useSyncExternalStore } from "react";
type State = {
  accountBackLabel: string;
  accountBackTitle: string;
  accountBackIcon: "x" | "chevron";
  editVisible: boolean;
  editing: boolean;
  editDisabled: boolean;
  newBackLabel: string;
  newBackTitle: string;
  newBackIcon: "x" | "chevron";
};
let state: State = {
  accountBackLabel: "Back to settings",
  accountBackTitle: "Back",
  accountBackIcon: "chevron",
  editVisible: false,
  editing: false,
  editDisabled: false,
  newBackLabel: "Back to settings",
  newBackTitle: "Back",
  newBackIcon: "chevron",
};
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};
const read = () => state;
export function publishHeaderActions(patch: Partial<State>) {
  if (Object.entries(patch).every(([key, value]) => state[key as keyof State] === value))
    return;
  state = { ...state, ...patch };
  listeners.forEach((listener) => listener());
}
function Icon({ kind }: { kind: "x" | "chevron" | "check" }) {
  return (
    <StockToolbarGlyph name={kind === "chevron" ? "chevron-left" : kind} weight="bold" />
  );
}
export function AccountBack() {
  const current = useSyncExternalStore(subscribe, read, read);
  return (
    <IconToolbarButton
      id="settingsAccountBackBtn"
      toolbarClassName="settingsHeaderBackBtn"
      aria-label={current.accountBackLabel}
      title={current.accountBackTitle}
    >
      <Icon kind={current.accountBackIcon} />
    </IconToolbarButton>
  );
}
export function AccountEdit() {
  const current = useSyncExternalStore(subscribe, read, read);
  return (
    <IconToolbarButton
      id="settingsAccountEditBtn"
      toolbarClassName="settingsHeaderActionBtn"
      hidden={!current.editVisible}
      disabled={current.editDisabled}
      aria-label={current.editing ? "Save account changes" : "Edit account"}
      title={current.editing ? "Save" : "Edit"}
      type={current.editing ? "submit" : "button"}
      form={current.editing ? "authAccountEditForm" : undefined}
    >
      {current.editing ? <Icon kind="check" /> : "Edit"}
    </IconToolbarButton>
  );
}
export function NewFestivalBack() {
  const current = useSyncExternalStore(subscribe, read, read);
  return (
    <IconToolbarButton
      id="settingsNewFestivalBackBtn"
      toolbarClassName="settingsHeaderBackBtn"
      aria-label={current.newBackLabel}
      title={current.newBackTitle}
    >
      <Icon kind={current.newBackIcon} />
    </IconToolbarButton>
  );
}
