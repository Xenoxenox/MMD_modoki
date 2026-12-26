import { randomUUID } from "node:crypto";
import { resolve } from "node:path";
import { expect, test } from "@playwright/test";
import { launchMmdModoki } from "./electron-app.mjs";
import { enableMcpEditing } from "./mcp-client.mjs";

const root = resolve(import.meta.dirname, "../..");
const modelPath = resolve(root, "test/fixtures/material-morph-toon/material-morph-toon.pmx");

test("MCP Toon material morph preserves live MMD Standard shadow settings on reset", async () => {
    const launched = await launchMmdModoki(root);
    try {
        const page = await launched.app.firstWindow();
        await page.waitForFunction(() => Boolean(window.mmdModokiE2e));
        expect(await page.evaluate(path => window.mmdModokiE2e.loadModel(path), modelPath)).not.toBeNull();
        const rpc = await enableMcpEditing(page);
        const context = async () => (await rpc("mmd_get_context")).structuredContent;
        const edit = async (tool, args) => {
            const current = await context();
            const result = await rpc(tool, { target: current.target, expectedEditRevision: current.editRevision, operationId: randomUUID(), ...args });
            expect(result.isError, JSON.stringify(result)).not.toBe(true);
        };
        const { instanceId: modelInstanceId } = (await context()).models[0];
        await edit("mmd_select_timeline", { scope: { kind: "model", modelInstanceId } });
        const setMorph = (morphName, weight) => edit("mmd_set_morphs", {
            modelInstanceId, morphs: [{ morphName, weight }], mode: "preview", dryRun: false,
        });
        const probe = () => page.evaluate(async () => {
            const { readMaterialMorphToonUniforms } = await import("/test/e2e/helpers/material-morph-toon-probe.mjs");
            return readMaterialMorphToonUniforms();
        });
        await expect.poll(async () => (await probe()).target?.multiply).toEqual([1, 1, 1, 1]);
        const before = await probe();
        expect(before.target.toon).toBeTruthy();
        expect(before.reference.toon).toBe(before.target.toon);
        expect(before.target.shadow).not.toBeNull();
        expect(before.target.shadow[0]).toBeGreaterThan(0);
        expect(before.target.multiply).toEqual([1, 1, 1, 1]);
        expect(before.target.add).toEqual([0, 0, 0, 0]);

        await setMorph("Toon multiply", 0.001);
        await expect.poll(async () => (await probe()).target?.multiply?.[0]).toBeCloseTo(0.999, 5);
        expect((await probe()).target.shadow).toEqual(before.target.shadow);
        await setMorph("Toon multiply", 1);
        const zeroRgb = [0, 0, 0, 1];
        await expect.poll(async () => (await probe()).target?.multiply).toEqual(zeroRgb);
        expect((await probe()).reference).toEqual(before.reference);

        await page.locator("#btn-toolbar-mode-toggle").click();
        const red = page.locator("#light-shadow-color-r");
        await expect(red).toBeVisible();
        const nextRed = before.target.shadow[0] < 0.5 ? 204 : 51;
        await red.fill(String(nextRed));
        await expect.poll(async () => (await probe()).target?.shadow?.[0]).toBeCloseTo(nextRed / 255, 5);
        const changed = await probe();
        expect(changed.target.multiply).toEqual(zeroRgb);
        expect(changed.reference.shadow).toEqual(changed.target.shadow);

        await edit("mmd_select_timeline", { scope: { kind: "model", modelInstanceId } });
        await setMorph("Toon multiply", 0);
        const reset = { ...changed, target: { ...changed.target, multiply: [1, 1, 1, 1] } };
        await expect.poll(probe).toEqual(reset);
        await setMorph("Toon group", 1);
        await expect.poll(async () => (await probe()).target?.multiply).toEqual(zeroRgb);
        await setMorph("Toon group", 0);
        await expect.poll(probe).toEqual(reset);
        expect(await page.evaluate(() => window.mmdModokiE2e.getWebGpuValidationDiagnostics())).toMatchObject({ count: 0 });
    } finally { await launched.close(); }
});
