import type { PhysicsBackendLabel, PhysicsEvaluationTypeLabel } from "./physics-runtime-controller";

export type PhysicsObservation = {
    enabled: boolean;
    physicsBackend: PhysicsBackendLabel;
    physicsEvaluation: PhysicsEvaluationTypeLabel;
    activeDynamicBodyCount: number;
    physicsEpoch: number;
    syncSteps: number | null;
};

type ModelRigidBodyStates = {
    model: { rigidBodyStates: Uint8Array };
    rigidBodies: readonly { physicsMode: number }[];
};

export function countActiveDynamicBodies(models: readonly ModelRigidBodyStates[], firstOnly = false): number {
    let count = 0;
    for (const { model, rigidBodies } of models) {
        const states = model.rigidBodyStates;
        const length = Math.min(states.length, rigidBodies.length);
        for (let index = 0; index < length; ++index) {
            if (states[index] === 0 || rigidBodies[index].physicsMode === 0) continue;
            if (firstOnly) return 1;
            count++;
        }
    }
    return count;
}

export class PhysicsStepObservation {
    private epoch = 0;
    private steps = 0;
    private pendingActiveStep = false;

    public beginEpoch(): void {
        this.epoch++;
        this.steps = 0;
        this.pendingActiveStep = false;
    }

    public synchronize(active: boolean, asynchronous: boolean): void {
        if (active) {
            if (this.pendingActiveStep) this.steps++;
            if (!asynchronous) this.steps++;
        }
        this.pendingActiveStep = false;
    }

    public dispatch(active: boolean): void {
        this.pendingActiveStep = active;
    }

    public snapshot(
        enabled: boolean,
        physicsBackend: PhysicsBackendLabel,
        physicsEvaluation: PhysicsEvaluationTypeLabel,
        activeDynamicBodyCount: number,
    ): PhysicsObservation {
        return { enabled, physicsBackend, physicsEvaluation, activeDynamicBodyCount, physicsEpoch: this.epoch,
            syncSteps: physicsBackend === "WASM MPR" ? null : this.steps };
    }
}
