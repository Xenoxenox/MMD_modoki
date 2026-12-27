import { test, expect } from "@playwright/test";
import { resolve } from "node:path";
import { launchMmdModoki } from "./electron-app.mjs";
import { enableMcpEditing } from "./mcp-client.mjs";

const root = resolve(import.meta.dirname, "../..");
const fixture = name => resolve(root, "test/fixtures/external-parent", `${name}.pmx`);

function success(result) {
    expect(result.isError, JSON.stringify(result.structuredContent)).not.toBe(true);
    return result.structuredContent;
}

function png(result) {
    const images = result.content.filter(block => block.type === "image");
    expect(images).toHaveLength(1);
    expect(images[0].mimeType).toBe("image/png");
    return images[0].data;
}

async function comparePixels(app, minimized, restored) {
    return app.evaluate(({ nativeImage }, encoded) => {
        const [first, second] = encoded.map(data => nativeImage.createFromBuffer(Buffer.from(data, "base64")));
        const sizes = [first.getSize(), second.getSize()];
        if (first.isEmpty() || second.isEmpty() || sizes[0].width !== sizes[1].width || sizes[0].height !== sizes[1].height) return { sizes };
        const a = first.getBitmap(), b = second.getBitmap();
        let difference = 0, changed = 0;
        for (let i = 0; i < a.length; i += 4) {
            const r = Math.abs(a[i] - b[i]);
            const g = Math.abs(a[i + 1] - b[i + 1]);
            const blue = Math.abs(a[i + 2] - b[i + 2]);
            difference += r + g + blue;
            if (Math.max(r, g, blue) > 8) changed++;
        }
        return { sizes, meanChannelDifference: difference / (a.length / 4 * 3), fractionOverEight: changed / (a.length / 4) };
    }, [minimized, restored]);
}

test("MCP renders minimized viewport images and physical sequences and still rejects hidden windows", async ({}, testInfo) => {
    const launched = await launchMmdModoki(root);
    try {
        const page = await launched.app.firstWindow();
        await page.waitForFunction(() => Boolean(window.mmdModokiE2e));
        const rpc = await enableMcpEditing(page);
        const context = async () => success(await rpc("mmd_get_context", { detail: "summary" }));
        const load = name => page.evaluate(path => window.mmdModokiE2e.loadModel(path), fixture(name));
        const windowState = action => launched.app.evaluate(({ BrowserWindow }, action) => {
            const window = BrowserWindow.getAllWindows()[0];
            if (action === "minimize") window.minimize();
            if (action === "restore") { window.restore(); window.show(); }
            if (action === "hide") window.hide();
            return { minimized: window.isMinimized(), visible: window.isVisible() };
        }, action);
        const capture = async (target, source) => {
            const result = await rpc("mmd_capture_viewport", { target });
            expect(success(result)).toMatchObject({ captureSource: source, target });
            return result;
        };
        await load("tofu");
        // Temporary editor chrome is not part of the scene and must have left the visible viewport.
        await expect(page.locator(".toast")).toHaveCount(0);
        const { target, editRevision, frame } = await context();
        const expected = { target, expectedEditRevision: editRevision };
        await windowState("minimize");
        await expect.poll(windowState).toMatchObject({ minimized: true });
        const waited = success(await rpc("mmd_wait_for_render", expected));
        expect(waited).toMatchObject({ status: "observed", engineFrameEnds: 2, editRevision, frame });
        const minimized = await capture(target, "explicit_render");
        const snapshot = await rpc("mmd_capture_snapshot", { ...expected, label: "minimized" });
        expect(success(snapshot)).toMatchObject({ captureSource: "explicit_render", snapshot: { frame, editRevision, captureSource: "explicit_render" } });
        png(snapshot);

        await windowState("restore");
        await expect.poll(windowState).toEqual({ minimized: false, visible: true });
        const restored = await capture(target, "composited");
        const minimizedPng = png(minimized), restoredPng = png(restored);
        const metric = await comparePixels(launched.app, minimizedPng, restoredPng);
        await testInfo.attach("minimized.png", { body: Buffer.from(minimizedPng, "base64"), contentType: "image/png" });
        await testInfo.attach("restored.png", { body: Buffer.from(restoredPng, "base64"), contentType: "image/png" });
        await testInfo.attach("pixel-delta.json", { body: JSON.stringify(metric), contentType: "application/json" });
        const { width, height } = restored.structuredContent;
        expect(metric.sizes).toEqual([{ width, height }, { width, height }]);
        expect(minimized.structuredContent).toMatchObject({ width, height, frameBefore: frame, frameAfter: frame,
            editRevisionBefore: editRevision, editRevisionAfter: editRevision });
        // GPU and compositor filtering can differ near edges. Require <2 levels/channel on average
        // and at most 1.2% of pixels to differ by more than eight levels in any RGB channel.
        expect(metric.meanChannelDifference).toBeLessThan(2);
        expect(metric.fractionOverEight).toBeLessThanOrEqual(0.012);

        await load("dynamic-follower");
        await page.locator("#info-model-select").selectOption("__camera__");
        const position = page.locator('#bone-controls input[data-control-key="tx"]');
        const seek = page.locator("#current-frame");
        for (const [time, x] of [[0, "1"], [300, "30"]]) {
            await seek.fill(String(time));
            await seek.press("Enter");
            await position.fill(x);
            await position.press("Enter");
            await page.locator("#btn-bone-keyframe").click();
        }
        await seek.fill("0");
        await seek.press("Enter");
        await page.locator("#viewport-seek-play-toggle").click();
        const playing = await context();
        expect(playing.playing).toBe(true);
        await windowState("minimize");
        await expect.poll(windowState).toMatchObject({ minimized: true });
        const sequence = await rpc("mmd_capture_viewport_sequence", { target: playing.target, durationSeconds: 3, fps: 2, includePhysicsDiagnostics: true });
        const observation = success(sequence);
        await testInfo.attach("physical-sequence.json", { body: JSON.stringify(observation), contentType: "application/json" });
        expect(observation.physics).toMatchObject({ observation: "playing_advancing", resetObserved: false, convergence: "not_observed" });
        expect(observation.physics.totalSyncStepDelta).toBeGreaterThan(0);
        expect(observation.capturedFrames).toBeGreaterThanOrEqual(2);
        expect(sequence.content.filter(block => block.type === "image" && block.mimeType === "image/jpeg")).toHaveLength(observation.capturedFrames);
        for (const [index, sample] of observation.frames.entries()) {
            expect(sample).toMatchObject({ captureSource: "explicit_render", playingBefore: true, playingAfter: true,
                editRevisionBefore: playing.editRevision, editRevisionAfter: playing.editRevision });
            expect(sample.frameAfter).toBeGreaterThanOrEqual(sample.frameBefore);
            if (index) expect(sample.frameBefore).toBeGreaterThanOrEqual(observation.frames[index - 1].frameAfter);
        }
        expect(observation.frames.at(-1).frameAfter).toBeGreaterThan(observation.frames[0].frameBefore);

        await windowState("restore");
        await expect.poll(windowState).toEqual({ minimized: false, visible: true });
        await windowState("hide");
        await expect.poll(windowState).toMatchObject({ visible: false });
        const hidden = await rpc("mmd_capture_viewport", { target: playing.target, quality: "preview" });
        expect(hidden.isError).toBe(true);
        expect(hidden.structuredContent.error).toMatchObject({ code: "CAPTURE_UNAVAILABLE", details: { reason: "window_hidden" } });
        expect(hidden.structuredContent.error.message).toContain("非表示");
    } finally {
        await launched.close();
    }
});
