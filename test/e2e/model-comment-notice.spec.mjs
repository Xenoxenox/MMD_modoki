import { test, expect } from "@playwright/test";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { copyFile, readFile, writeFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import { launchMmdModoki } from "./electron-app.mjs";
import { enableMcpEditing } from "./mcp-client.mjs";

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const modelPath = resolve(repoRoot, "test/fixtures/external-parent/tofu.pmx");
const storageKey = "mmd_modoki.modelComment.confirmedFingerprints.v1";

async function replacePmxComment(filePath, comment) {
  const bytes = await readFile(filePath);
  let offset = 9 + bytes[8];
  for (let i = 0; i < 2; i++) offset += 4 + bytes.readInt32LE(offset);
  const oldLength = bytes.readInt32LE(offset);
  const text = Buffer.from(comment, bytes[9] === 0 ? "utf16le" : "utf8");
  const length = Buffer.alloc(4);
  length.writeInt32LE(text.length);
  await writeFile(filePath, Buffer.concat([bytes.subarray(0, offset), length, text, bytes.subarray(offset + 4 + oldLength)]));
}

test("PMX model comment requires OK, remembers confirmations across reload, and re-prompts on changed terms", async () => {
  const launched = await launchMmdModoki(repoRoot);
  try {
    const page = await launched.app.firstWindow();
    await page.waitForFunction(() => Boolean(window.mmdModokiE2e));

    const openModel = async (filePath) => {
      await launched.app.evaluate(({ dialog }, path) => {
        dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] });
      }, filePath);
      await page.locator('.app-menu-trigger[data-i18n="menu.file"]').click();
      await page.locator('[data-menu-command="file.openModel"]').click();
    };
    const stored = () => page.evaluate(key => localStorage.getItem(key), storageKey);
    const modelCount = () => page.evaluate(() => window.mmdModokiE2e.getLoadedModelCount());
    await openModel(modelPath);
    const notice = page.locator("#model-comment-notice");
    await expect(notice).toBeVisible();
    await expect(page.locator("#model-comment-notice-title")).toContainText("外部親確認用・豆腐");
    await expect(page.locator("#model-comment-notice-title")).toHaveCSS("color", "rgb(255, 255, 255)");
    await expect(page.locator("#model-comment-notice-title")).toHaveCSS("font-weight", "700");
    await expect(page.locator("#model-comment-notice-meta")).toHaveText("PMX ver2.0");
    await expect(page.locator("#model-comment-notice-body")).toContainText("外部親登録の確認用モデル");
    await expect(notice).toHaveCSS("left", "14px");
    await expect(notice).toHaveCSS("border-top-color", "rgba(255, 255, 255, 0.18)");
    const ok = page.locator("#model-comment-notice-ok");
    await ok.hover();
    await expect(ok).toHaveCSS("border-top-color", "rgb(255, 121, 184)");
    await expect(ok).toHaveCSS("color", "rgb(255, 255, 255)");
    const shortNoticeHeight = await notice.evaluate((element) => element.getBoundingClientRect().height);
    await page.locator("#model-comment-notice-body").evaluate((element) => {
      element.textContent = Array.from({ length: 24 }, (_, index) => `モデル注記 ${index + 1}`).join("\n");
    });
    const longNoticeHeight = await notice.evaluate((element) => element.getBoundingClientRect().height);
    expect(longNoticeHeight).toBeGreaterThan(shortNoticeHeight + 100);
    expect(longNoticeHeight).toBeLessThanOrEqual(540);
    await page.locator("#model-comment-notice-cancel").click();
    await expect(notice).toBeHidden();
    expect(await modelCount()).toBe(0);
    expect(await stored()).toBeNull();

    await openModel(modelPath);
    await expect(notice).toBeVisible();
    await page.locator("#model-comment-notice-ok").click();
    await expect.poll(modelCount).toBe(1);
    await expect(notice).toBeHidden();
    const firstStore = await stored();
    expect(JSON.parse(firstStore)).toEqual({ version: 1, fingerprints: [expect.stringMatching(/^[0-9a-f]{64}$/)] });

    const copiedModel = join(launched.tempDir, "reexported.pmx");
    await copyFile(modelPath, copiedModel);
    await openModel(copiedModel);
    await expect.poll(modelCount).toBe(2);
    await expect(notice).toBeHidden();
    expect(await stored()).toBe(firstStore);

    await page.reload();
    await page.waitForFunction(() => Boolean(window.mmdModokiE2e));
    expect(await stored()).toBe(firstStore);
    const rpc = await enableMcpEditing(page);
    const context = (await rpc("mmd_get_context")).structuredContent;
    const operationId = randomUUID();
    const start = await rpc("mmd_start_ui_operation", { target: context.target, expectedEditRevision: context.editRevision,
      operationId, operation: { kind: "loadAsset", assetKind: "model", filePath: copiedModel } });
    expect(start.structuredContent.status).toBe("running");
    let result;
    await expect.poll(async () => {
      result = (await rpc("mmd_get_operation", { target: context.target, operationId })).structuredContent;
      expect(result.phase).not.toBe("waiting_for_user");
      return result.status;
    }).toBe("completed");
    expect(result.output).toMatchObject({ commentConfirmation: "remembered" });
    await expect(notice).toBeHidden();
    expect(await stored()).toBe(firstStore);

    // Silent internal loads must neither remember a new notice nor discard existing acknowledgements.
    await replacePmxComment(copiedModel, "更新された利用条件");
    expect(await page.evaluate(path => window.mmdModokiE2e.loadModel(path), copiedModel)).toBeTruthy();
    expect(await stored()).toBe(firstStore);
    const beforeChanged = await modelCount();
    await openModel(copiedModel);
    await expect(notice).toBeVisible();
    await expect(page.locator("#model-comment-notice-body")).toContainText("更新された利用条件");
    await expect(page.locator("#model-comment-notice-ok")).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(notice).toBeHidden();
    expect(await modelCount()).toBe(beforeChanged);
    expect(await stored()).toBe(firstStore);
    await openModel(copiedModel);
    await expect(notice).toBeVisible();
    await page.locator("#model-comment-notice-ok").click();
    await expect.poll(modelCount).toBe(beforeChanged + 1);
    const fingerprints = JSON.parse(await stored()).fingerprints;
    expect(fingerprints).toHaveLength(2);
    expect(fingerprints[0]).toBe(JSON.parse(firstStore).fingerprints[0]);
    expect(fingerprints[1]).not.toBe(fingerprints[0]);
  } finally {
    await launched.close();
  }
});
