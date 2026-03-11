import { expect, test } from "@playwright/test";

const harnessUrl = "/test/e2e/fixtures/submission-ui-harness.html";

function createPngFixture(name = "festival-map.png") {
  return {
    name,
    mimeType: "image/png",
    buffer: Buffer.from([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d,
      0x49, 0x48, 0x44, 0x52,
    ]),
  };
}

test.beforeEach(async ({ page }) => {
  await page.goto(harnessUrl);
  await page.waitForFunction(() => globalThis.__submissionUiHarnessReady === true);
});

test("shows clear affordance only after a file is selected and clears it again", async ({
  page,
}) => {
  const fileInput = page.locator("#testAssetFile");
  const selectionRow = page.locator(".submissionAssetSelectionRow");
  const clearButton = page.locator(".submissionAssetSelectionClear");
  const pickerButton = page.locator(".submissionAssetPickerBtn");
  const stateText = page.locator(".submissionAssetUploadState");

  await expect(selectionRow).toBeHidden();
  await expect(clearButton).toBeHidden();
  await expect(pickerButton).toHaveText("Choose File");
  await expect(stateText).toHaveText("No file selected");

  await fileInput.setInputFiles(createPngFixture());

  await expect(selectionRow).toBeVisible();
  await expect(clearButton).toBeVisible();
  await expect(pickerButton).toHaveText("Replace");
  await expect(stateText).toContainText("Selected: festival-map.png");

  await clearButton.click();

  await expect(selectionRow).toBeHidden();
  await expect(clearButton).toBeHidden();
  await expect(pickerButton).toHaveText("Choose File");
  await expect(stateText).toHaveText("No file selected");
});

test("announces the selected filename in the live status text", async ({ page }) => {
  const fileInput = page.locator("#testAssetFile");
  const stateText = page.locator(".submissionAssetUploadState");
  const previewMeta = page.locator(".submissionAssetSelectionPreviewMeta");

  await fileInput.setInputFiles(createPngFixture("preview-map.png"));

  await expect(stateText).toContainText("Selected: preview-map.png");
  await expect(previewMeta).toContainText("preview-map.png");
});

test("opens one popup for preview without navigating the active page", async ({
  page,
}) => {
  const fileInput = page.locator("#testAssetFile");
  const previewButton = page.locator(".submissionAssetSelectionPreview");

  await fileInput.setInputFiles(createPngFixture("popup-map.png"));

  const originalUrl = page.url();
  const [popup] = await Promise.all([
    page.waitForEvent("popup"),
    previewButton.click(),
  ]);

  await expect(page).toHaveURL(originalUrl);
  await expect
    .poll(async () => popup.url(), { timeout: 5_000 })
    .toMatch(/^blob:|^about:blank$/);
});

test("shows and dismisses the shared toast", async ({ page }) => {
  const toast = page.locator("#appToast");

  await page.locator("#showSuccessToast").click();
  await expect(toast).toBeVisible();
  await expect(toast).toHaveText("Update sent for review.");

  await expect(toast).toBeHidden({ timeout: 2_000 });

  await page.locator("#showErrorToast").click();
  await expect(toast).toBeVisible();
  await expect(toast).toHaveText("Preview unavailable right now.");

  await page.locator("#hideToast").click();
  await expect(toast).toBeHidden({ timeout: 1_000 });
});
