import { test, expect } from "@playwright/test";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
import { writeFile } from "node:fs/promises";
import { launchMmdModoki } from "./electron-app.mjs";
import { enableMcpEditing } from "./mcp-client.mjs";

const root = resolve(import.meta.dirname, "../..");
const modelPath = resolve(root, "test/fixtures/nested-group-morph/nested-group-morph.pmx");

test("parent GroupMorph applies nested material and vertex morphs and resets them", async () => {
    test.setTimeout(180000);
    const launched = await launchMmdModoki(root);
    try {
        const page = await launched.app.firstWindow();
        await page.waitForFunction(() => Boolean(window.mmdModokiE2e));
        await page.evaluate(path => window.mmdModokiE2e.loadModel(path), modelPath);
        const rpc = await enableMcpEditing(page);
        const context = async () => (await rpc("mmd_get_context")).structuredContent;
        const edit = async (tool, args) => {
            const current = await context();
            const result = await rpc(tool, { target: current.target, expectedEditRevision: current.editRevision, operationId: randomUUID(), ...args });
            expect(result.isError, JSON.stringify(result)).not.toBe(true);
            return result.structuredContent;
        };
        const modelInstanceId = (await context()).models[0].instanceId;
        await edit("mmd_select_timeline", { scope: { kind: "model", modelInstanceId } });
        const inspectItems = async () => (await rpc("mmd_inspect", { target: (await context()).target, modelInstanceId, kind: "morphs" })).structuredContent.items;
        const inspectMorph = async name => (await inspectItems()).find(item => item.name === name);
        const inspected = await inspectItems();
        expect(inspected.find(item => item.name === "Nested vertex")).toMatchObject({ category: 0, panelVisible: false, weight: 0, nameUnique: true, editable: true });
        for (const [name, category] of [["Nested UV", 1], ["Nested bone", 2], ["Public lip", 3], ["材質テスト", 4]]) {
            expect(inspected.find(item => item.name === name)).toMatchObject({ category, panelVisible: true });
        }
        const hiddenEdit = await edit("mmd_set_morphs", { modelInstanceId, morphs: [{ morphName: "Nested vertex", weight: 0.3 }], mode: "preview", dryRun: false });
        await expect.poll(async () => (await inspectMorph("Nested vertex")).weight).toBeCloseTo(0.3, 4);
        await expect.poll(async () => (await page.evaluate(() => window.mmdModokiE2e.getMorphGeometryForE2e())).flatMap(mesh => mesh.targets).find(target => target.name === "Nested vertex")?.weight).toBeCloseTo(0.3, 4);
        await edit("mmd_undo", { editId: hiddenEdit.editId });
        await expect.poll(async () => (await inspectMorph("Nested vertex")).weight).toBe(0);
        const mcpEdit = await edit("mmd_set_morphs", { modelInstanceId, morphs: [{ morphName: "Parent", weight: 0.8 }], mode: "preview", dryRun: false });
        await expect.poll(async () => (await inspectMorph("Parent")).weight).toBeCloseTo(0.8, 4);
        await edit("mmd_undo", { editId: mcpEdit.editId });
        await expect.poll(async () => (await inspectMorph("Parent")).weight).toBe(0);
        await edit("mmd_redo", { editId: mcpEdit.editId });
        await expect.poll(async () => (await inspectMorph("Parent")).weight).toBeCloseTo(0.8, 4);
        await edit("mmd_set_morphs", { modelInstanceId, morphs: [{ morphName: "Parent", weight: 0 }], mode: "preview", dryRun: false });
        const slider = page.locator("#morph-controls .morph-slider-row")
            .filter({ has: page.getByRole("button", { name: "Parent keyframe", exact: true }) })
            .locator('input[type="range"]');
        await expect(page.locator('#morph-controls [data-morph-name="Nested vertex"]')).toHaveCount(0);
        for (const name of ["Nested UV", "Nested bone", "Public lip", "材質テスト", "Parent", "Child"]) {
            await expect(page.locator(`#morph-controls [data-morph-name="${name}"]`)).toHaveCount(1);
        }
        const geometry = () => page.evaluate(() => window.mmdModokiE2e.getMorphGeometryForE2e());
        const materialAlpha = () => page.evaluate(() => window.mmdModokiE2e.getMaterialModeRuntimeState().models[0].materials[0].alpha);
        const child = page.locator("#morph-controls .morph-slider-row")
            .filter({ has: page.getByRole("button", { name: "Child keyframe", exact: true }) })
            .locator('input[type="range"]');
        const targets = () => geometry().then(meshes => meshes.flatMap(mesh => mesh.targets));
        const initialAlpha = await materialAlpha();
        const initialBones = (await page.evaluate(() => window.mmdModokiE2e.getMaterialModeRuntimeState().models[0].worldMatrices));
        await slider.fill("1");
        await slider.dispatchEvent("input");
        await expect.poll(async () => (await targets()).find(target => target.name === "Nested vertex")?.weight).toBeCloseTo(0.5, 4);
        await expect.poll(async () => (await targets()).find(target => target.name === "Nested UV")?.weight).toBeCloseTo(0.25, 4);
        await expect.poll(materialAlpha).not.toBe(initialAlpha);
        await expect.poll(async () => page.evaluate(() => window.mmdModokiE2e.getMaterialModeRuntimeState().models[0].worldMatrices))
            .not.toEqual(initialBones);
        await child.fill("0.4");
        await child.dispatchEvent("input");
        await expect.poll(async () => (await targets()).find(target => target.name === "Nested vertex")?.weight).toBeCloseTo(0.7, 4);
        await expect.poll(async () => (await targets()).find(target => target.name === "Nested UV")?.weight).toBeCloseTo(0.45, 4);
        await child.fill("0");
        await child.dispatchEvent("input");
        await expect.poll(async () => (await targets()).find(target => target.name === "Nested vertex")?.weight).toBeCloseTo(0.5, 4);
        await slider.fill("0");
        await slider.dispatchEvent("input");
        await expect.poll(async () => (await targets()).find(target => target.name === "Nested vertex")?.weight).toBe(0);
        await expect.poll(async () => (await targets()).find(target => target.name === "Nested UV")?.weight).toBe(0);
        await expect.poll(materialAlpha).toBe(initialAlpha);
        await expect.poll(async () => page.evaluate(() => window.mmdModokiE2e.getMaterialModeRuntimeState().models[0].worldMatrices))
            .toEqual(initialBones);
        await edit("mmd_set_playback", { action: "seek", frame: 0 });
        const morphTracks = [{ category: "morph", name: "Parent" }, { category: "morph", name: "Nested vertex" }];
        await edit("mmd_set_morphs", { modelInstanceId, morphs: [{ morphName: "Parent", weight: 0.8 }, { morphName: "Nested vertex", weight: 0.3 }], mode: "preview", dryRun: false });
        await edit("mmd_register_keyframes", { scope: { kind: "model", modelInstanceId }, tracks: morphTracks, collision: "replace" });
        await edit("mmd_set_playback", { action: "seek", frame: 30 });
        await edit("mmd_set_morphs", { modelInstanceId, morphs: [{ morphName: "Parent", weight: 0 }, { morphName: "Nested vertex", weight: 0 }], mode: "preview", dryRun: false });
        await edit("mmd_register_keyframes", { scope: { kind: "model", modelInstanceId }, tracks: morphTracks, collision: "replace" });
        await edit("mmd_set_playback", { action: "seek", frame: 0 });
        await expect.poll(async () => (await targets()).find(target => target.name === "Nested vertex")?.weight).toBeCloseTo(0.7, 4);
        const playing = page.waitForFunction(() => {
            const frame = Number(document.getElementById("current-frame").value);
            const weight = window.mmdModokiE2e.getMorphGeometryForE2e().flatMap(mesh => mesh.targets)
                .find(target => target.name === "Nested vertex")?.weight;
            return frame >= 8 && frame <= 22 && Math.abs(weight - 0.7 * (1 - frame / 30)) < 0.06;
        });
        await Promise.all([playing, page.locator("#viewport-seek-play-toggle").click()]);
        await edit("mmd_set_playback", { action: "pause" });
        await edit("mmd_set_playback", { action: "seek", frame: 15 });
        await expect.poll(async () => (await inspectMorph("Parent")).weight).toBeCloseTo(0.4, 2);
        await expect.poll(async () => (await inspectMorph("Nested vertex")).weight).toBeCloseTo(0.15, 2);
        await expect.poll(async () => (await targets()).find(target => target.name === "Nested vertex")?.weight).toBeCloseTo(0.35, 4);
        const savedProject = await page.evaluate(() => window.mmdModokiE2e.exportProjectState());
        await edit("mmd_set_playback", { action: "seek", frame: 30 });
        await expect.poll(async () => (await targets()).find(target => target.name === "Nested vertex")?.weight).toBe(0);
        await page.evaluate(project => window.mmdModokiE2e.importProjectState(project), savedProject);
        await edit("mmd_set_playback", { action: "seek", frame: 15 });
        await expect.poll(async () => (await inspectMorph("Parent")).weight).toBeCloseTo(0.4, 2);
        await expect.poll(async () => (await inspectMorph("Nested vertex")).weight).toBeCloseTo(0.15, 2);
        await expect.poll(async () => (await targets()).find(target => target.name === "Nested vertex")?.weight).toBeCloseTo(0.35, 4);

        // Original VMD with two keys for the system morph and no other tracks.
        const motion = Buffer.alloc(58 + 2 * 23 + 4 * 4);
        motion.write("Vocaloid Motion Data 0002");
        motion.writeUInt32LE(2, 54);
        motion.write("Nested vertex", 58);
        motion.writeUInt32LE(60, 73);
        motion.writeFloatLE(0.5, 77);
        motion.write("Nested vertex", 81);
        motion.writeUInt32LE(90, 96);
        const motionPath = resolve(launched.tempDir, "system-morph.vmd");
        await writeFile(motionPath, motion);
        await launched.app.evaluate(({ dialog }, filePath) => {
            dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [filePath] });
        }, motionPath);
        await page.locator('.app-menu-trigger[data-i18n="menu.file"]').click();
        await page.locator('[data-menu-command="file.openMotion"]').click();
        await expect.poll(() => page.evaluate(() => window.mmdModokiE2e.exportProjectState().scene.models[0].motionImports.length)).toBe(1);
        await edit("mmd_set_playback", { action: "seek", frame: 60 });
        await expect.poll(async () => (await targets()).find(target => target.name === "Nested vertex")?.weight).toBeCloseTo(0.5, 4);
        await edit("mmd_set_playback", { action: "seek", frame: 90 });
        await expect.poll(async () => (await targets()).find(target => target.name === "Nested vertex")?.weight).toBe(0);
        await expect(page.locator('#morph-controls [data-morph-name="Nested vertex"]')).toHaveCount(0);
    } finally {
        await launched.close();
    }
});
