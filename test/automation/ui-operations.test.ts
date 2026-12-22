import { describe, expect, it, vi } from "vitest";
import { runAutomationUiOperation, type UiOperationHost } from "../../src/automation/ui-operations";
import type { AutomationUiOperation } from "../../src/automation/ui-operation-schema";
import type { ModelCommentConfirmation } from "../../src/ui/model-comment-notice-controller";

const jobContext = { signal: new AbortController().signal, report: vi.fn() };

function hostFor(commentConfirmation: ModelCommentConfirmation | null, filePath: string): UiOperationHost {
    return {
        permission: { sessionId: "session", grant: 1 },
        manager: {
            loadVMD: async () => true,
            loadCameraVMD: async () => true,
            loadMP3: async () => true,
            setEnvironmentLightingSourcePath: async () => true,
            setEnvironmentLightingEnabled: vi.fn(),
            setBackgroundImageFromPath: async () => undefined,
            getBackgroundImagePath: () => filePath,
            setBackgroundVideoFromPath: async () => undefined,
            getBackgroundVideoPath: () => filePath,
        } as unknown as UiOperationHost["manager"],
        scope: () => ({ kind: "model", modelInstanceId: "model-1" }),
        materialMode: vi.fn(),
        saveProject: vi.fn(),
        exportPng: vi.fn(),
        exportPngSequence: vi.fn(),
        exportWebm: vi.fn(),
        removeAsset: vi.fn(),
        loadProject: vi.fn(),
        loadModel: async () => commentConfirmation ? { commentConfirmation } : null,
        loadAccessory: async () => true,
        loadLut: async () => true,
        refresh: vi.fn(),
    };
}

describe("automation loadAsset output", () => {
    it.each(["confirmed", "remembered"] as const)("reports the model confirmation source %s", async commentConfirmation => {
        const filePath = "C:/fixture.pmx";
        const result = await runAutomationUiOperation(hostFor(commentConfirmation, filePath), { kind: "loadAsset", assetKind: "model", filePath }, jobContext);
        expect(result).toEqual({ filePath, assetKind: "model", modelContentShared: false, commentConfirmation });
    });

    it("rejects a canceled or failed model load", async () => {
        const filePath = "C:/fixture.pmx";
        await expect(runAutomationUiOperation(hostFor(null, filePath), { kind: "loadAsset", assetKind: "model", filePath }, jobContext))
            .rejects.toMatchObject({ code: "ASSET_LOAD_FAILED" });
    });

    it.each([
        ["motion", "vmd"], ["pose", "vpd"], ["cameraMotion", "bvmd"], ["accessory", "x"], ["audio", "mp3"],
        ["environment", "hdr"], ["lut", "cube"], ["backgroundImage", "png"], ["backgroundVideo", "webm"],
    ] as const)("preserves the %s result shape", async (assetKind, extension) => {
        const filePath = `C:/fixture.${extension}`;
        const operation: AutomationUiOperation = { kind: "loadAsset", assetKind, filePath,
            ...(["motion", "pose"].includes(assetKind) ? { modelInstanceId: "model-1" } : {}) };
        expect(await runAutomationUiOperation(hostFor(null, filePath), operation, jobContext)).toEqual({ filePath, assetKind, modelContentShared: false });
    });
});
