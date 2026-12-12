import Lake
open Lake DSL

package «webgme-lean» where
  leanOptions := #[
    ⟨`pp.unicode.fun, true⟩,
    ⟨`autoImplicit, false⟩
  ]

@[default_target]
lean_lib WebGMELean where
  globs := #[.submodules `WebGMELean]

/-- Modules written by CheckWithLean: `Domain` (types, META rules), `Constraints` (constraint defs,
imports Domain) and `Check` (the model, imports Constraints). Lake reuses the `.olean` of each
module whose text has not changed. -/
lean_lib Generated where
  globs := #[.submodules `Generated]
