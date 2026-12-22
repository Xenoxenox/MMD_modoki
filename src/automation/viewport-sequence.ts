import { z } from "zod";
import { AutomationError } from "./diagnostics";
import type { PhysicsObservation } from "../physics/physics-step-observation";

export const viewportSequenceOptions = {
    durationSeconds: z.number().int().min(1).max(5).default(3),
    fps: z.number().int().min(1).max(4).default(2),
    maxEdge: z.number().int().min(320).max(1280).default(640),
    includePhysicsDiagnostics: z.boolean().default(false),
};
export type SequenceFrame = {
    data: Record<string, unknown>;
    image: { data: string; mimeType: "image/jpeg" };
    physicsBefore?: PhysicsObservation;
    physicsAfter?: PhysicsObservation;
};
type SequenceHost = {
    capture(): Promise<SequenceFrame>;
    validate(): void;
    now(): number;
    wait(ms: number): Promise<void>;
};

function changedEpoch(before: PhysicsObservation, after: PhysicsObservation): boolean {
    return before.physicsEpoch !== after.physicsEpoch || before.physicsBackend !== after.physicsBackend;
}

type SequenceFramePhysicsDiagnostics = {
    enabledBefore: boolean;
    enabledAfter: boolean;
    physicsBackend: PhysicsObservation["physicsBackend"];
    physicsEvaluationBefore: PhysicsObservation["physicsEvaluation"];
    physicsEvaluationAfter: PhysicsObservation["physicsEvaluation"];
    activeDynamicBodyCountBefore: number;
    activeDynamicBodyCountAfter: number;
    physicsEpochBefore: number;
    physicsEpochAfter: number;
    syncStepsBefore: number | null;
    syncStepsAfter: number | null;
    syncStepDelta: number | null;
    resetObserved: boolean;
};

function framePhysics(before: PhysicsObservation, after: PhysicsObservation, previous?: PhysicsObservation): SequenceFramePhysicsDiagnostics {
    const resetObserved = changedEpoch(before, after) || (previous !== undefined && changedEpoch(previous, before));
    return {
        enabledBefore: before.enabled, enabledAfter: after.enabled,
        physicsBackend: after.physicsBackend,
        physicsEvaluationBefore: before.physicsEvaluation, physicsEvaluationAfter: after.physicsEvaluation,
        activeDynamicBodyCountBefore: before.activeDynamicBodyCount, activeDynamicBodyCountAfter: after.activeDynamicBodyCount,
        physicsEpochBefore: before.physicsEpoch, physicsEpochAfter: after.physicsEpoch,
        syncStepsBefore: before.syncSteps, syncStepsAfter: after.syncSteps,
        syncStepDelta: resetObserved || before.syncSteps === null || after.syncSteps === null ? null : after.syncSteps - before.syncSteps,
        resetObserved,
    };
}

type FrameMetadata = Record<string, unknown> & { physics?: SequenceFramePhysicsDiagnostics };
type SequenceObservation = "paused_advancing" | "playing_advancing" | "observably_stalled" | "no_active_dynamic_bodies"
    | "physics_disabled" | "backend_unobservable" | "reset_during_sequence";

function summarizePhysics(frames: readonly FrameMetadata[], first?: PhysicsObservation, last?: PhysicsObservation) {
    const convergence = "not_observed" as const;
    if (frames.some(frame => frame.physics?.resetObserved) || (first && last && changedEpoch(first, last))) {
        return { observation: "reset_during_sequence" as const, totalSyncStepDelta: null, resetObserved: true, convergence };
    }
    let observation: SequenceObservation;
    let totalSyncStepDelta: number | null = null;
    if (!first || !last) {
        observation = "backend_unobservable";
    } else if (frames.every(frame => frame.physics && !frame.physics.enabledBefore && !frame.physics.enabledAfter)) {
        observation = "physics_disabled";
        if (first.syncSteps !== null && last.syncSteps !== null) totalSyncStepDelta = 0;
    } else if (first.syncSteps === null || last.syncSteps === null) {
        observation = "backend_unobservable";
    } else {
        totalSyncStepDelta = last.syncSteps - first.syncSteps;
        if (totalSyncStepDelta > 0) {
            observation = frames.some(frame => frame.playingBefore || frame.playingAfter) ? "playing_advancing" : "paused_advancing";
        } else {
            const active = frames.some(({ physics }) => physics && (physics.activeDynamicBodyCountBefore > 0 || physics.activeDynamicBodyCountAfter > 0));
            observation = active ? "observably_stalled" : "no_active_dynamic_bodies";
        }
    }
    return { observation, totalSyncStepDelta, resetObserved: false, convergence };
}

/** Samples wall-clock time; never seeks, pauses playback, or catches up missed slots. */
export async function captureViewportSequence(
    options: { durationSeconds: number; fps: number; includePhysicsDiagnostics?: boolean }, host: SequenceHost,
) {
    const started = host.now();
    const interval = 1000 / options.fps;
    const plannedFrames = options.durationSeconds * options.fps;
    const frames: FrameMetadata[] = [];
    let firstPhysics: PhysicsObservation | undefined;
    let previousPhysics: PhysicsObservation | undefined;
    const images: SequenceFrame["image"][] = [];
    let base64Bytes = 0;
    let slot = 0;
    while (slot < plannedFrames) {
        host.validate();
        const due = started + slot * interval;
        while (host.now() < due) {
            await host.wait(Math.min(100, due - host.now()));
            host.validate();
        }
        if (host.now() - due >= interval) {
            slot = Math.ceil((host.now() - started) / interval);
            continue;
        }
        const captureStarted = host.now();
        const frame = await host.capture();
        host.validate();
        base64Bytes += frame.image.data.length;
        if (base64Bytes > 12 * 1024 * 1024) throw new AutomationError("CAPTURE_TOO_LARGE");
        const metadata: FrameMetadata = { ...frame.data, imageIndex: images.length, sampleIndex: slot,
            scheduledOffsetMs: slot * interval, startedOffsetMs: captureStarted - started,
            completedOffsetMs: host.now() - started, captureMs: host.now() - captureStarted };
        if (options.includePhysicsDiagnostics && frame.physicsBefore && frame.physicsAfter) {
            firstPhysics ??= frame.physicsBefore;
            metadata.physics = framePhysics(frame.physicsBefore, frame.physicsAfter, previousPhysics);
            previousPhysics = frame.physicsAfter;
        }
        frames.push(metadata);
        images.push(frame.image);
        slot++;
    }
    host.validate();
    return { data: { source: "viewport-sequence", consistency: "observed", sceneModified: false,
        requestedDurationSeconds: options.durationSeconds, requestedFps: options.fps,
        plannedFrames, capturedFrames: images.length, droppedFrames: plannedFrames - images.length,
        elapsedMs: host.now() - started, base64Bytes, frames,
        ...(options.includePhysicsDiagnostics ? { physics: summarizePhysics(frames, firstPhysics, previousPhysics), modelContentShared: false } : {}) }, images };
}
