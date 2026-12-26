# Material morph Toon fixture

`material-morph-toon.pmx` is original test data distributed under this repository’s MIT license. Regenerate it with `node scripts/generate-material-morph-toon-fixture.mjs`.

The two triangles share built-in Toon 1. The `Toon multiply` material morph targets only `Morph target` and multiplies its diffuse and Toon RGB to zero while keeping it opaque. `Toon group` references that morph at a ratio of 1.
