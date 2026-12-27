# Zero-alpha material PMX fixture

`plates.pmx` is original test data distributed under the repository's MIT license. Regenerate it with `node scripts/generate-zero-alpha-material-fixture.mjs`.

The zero-alpha `Front plate` precedes and partly covers the opaque `Back plate`. `Reveal plate` adds 1 to the front plate's diffuse alpha at full weight. `Reveal group` reaches the material morph through the category-0 `Reveal helper` GroupMorph. The front plate has outline and shadow flags, independently of its diffuse alpha.
