# Deduplicate interactive model comment notices by Model Notice Fingerprint

Iterative Blender re-exports and multi-turn MCP workflows repeatedly block on the interactive PMX/PMD/BPMX model comment confirmation (`waiting_for_user`), whereas an unconditional MCP auto-approve tool would bypass author usage terms on first import. We compute a SHA-256 **Model Notice Fingerprint** over the parsed header tuple (`format`, `version`, `modelName`, `englishModelName`, `comment`, `englishComment`), persist a bounded LRU (up to 200 hashes, storing no file paths, names, or comment bodies) in `localStorage` only after an explicit user `OK`, and skip re-prompting for remembered fingerprints across both GUI and MCP loads while reporting `commentConfirmation: "confirmed" | "remembered"` on MCP model imports.

## Considered Options

- **Whole-file byte hash**: Rejected because every geometry, weight, or rigid-body re-export changes the file hash even when the author's notice is unchanged.
- **File path or model name key**: Rejected because usage terms can be edited in place, `.pmx` and `.bpmx` carry distinct format headers, and persisting raw paths leaks local directory structure.
- **Unconditional MCP auto-confirm flag**: Rejected because first-time imports must still display the model author's usage notice for user confirmation.
