import { GlassSearchField } from "@tygann/glasskit/react";

let query = "";
let notify = () => {};
export function catalogSearchValue() {
  return query;
}
export function bindCatalogSearch(handler: () => void) {
  notify = handler;
}
// React owns the value (including the upstream clear affordance). The existing
// domain adapter still owns filter/sort and the sheet's native focus lifecycle.
export function FestivalSearchField() {
  return (
    <div id="searchWrap">
      <GlassSearchField
        label="Search festivals"
        placeholder="Search"
        focusRing
        defaultValue={query}
        ref={(input) => {
          if (input) {
            input.id = "search";
            input.autocomplete = "off";
          }
        }}
        onValueChange={(value) => {
          query = value;
          notify();
        }}
      />
    </div>
  );
}
