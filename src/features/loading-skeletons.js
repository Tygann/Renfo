// @ts-check

function clampSkeletonCount(value, fallback, max = 12) {
  const normalized = Number(value);
  if (!Number.isFinite(normalized)) return fallback;
  return Math.max(1, Math.min(max, Math.floor(normalized)));
}

function buildSkeletonStyle({ width = "", height = "" } = {}) {
  const parts = [];
  if (width) parts.push(`width:${width}`);
  if (height) parts.push(`height:${height}`);
  return parts.length > 0 ? ` style="${parts.join(";")}"` : "";
}

function buildSkeletonBlockMarkup(className = "", options = {}) {
  const classes = ["loadingSkeletonBlock", className].filter(Boolean).join(" ");
  return `<span class="${classes}"${buildSkeletonStyle(options)}></span>`;
}

function buildFestivalListSkeletonMarkup(options = {}) {
  const groupCount = clampSkeletonCount(options.groupCount, 2, 4);
  const rowsPerGroup = clampSkeletonCount(options.rowsPerGroup, 5, 10);
  const includeHeaders = options.includeHeaders !== false;
  const titleWidths = ["62%", "48%", "71%", "57%", "65%", "53%"];
  const pillWidths = ["54px", "46px", "58px", "42px", "50px", "44px"];
  let markup = "";

  for (let groupIndex = 0; groupIndex < groupCount; groupIndex += 1) {
    if (includeHeaders) {
      markup += `
        <div class="panelSectionTitle sectionHeader loadingSkeletonSectionHeader" aria-hidden="true">
          ${buildSkeletonBlockMarkup("loadingSkeletonLine loadingSkeletonLine--header", {
            width: titleWidths[groupIndex % titleWidths.length],
          })}
        </div>
      `;
    }

    markup += `<div class="panelSurface sectionGroup sectionList loadingSkeletonSurface" aria-hidden="true">`;

    for (let rowIndex = 0; rowIndex < rowsPerGroup; rowIndex += 1) {
      const widthIndex = groupIndex * rowsPerGroup + rowIndex;
      markup += `
        <div class="row panelNavRow sectionRow loadingSkeletonListRow">
          <div class="rowMain">
            ${buildSkeletonBlockMarkup("rowLogo loadingSkeletonAvatar")}
            <div class="loadingSkeletonCopy">
              ${buildSkeletonBlockMarkup(
                "loadingSkeletonLine loadingSkeletonLine--title",
                {
                  width: titleWidths[widthIndex % titleWidths.length],
                },
              )}
            </div>
          </div>
          ${buildSkeletonBlockMarkup("loadingSkeletonPill", {
            width: pillWidths[widthIndex % pillWidths.length],
          })}
        </div>
      `;
    }

    markup += `</div>`;
  }

  return markup;
}

