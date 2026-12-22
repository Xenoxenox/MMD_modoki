import { describe, expect, it } from "vitest";
import { countActiveDynamicBodies, PhysicsStepObservation } from "./physics-step-observation";

const immediate = (observation: PhysicsStepObservation) => observation.snapshot(true, "Bullet SPR", "Immediate", 1);
const buffered = (observation: PhysicsStepObservation) => observation.snapshot(true, "Bullet MPR", "Buffered", 1);

describe("completed Physics Sync Steps", () => {
    it("filters kinematic and disabled rigid bodies, including across models", () => {
        const models = [
            { model: { rigidBodyStates: new Uint8Array([1, 0, 1]) }, rigidBodies: [{ physicsMode: 0 }, { physicsMode: 1 }, { physicsMode: 2 }] },
            { model: { rigidBodyStates: new Uint8Array([1]) }, rigidBodies: [{ physicsMode: 1 }] },
            { model: { rigidBodyStates: new Uint8Array() }, rigidBodies: [{ physicsMode: 2 }] },
        ];
        expect(countActiveDynamicBodies(models)).toBe(2);
        expect(countActiveDynamicBodies(models, true)).toBe(1);
        models[0].model.rigidBodyStates[2] = 0;
        models[1].model.rigidBodyStates[0] = 0;
        expect(countActiveDynamicBodies(models)).toBe(0);
    });

    it("counts each Immediate or single-thread Buffered completion only when active", () => {
        const observation = new PhysicsStepObservation();
        observation.synchronize(false, false);
        expect(immediate(observation).syncSteps).toBe(0);
        observation.synchronize(true, false);
        expect(immediate(observation).syncSteps).toBe(1);
        observation.synchronize(true, false);
        expect(buffered(observation).syncSteps).toBe(2);
    });

    it("counts worker results at sync or drain, after dispatch", () => {
        const observation = new PhysicsStepObservation();
        observation.synchronize(true, true);
        observation.dispatch(true);
        expect(buffered(observation).syncSteps).toBe(0);
        observation.synchronize(true, true);
        observation.dispatch(true);
        expect(buffered(observation).syncSteps).toBe(1);
        observation.synchronize(true, false);
        expect(immediate(observation).syncSteps).toBe(3);
        observation.synchronize(true, false);
        expect(immediate(observation).syncSteps).toBe(4);
    });

    it("discards pre-reset or inactive worker dispatches and leaves WASM MPR unobservable", () => {
        const observation = new PhysicsStepObservation();
        observation.synchronize(true, false);
        observation.dispatch(true);
        const old = buffered(observation);
        observation.beginEpoch();
        observation.synchronize(true, true);
        expect(buffered(observation)).toMatchObject({ physicsEpoch: old.physicsEpoch + 1, syncSteps: 0 });
        observation.dispatch(false);
        observation.synchronize(true, true);
        expect(buffered(observation).syncSteps).toBe(0);
        observation.beginEpoch();
        expect(observation.snapshot(false, "Bullet MPR", "Immediate", 0)).toMatchObject({ enabled: false, physicsEpoch: old.physicsEpoch + 2, syncSteps: 0 });
        observation.beginEpoch();
        expect(observation.snapshot(true, "WASM MPR", "WasmImmediate", 1)).toMatchObject({ physicsEpoch: old.physicsEpoch + 3, syncSteps: null });
    });
});
