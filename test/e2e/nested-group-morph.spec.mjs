import { test, expect } from "@playwright/test";
import { resolve } from "node:path";
import { launchMmdModoki } from "./electron-app.mjs";

const root = resolve(import.meta.dirname, "../..");
const modelPath = resolve(root, "test/fixtures/nested-group-morph/nested-group-morph.pmx");

test("parent GroupMorph applies nested material and vertex morphs and resets them", async () => {
    test.setTimeout(180000);
    const launched = await launchMmdModoki(root);
    try {
        const page = await launched.app.firstWindow();
        await page.waitForFunction(() => Boolean(window.mmdModokiE2e));
        await page.evaluate(path => window.mmdModokiE2e.loadModel(path), modelPath);
        const slider = page.locator("#morph-controls .morph-slider-row")
            .filter({ has: page.getByRole("button", { name: "Parent keyframe", exact: true }) })
            .locator('input[type="range"]');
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
    } finally {
        await launched.close();
    }
});
