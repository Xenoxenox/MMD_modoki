# Observe completed Physics Sync Steps gated by Active Dynamic Rigid Bodies and Physics Epochs

`babylon-mmd` (`1.2.0`) returns `void` from its Bullet WASM step bindings without exposing internal 60Hz substep counts, runs `MultiPhysicsRuntime.afterAnimations` even on empty or kinematic-only scenes, completes `Buffered` worker steps on the frame after dispatch (`lock.wait()` + `onSyncObservable`), and embeds `MmdWasmRuntime` (`WASM MPR`) physics inside its animation WASM pass with no independent completion hook; meanwhile, rigid bodies can be reinitialized within the same **Scene Generation**. We count **Physics Sync Steps** only when global physics is enabled, at least one **Active Dynamic Rigid Body** exists, and a dispatched step has synchronized back to the host thread (`Immediate` completion or `Buffered` post-wait sync/drain), report `WASM MPR` as unobservable (`null`, never `0`), and guard step deltas with an independent monotonic **Physics Epoch** incremented on any backend lifecycle change, global physics toggle, or model physics reset.

## Considered Options

- **Raw `afterAnimations` or `onTickObservable` counts**: Rejected because callbacks fire on empty or kinematic-only scenes (such as `tofu.pmx`) and count uncompleted worker dispatches in `Buffered` mode.
- **Estimating 60Hz substeps from `deltaTime`**: Rejected because main-thread delta estimates can diverge from Bullet's internal accumulator and fabricate progress when simulation is stalled.
- **Reusing Scene Generation as the reset boundary**: Rejected because paused seeks, `stop()`, gizmo drag recovery, and physics toggles reinitialize rigid bodies without changing **Scene Generation**.
