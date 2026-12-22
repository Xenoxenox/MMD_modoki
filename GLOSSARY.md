# MMD_modoki

Experimental Electron, Babylon.js, and WebGPU editor/viewer for authoring, simulating, and inspecting MMD scenes via GUI and local MCP automation.

## Language

### Physics Observation

**Physics Sync Step**:
A completed physics simulation step whose resulting rigid-body state has synchronized back to the host scene, distinct from an asynchronous worker dispatch, an internal solver substep, or a rendered frame.
_Avoid_: Physics tick, substep count, render frame

**Active Dynamic Rigid Body**:
A physics-driven rigid body on a loaded model whose simulation is currently enabled while global physics is active.
_Avoid_: Physics body, kinematic body, model rigid body

**Physics Epoch**:
A monotonic lineage of continuous physics simulation; any physics backend switch, global physics toggle, or rigid-body state reset begins a new epoch across which step counts are non-comparable.
_Avoid_: Physics generation, scene generation

### Automation & Asset Import

**Scene Generation**:
A monotonic lineage of the loaded asset set and edit history within an editor session.
_Avoid_: Edit revision, physics epoch

**Model Notice Fingerprint**:
The identity of a model's author notice—defined by its format, format version, localized model names, and localized comment text—used to recognize an already-acknowledged notice across re-imports and re-exports.
_Avoid_: Model file hash, model path
