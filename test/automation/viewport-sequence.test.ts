import { describe, expect, it } from "vitest";
import { captureViewportSequence, type SequenceFrame } from "../../src/automation/viewport-sequence";
import { automationTools } from "../../src/automation/contracts";

function clock(captureMs = 25) {
    let time = 0;
    let revoked = false;
    const host = {
        now: () => time,
        wait: async (ms: number) => { time += ms; },
        validate: () => { if (revoked) throw new Error("ACCESS_REVOKED"); },
        capture: async (): Promise<SequenceFrame> => { time += captureMs; return { data: { frameAfter: time }, image: { data: "jpeg", mimeType: "image/jpeg" } }; },
    };
    return { host, revoke: () => { revoked = true; } };
}

describe("viewport sequence", () => {
    it("keeps single capture PNG by default and offers an explicit bounded preview", () => {
        const target = { editorSessionId: "38b81a97-d939-4efa-8a10-aefc4ce5bdba", sceneGeneration: 1 };
        const schema = automationTools.mmd_capture_viewport.schema;
        expect(schema.parse({ target }).quality).toBe("detail");
        expect(schema.parse({ target, quality: "preview" }).quality).toBe("preview");
        expect(schema.safeParse({ target, quality: "raw" }).success).toBe(false);
        expect(schema.safeParse({ target, quality: "preview", maxEdge: 10000 }).success).toBe(false);
        expect(automationTools.mmd_capture_snapshot.schema.safeParse({ target, expectedEditRevision: 1, quality: "preview" }).success).toBe(false);
    });
    it("samples at the requested interval and maps images to observed metadata", async () => {
        const { host } = clock();
        const result = await captureViewportSequence({ durationSeconds: 3, fps: 2 }, host);
        expect(result.images).toHaveLength(6);
        expect(result.data.frames.map(frame => frame.startedOffsetMs)).toEqual([0, 500, 1000, 1500, 2000, 2500]);
        expect(result.data.frames.map(frame => frame.imageIndex)).toEqual([0, 1, 2, 3, 4, 5]);
        expect(result.data).toMatchObject({ droppedFrames: 0, elapsedMs: 2525, base64Bytes: 24, sceneModified: false });
    });
    it("drops missed slots without a catch-up burst", async () => {
        const { host } = clock(1100);
        const result = await captureViewportSequence({ durationSeconds: 3, fps: 2 }, host);
        expect(result.data.frames.map(frame => frame.sampleIndex)).toEqual([0, 3]);
        expect(result.data.frames.map(frame => frame.startedOffsetMs)).toEqual([0, 1500]);
        expect(result.data.droppedFrames).toBe(4);
    });
    it("aborts during interval waits without returning earlier images", async () => {
        const { host, revoke } = clock();
        const wait = host.wait;
        host.wait = async ms => { await wait(ms); revoke(); };
        await expect(captureViewportSequence({ durationSeconds: 3, fps: 2 }, host)).rejects.toThrow("ACCESS_REVOKED");
        expect(host.now()).toBe(125);
    });
    it("revalidates after an in-flight capture", async () => {
        const { host, revoke } = clock();
        const capture = host.capture;
        host.capture = async () => { const result = await capture(); revoke(); return result; };
        await expect(captureViewportSequence({ durationSeconds: 3, fps: 2 }, host)).rejects.toThrow("ACCESS_REVOKED");
    });

    it("rejects a changed scene after capture before exposing samples", async () => {
        const { host } = clock();
        const capture = host.capture;
        let changed = false;
        host.capture = async () => { const result = await capture(); changed = true; return result; };
        const validate = host.validate;
        host.validate = () => { if (changed) throw new Error("SCENE_CHANGED"); validate(); };
        await expect(captureViewportSequence({ durationSeconds: 3, fps: 2 }, host)).rejects.toThrow("SCENE_CHANGED");
    });
    it("bounds total response image bytes", async () => {
        const { host } = clock();
        host.capture = async () => ({ data: { frameAfter: 0 }, image: { data: "x".repeat(7 * 1024 * 1024), mimeType: "image/jpeg" } });
        await expect(captureViewportSequence({ durationSeconds: 3, fps: 2 }, host)).rejects.toMatchObject({ code: "CAPTURE_TOO_LARGE" });
    });
    it("rejects unbounded requests and applies conservative defaults", () => {
        const schema = automationTools.mmd_capture_viewport_sequence.schema;
        const target = { editorSessionId: "38b81a97-d939-4efa-8a10-aefc4ce5bdba", sceneGeneration: 1 };
        expect(schema.parse({ target })).toMatchObject({ durationSeconds: 3, fps: 2, maxEdge: 640 });
        for (const options of [{ durationSeconds: 6 }, { fps: 5 }, { durationSeconds: 5, fps: 4 }, { maxEdge: 4096 }, { filePath: "output.jpg" }]) {
            expect(schema.safeParse({ target, ...options }).success).toBe(false);
        }
    });

    it("defaults physics diagnostics off and validates opt-in", () => {
        const target = { editorSessionId: "38b81a97-d939-4efa-8a10-aefc4ce5bdba", sceneGeneration: 1 };
        const schema = automationTools.mmd_capture_viewport_sequence.schema;
        expect(schema.parse({ target }).includePhysicsDiagnostics).toBe(false);
        expect(schema.parse({ target, includePhysicsDiagnostics: true }).includePhysicsDiagnostics).toBe(true);
        expect(schema.safeParse({ target, includePhysicsDiagnostics: "true" }).success).toBe(false);
    });

    it.each([
        ["paused_advancing", true, 1, false, 10, 13],
        ["playing_advancing", true, 1, true, 10, 13],
        ["observably_stalled", true, 1, false, 10, 10],
        ["no_active_dynamic_bodies", true, 0, false, 10, 10],
        ["physics_disabled", false, 0, false, 0, 0],
        ["backend_unobservable", true, 1, false, null, null],
    ] as const)("classifies %s from before/after observations", async (observation, enabled, activeDynamicBodyCount, playing, syncStepsBefore, syncStepsAfter) => {
        const { host } = clock();
        host.capture = async () => ({
            data: { playingBefore: playing, playingAfter: playing },
            physicsBefore: { enabled, physicsBackend: observation === "backend_unobservable" ? "WASM MPR" : enabled ? "Bullet MPR" : "Off", physicsEvaluation: observation === "backend_unobservable" ? "WasmImmediate" : "Immediate", activeDynamicBodyCount, physicsEpoch: 1, syncSteps: syncStepsBefore },
            physicsAfter: { enabled, physicsBackend: observation === "backend_unobservable" ? "WASM MPR" : enabled ? "Bullet MPR" : "Off", physicsEvaluation: observation === "backend_unobservable" ? "WasmImmediate" : "Immediate", activeDynamicBodyCount, physicsEpoch: 1, syncSteps: syncStepsAfter },
            image: { data: "jpeg", mimeType: "image/jpeg" },
        });
        const result = await captureViewportSequence({ durationSeconds: 1, fps: 1, includePhysicsDiagnostics: true }, host);
        const totalSyncStepDelta = syncStepsBefore === null || syncStepsAfter === null ? null : syncStepsAfter - syncStepsBefore;
        expect(result.data.physics).toMatchObject({ observation, totalSyncStepDelta, resetObserved: false, convergence: "not_observed" });
        expect(result.data.frames[0]).toHaveProperty("physics");
    });

    it("reports reset across samples and nulls incomparable deltas", async () => {
        let sample = 0;
        const { host } = clock();
        host.capture = async () => {
            const beforeEpoch = sample === 0 ? 1 : 2;
            const afterEpoch = sample++ === 0 ? 1 : 2;
            return {
                data: { playingBefore: false, playingAfter: false },
                physicsBefore: { enabled: true, physicsBackend: "Bullet MPR", physicsEvaluation: "Immediate", activeDynamicBodyCount: 1, physicsEpoch: beforeEpoch, syncSteps: beforeEpoch === 1 ? 10 : 0 },
                physicsAfter: { enabled: true, physicsBackend: "Bullet MPR", physicsEvaluation: "Immediate", activeDynamicBodyCount: 1, physicsEpoch: afterEpoch, syncSteps: afterEpoch === 1 ? 12 : 2 },
                image: { data: "jpeg", mimeType: "image/jpeg" },
            };
        };
        const result = await captureViewportSequence({ durationSeconds: 1, fps: 2, includePhysicsDiagnostics: true }, host);
        expect(result.data.physics).toMatchObject({ observation: "reset_during_sequence", totalSyncStepDelta: null, resetObserved: true });
        expect(result.data.frames.map(frame => frame.physics?.syncStepDelta)).toEqual([2, null]);
    });

    it.each([undefined, false])("keeps legacy response shape when opt-in is %s", async includePhysicsDiagnostics => {
        const { host } = clock();
        const result = await captureViewportSequence({ durationSeconds: 1, fps: 1, ...(includePhysicsDiagnostics === undefined ? {} : { includePhysicsDiagnostics }) }, host);
        expect(result.data).not.toHaveProperty("physics");
        expect(result.data.frames[0]).not.toHaveProperty("physics");
    });
});
