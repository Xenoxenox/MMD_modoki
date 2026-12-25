# Nested GroupMorph runtime compatibility

## Scope

MMD_modoki prepares PMX morph metadata for the installed `babylon-mmd` runtime at model creation time. A GroupMorph's group edges are expanded to leaf morph indices before handing metadata to the runtime. Public morph indices remain unchanged, and each path retains its accumulated ratio. If several paths reach the same leaf, the leaf is retained once per path so the runtime applies all contributions additively, as it already does for multiple direct entries.

This boundary is necessary because the inspected `babylon-mmd` 1.2.0 runtime walks group entries for both apply and reset but skips any child whose type is GroupMorph. Expanding only the metadata passed to runtime creation makes its existing apply/reset behavior cover nested groups without modifying the dependency or duplicating recursion in GUI, timeline, and MCP callers.

## Cycles and limits

The PMX format describes GroupMorph child indices and application ratios; the format reference used here is explicitly a work in progress and does not define cyclic evaluation. MMD_modoki therefore treats a cycle edge on the current traversal path as malformed: it skips that edge, keeps other reachable leaf paths, and emits one warning for the loaded model. A shared child reached through a separate acyclic path is still expanded along that path.

Expansion uses an iterative depth-first traversal so cyclic input cannot recurse indefinitely. It does not deduplicate shared leaf paths or clamp accumulated ratios; both would change the existing additive behavior of repeated direct entries or valid authored weights.

## Verification boundary

A redistributable generated PMX fixture covers two GroupMorph levels, repeated paths, direct-plus-ancestor weights, and material, vertex, bone, and UV leaves. Unit tests cover ratio multiplication and self/mutual cycle termination. Electron E2E exercises parent and child controls together, verifies each descendant effect, then resets child and parent independently. The fixture does not establish MMD-native handling of malformed cycles; the deterministic edge-cut rule is an MMD_modoki safety policy.

Sources: PMX 2.1 format description (GroupMorph indices and ratios; work-in-progress), https://gist.github.com/felixjones/f8a06bd48f9da9a4539f; installed `babylon-mmd` 1.2.0 runtime implementation (GroupMorph child traversal and leaf apply/reset behavior).
