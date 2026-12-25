import { test, expect } from "@playwright/test";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";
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
        const inspectMorph = async name => (await rpc("mmd_inspect", { target: (await context()).target, modelInstanceId, kind: "morphs" })).structuredContent.items.find(item => item.name === name);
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
        await slider.fill("0.8");
        await slider.dispatchEvent("input");
        await expect.poll(async () => (await targets()).find(target => target.name === "Nested vertex")?.weight).toBeCloseTo(0.4, 4);
        await expect.poll(async () => (await targets()).find(target => target.name === "Nested UV")?.weight).toBeCloseTo(0.2, 4);
        await expect.poll(materialAlpha).not.toBe(initialAlpha);
        await expect.poll(async () => page.evaluate(() => window.mmdModokiE2e.getMaterialModeRuntimeState().models[0].worldMatrices))
            .not.toEqual(initialBones);
        await child.fill("0.4");
        await child.dispatchEvent("input");
        await expect.poll(async () => (await targets()).find(target => target.name === "Nested vertex")?.weight).toBeCloseTo(0.6, 4);
        await expect.poll(async () => (await targets()).find(target => target.name === "Nested UV")?.weight).toBeCloseTo(0.4, 4);
        await child.fill("0");
        await child.dispatchEvent("input");
        await expect.poll(async () => (await targets()).find(target => target.name === "Nested vertex")?.weight).toBeCloseTo(0.4, 4);
        await slider.fill("0");
        await slider.dispatchEvent("input");
        await expect.poll(async () => (await targets()).find(target => target.name === "Nested vertex")?.weight).toBe(0);
        await expect.poll(async () => (await targets()).find(target => target.name === "Nested UV")?.weight).toBe(0);
        await expect.poll(materialAlpha).toBe(initialAlpha);
        await expect.poll(async () => page.evaluate(() => window.mmdModokiE2e.getMaterialModeRuntimeState().models[0].worldMatrices))
            .toEqual(initialBones);
        await edit("mmd_set_playback", { action: "seek", frame: 0 });
        await edit("mmd_set_morphs", { modelInstanceId, morphs: [{ morphName: "Parent", weight: 0.8 }], mode: "preview", dryRun: false });
        await edit("mmd_register_keyframes", { scope: { kind: "model", modelInstanceId }, tracks: [{ category: "morph", name: "Parent" }], collision: "replace" });
        await edit("mmd_set_playback", { action: "seek", frame: 30 });
        await edit("mmd_set_morphs", { modelInstanceId, morphs: [{ morphName: "Parent", weight: 0 }], mode: "preview", dryRun: false });
        await edit("mmd_register_keyframes", { scope: { kind: "model", modelInstanceId }, tracks: [{ category: "morph", name: "Parent" }], collision: "replace" });
        await edit("mmd_set_playback", { action: "seek", frame: 15 });
        await expect.poll(async () => (await inspectMorph("Parent")).weight).toBeCloseTo(0.4, 2);
        await expect.poll(async () => (await targets()).find(target => target.name === "Nested vertex")?.weight).toBeCloseTo(0.2, 4);
        const savedProject = await page.evaluate(() => window.mmdModokiE2e.exportProjectState());
        await edit("mmd_set_playback", { action: "seek", frame: 30 });
        await expect.poll(async () => (await targets()).find(target => target.name === "Nested vertex")?.weight).toBe(0);
        await page.evaluate(project => window.mmdModokiE2e.importProjectState(project), savedProject);
        await edit("mmd_set_playback", { action: "seek", frame: 15 });
        await expect.poll(async () => (await inspectMorph("Parent")).weight).toBeCloseTo(0.4, 2);
        await expect.poll(async () => (await targets()).find(target => target.name === "Nested vertex")?.weight).toBeCloseTo(0.2, 4);
    } finally {
        await launched.close();
    }
});
