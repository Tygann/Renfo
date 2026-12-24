import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { DetailWeatherCard, Forecast } from "../../src/ui/detail/DetailWeather";
it("keeps weather hidden before a festival is selected", () =>
  expect(renderToStaticMarkup(<DetailWeatherCard />)).toContain(
    'id="detailWeatherCard" hidden=""',
  ));
it("renders expandable forecast with today and precipitation labels", () => {
  const day = {
    dayLabel: "Today",
    tempHigh: "80°",
    tempLow: "50°",
    iconMarkup: "",
    precipChancePercent: 30,
  };
  const output = renderToStaticMarkup(
    <Forecast days={[day, { ...day, dayLabel: "Tomorrow" }]} refreshIcons={() => {}} />,
  );
  expect(output).toContain('class="is-collapsed"');
  expect(output).toContain('aria-expanded="false"');
  expect(output).toContain("30%");
});
