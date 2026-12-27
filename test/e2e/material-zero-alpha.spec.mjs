import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import { launchMmdModoki } from "./electron-app.mjs";
import { closeSettings, enableMcpEditing, settings } from "./mcp-client.mjs";

const root = resolve(import.meta.dirname, "../..");
const modelPath = resolve(root, "test/fixtures/zero-alpha-material/plates.pmx");
const front = "Front plate";
const back = "Back plate";
const direct = "Reveal plate";
const group = "Reveal group";

test("zero-alpha plates submit no draws across morphs, render order and PBR", async ({}, testInfo) => {
    test.setTimeout(180_000);
    for (const order of ["evaluated", "mmd-fixed"]) {
        const launched = await launchMmdModoki(root);
        try {
            const page = await launched.app.firstWindow();
            await page.waitForFunction(() => Boolean(window.mmdModokiE2e));
            const command = page.locator('[data-menu-command="view.renderOrderSettings"]');
            await page.locator(".app-menu-group", { has: command }).locator(".app-menu-trigger").click();
            await command.click();
            const orderDialog = page.locator('[data-popup-id="render-order-settings"]');
            await orderDialog.locator("#mmd-render-order-mode").selectOption(order);
            await orderDialog.locator(".app-menu-dialog-close").click();
            expect(await page.evaluate(path => window.mmdModokiE2e.loadModel(path), modelPath)).not.toBeNull();
            const rpc = await enableMcpEditing(page);
            const context = async () => (await rpc("mmd_get_context")).structuredContent;
            const edit = async (tool, args) => {
                const current = await context();
                const result = await rpc(tool, { target: current.target, expectedEditRevision: current.editRevision, operationId: randomUUID(), ...args });
                expect(result.isError, JSON.stringify(result)).not.toBe(true);
            };
            const { instanceId: modelInstanceId } = (await context()).models[0];
            const scope = { kind: "model", modelInstanceId };
            await edit("mmd_select_timeline", { scope });
            const inspect = async () => (await rpc("mmd_inspect", { target: (await context()).target, kind: "materials", modelInstanceId })).structuredContent.items;
            const setMorph = (morphName, weight) => edit("mmd_set_morphs", {
                modelInstanceId, morphs: [{ morphName, weight }], mode: "preview", dryRun: false,
            });
            const probe = () => page.evaluate(async names => {
                const { readMaterialDrawSubmissions } = await import("/test/e2e/helpers/material-draw-submission-probe.mjs");
                return readMaterialDrawSubmissions(names);
            }, [front, back]);
            const assertPlates = async (alpha, shown = true) => {
                await expect.poll(probe).toEqual([shown && alpha > 0, true]);
                const materials = await inspect();
                expect(materials).toHaveLength(2);
                expect(materials[0]).toMatchObject({ index: 0, name: front, visible: shown, excludedByZeroAlpha: alpha === 0 });
                expect(materials[0].alpha).toBeCloseTo(alpha, 4);
                expect(materials[1]).toMatchObject({ index: 1, name: back, alpha: 1, visible: true, excludedByZeroAlpha: false });
            };
            const exercise = async () => {
                await assertPlates(0);
                for (const name of [direct, group]) {
                    for (const weight of [0.5, 1, 0]) {
                        await setMorph(name, weight);
                        await assertPlates(weight);
                    }
                }
            };
            await exercise();
            if (order === "evaluated") {
                const [{ key: materialKey }] = await inspect();
                const showFront = visible => edit("mmd_set_material_visibility", { modelInstanceId, materialKey, visible });
                await showFront(false);
                await setMorph(group, 1);
                await assertPlates(1, false);
                await showFront(true);
                await assertPlates(1);
                await setMorph(group, 0);
                await showFront(true);
                await assertPlates(0);

                const dialog = await settings(page);
                const checkbox = dialog.getByLabel("PBRモード", { exact: true });
                await checkbox.check();
                await expect(checkbox).toBeEnabled();
                await closeSettings(dialog);
                await expect.poll(async () => (await context()).materialMode).toBe("pbr-standard");
                await exercise();
                await edit("mmd_set_material_preset", { subject: scope, materialKey, presetId: "pbr-mmd-like" });
                await assertPlates(0);

                // A generated VMD exercises the same visibility through playback and seeking.
                const motion = Buffer.alloc(58 + 3 * 23 + 4 * 4);
                motion.write("Vocaloid Motion Data 0002");
                motion.writeUInt32LE(3, 54);
                for (const [index, [frame, weight]] of [[0, 0], [30, 1], [60, 0]].entries()) {
                    const offset = 58 + index * 23;
                    motion.write(group, offset);
                    motion.writeUInt32LE(frame, offset + 15);
                    motion.writeFloatLE(weight, offset + 19);
                }
                const motionPath = resolve(launched.tempDir, "reveal-plate.vmd");
                await writeFile(motionPath, motion);
                await launched.app.evaluate(({ dialog }, path) => {
                    dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [path] });
                }, motionPath);
                await page.locator('.app-menu-trigger[data-i18n="menu.file"]').click();
                await page.locator('[data-menu-command="file.openMotion"]').click();
                await expect.poll(() => page.evaluate(() => window.mmdModokiE2e.exportProjectState().scene.models[0].motionImports.length)).toBe(1);
                const seek = frame => edit("mmd_set_playback", { action: "seek", frame });
                await seek(0);
                await assertPlates(0);
                await page.locator("#viewport-seek-play-toggle").click();
                await expect.poll(probe).toEqual([true, true]);
                await edit("mmd_set_playback", { action: "pause" });
                await seek(15);
                await assertPlates(0.5);
                await page.screenshot({ path: testInfo.outputPath("revealed-pbr-plate.png") });
                const project = await page.evaluate(() => window.mmdModokiE2e.exportProjectState());
                await seek(60);
                await assertPlates(0);
                await page.evaluate(state => window.mmdModokiE2e.importProjectState(state), project);
                await seek(30);
                await assertPlates(1);
                await seek(60);
                await assertPlates(0);
            }
            expect(await page.evaluate(() => window.mmdModokiE2e.getWebGpuValidationDiagnostics())).toMatchObject({ count: 0 });
        } finally {
            await launched.close();
        }
    }
});