function buildSubmissionCardsSkeletonMarkup(options = {}) {
  const count = clampSkeletonCount(options.count, 3, 6);
  const includeActions = options.includeActions !== false;
  const titleWidths = ["56%", "64%", "48%", "61%"];
  let markup = "";

  for (let index = 0; index < count; index += 1) {
    const titleWidth = titleWidths[index % titleWidths.length];
    markup += `
      <section class="reviewCard submissionCard glassOutline loadingSkeletonCard" aria-hidden="true">
        <div class="reviewCardHeader reviewCardHeader--queue submissionCardHeader">
          <div class="submissionCardIntro loadingSkeletonCardIntro">
            ${buildSkeletonBlockMarkup(
              "loadingSkeletonLine loadingSkeletonLine--cardTitle",
              {
                width: titleWidth,
              },
            )}
            ${buildSkeletonBlockMarkup("loadingSkeletonLine loadingSkeletonLine--meta", {
              width: "34%",
            })}
          </div>
          <div class="submissionCardHeaderMeta loadingSkeletonCardMeta">
            ${buildSkeletonBlockMarkup("loadingSkeletonLine loadingSkeletonLine--meta", {
              width: "88px",
            })}
          </div>
        </div>
        <section class="detailEditSection submissionCardSection">
          <p class="panelSectionTitle detailEditSectionTitle loadingSkeletonInlineHeader">
            ${buildSkeletonBlockMarkup(
              "loadingSkeletonLine loadingSkeletonLine--header",
              {
                width: "92px",
              },
            )}
          </p>
          <section class="panelSurface detailCard detailEditSectionCard sectionList loadingSkeletonSurface">
            <div class="reviewField fieldRow fieldRow--static loadingSkeletonFieldRow">
              ${buildSkeletonBlockMarkup(
                "loadingSkeletonLine loadingSkeletonLine--fieldLabel",
                {
                  width: "86px",
                },
              )}
              ${buildSkeletonBlockMarkup(
                "loadingSkeletonLine loadingSkeletonLine--fieldValue",
                {
                  width: "58%",
                },
              )}
            </div>
            <div class="reviewField fieldRow fieldRow--static loadingSkeletonFieldRow">
              ${buildSkeletonBlockMarkup(
                "loadingSkeletonLine loadingSkeletonLine--fieldLabel",
                {
                  width: "74px",
                },
              )}
              ${buildSkeletonBlockMarkup(
                "loadingSkeletonLine loadingSkeletonLine--fieldValue",
                {
                  width: "44%",
                },
              )}
            </div>
            <div class="reviewField fieldRow fieldRow--static loadingSkeletonFieldRow">
              ${buildSkeletonBlockMarkup(
                "loadingSkeletonLine loadingSkeletonLine--fieldLabel",
                {
                  width: "96px",
                },
              )}
              ${buildSkeletonBlockMarkup(
                "loadingSkeletonLine loadingSkeletonLine--fieldValue",
                {
                  width: "63%",
                },
              )}
            </div>
          </section>
        </section>
        <div class="submissionCardFooter loadingSkeletonCardFooter">
          ${buildSkeletonBlockMarkup("loadingSkeletonPill", { width: "92px" })}
          ${
            includeActions
              ? `
                <div class="reviewActionRow reviewActionRow--queue loadingSkeletonActionRow">
                  ${buildSkeletonBlockMarkup("loadingSkeletonButton", { width: "84px" })}
                  ${buildSkeletonBlockMarkup("loadingSkeletonButton", { width: "92px" })}
                </div>
              `
              : buildSkeletonBlockMarkup("loadingSkeletonPill", { width: "78px" })
          }
        </div>
      </section>
    `;
  }

  return markup;
}

function buildWeatherSkeletonMarkup(options = {}) {
  const count = clampSkeletonCount(options.count, 3, 7);
  const titleWidths = ["54%", "47%", "61%", "52%"];
  let markup = "";

  for (let index = 0; index < count; index += 1) {
    markup += `
      <div class="detailWeatherRow panelNavRow sectionRow loadingSkeletonWeatherRow" aria-hidden="true">
        <span class="detailWeatherIconWrap loadingSkeletonWeatherIconWrap">
          ${buildSkeletonBlockMarkup("loadingSkeletonWeatherIcon")}
        </span>
        <div class="detailWeatherMain">
          <p class="detailWeatherDay">
            ${buildSkeletonBlockMarkup("loadingSkeletonLine loadingSkeletonLine--title", {
              width: titleWidths[index % titleWidths.length],
            })}
          </p>
        </div>
        <p class="detailWeatherTemps">
          ${buildSkeletonBlockMarkup(
            "loadingSkeletonLine loadingSkeletonLine--weatherTemp",
            {
              width: "64px",
            },
          )}
        </p>
      </div>
    `;
  }

  return markup;
}

export {
  buildFestivalListSkeletonMarkup,
  buildSubmissionCardsSkeletonMarkup,
  buildWeatherSkeletonMarkup,
};
