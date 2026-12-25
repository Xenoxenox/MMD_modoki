# PMX system morph visibility

PMX morph metadata contains two separate presentation signals: the morph panel category (0–4) and Display Frame membership (morph indices registered in frame entries). The PMX 2.1 format description lists Display Frame entries as a separate section from each morph's category. The category mapping identifies 0 as the system-reserved panel; categories 1–4 remain normal user categories. MMD-tools' PMX reader uses the same `CATEGORY_SYSTEM = 0` mapping.

MMD_modoki filters only category 0 from the ordinary morph panel. It does not use missing Display Frame membership as a reason to hide a category 1–4 morph. Runtime morph names and indices remain intact, so hidden helpers continue to work through GroupMorphs, VMD and index-based editing. MCP `mmd_inspect(kind="morphs")` retains its existing fields and adds each item's PMX `category` and `panelVisible`, using the same category 0 rule.

Evidence:

- PMX 2.1 format description, Morph Data and Display Frame sections: https://gist.github.com/felixjones/f8a06bd48f9da9a4539f
- MMD-tools PMX parser category constants: https://github.com/MMD-Blender/blender_mmd_tools/blob/cd6985f4/mmd_tools/core/pmx/__init__.py

The English PMX format description is marked work-in-progress. Its structural separation of the category field and Display Frame records is explicit; it does not define the behavior of malformed models or every MMD UI implementation. Category 0's system-reserved mapping is corroborated by the PMX reader implementation above.
