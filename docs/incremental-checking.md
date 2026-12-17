# Incremental model checking

There are two different incrementality problems:

1. **Domain compilation** (this page): reuse Lean `.olean` files for the parts that
   did not change, the META while constraints are edited and both while the instance changes.
2. **Model deltas** — the instance changes by a few nodes; do not re-evaluate every
   constraint from scratch. That needs a general incremental engine (Differential
   Datalog), not Lean elaborator tricks or per-pattern JS caches. See
   [datalog-incrementality.md](./datalog-incrementality.md).

## Domain compilation reuse

Elaborating the domain types is the expensive part of a check on a large META: on
ALC's BlueROV (497 concepts) it takes about 35 of the 40 seconds. The META changes
rarely, the constraints change while they are written, and the model changes all the
time. The generated Lean program is split along those lines so that Lake recompiles
only the part that changed.

## What is reused

`leanCheck.buildProgram` returns the check as three modules, plus a single-file form:

| Field | File | Contents | Imports | Changes when |
| --- | --- | --- | --- | --- |
| `domainModule` | `Generated/Domain.lean` | META types and META rules | | The META changes |
| `constraintsModule` | `Generated/Constraints.lean` | Constraint propositions and their `Decidable` instances | `Generated.Domain` | The constraint text changes |
| `modelModule` | `Generated/Check.lean` | Node values, `resolve`, `_Contained`, `theorem … := by decide` (constraints and META rules) | `Generated.Constraints` | Every run |
| `source` | `model.lean` in the run record | All of the above in one file | | Any of them changes |

`CheckWithLean` writes the three files under `lean/Generated/`, each only when its text
changed. When `Domain.lean` or `Constraints.lean` changed it runs
`lake build Generated.Constraints`, which rebuilds `Domain` only if its text changed.
Then it runs `lake env lean Generated/Check.lean`, and if a rule is broken, `Generated/Verdict.lean`
([why](lean-encoding.md#the-proof-of-a-broken-rule)). The run's `lean.log` says what was reused.

Measured on BlueROV (`/2/k/h/D`, 30 requirements, one constraint):

| What changed | What is compiled | Time |
| --- | --- | --- |
| META (or first run) | Domain, Constraints, Check | about 40 s |
| Constraint text | Constraints, Check | about 6 s |
| Model only | Check | about 6–7 s (12 s for `/2/k/h`, the parent with all requirement models) |

The remaining seconds are Lean loading the compiled modules and elaborating the instance.

There is one `lean/Generated/` folder per Lean project, which assumes one user checking one
project at a time. See [Several users](#several-users-future-work).

## What still scales with model size

Caching the domain does **not** remove the cost of:

1. Elaborating tens of thousands of node `def`s in `Check.lean`
2. Deciding each constraint and META rule theorem (`by decide`) over that instance

Those steps grow with the instance. Domain reuse mainly helps when the META/constraint surface is large relative to a single edit, or when you re-check many models against one domain.

## Practical expectations

- Small models (examples, hundreds of nodes): domain reuse is a modest win; total time is dominated by Lean startup and instance elaboration.
- Large models (tens of thousands of objects): instance elaboration and `decide` dominate on the Lean path. For edit-time incrementality on large instances, use the Datalog architecture in [datalog-incrementality.md](./datalog-incrementality.md); keep Lean for audits and certificates.
- Unchanged model, META and constraints: the plugin still rechecks `Check.lean`.

## Several users (future work)

The current layout is for one user. Not implemented yet:

**What goes wrong with several users**

- **Different projects or constraint sets evict each other.** Every check writes the same
  three files, so checking project A, then B, then A rebuilds A's domain twice. With a large
  META that is about 40 s each time.
- **Concurrent checks overwrite each other.** Two checks started together write `Domain.lean`,
  `Constraints.lean` and `Check.lean` and run Lake in the same folder. One can check the other's
  model, or read a module while Lake rebuilds it.
- **When webgme-lean is a dependency**, `Generated/` is written inside the installed package
  (`node_modules/webgme-lean/lean`), so every app on the machine that uses that copy shares it.

**Proposed design**

1. **Name the modules by content.** Put the domain at `Generated/D<hash>/Domain.lean`, where
   `<hash>` is the hash of the domain text. Put the constraints at
   `Generated/D<hash>/C<hash>/Constraints.lean`, with the hash of the constraint text. Equal
   inputs then share `.olean` files, across users and projects, and different inputs never
   replace each other.
2. **Give each run its own check module** (`Check_<run id>.lean`), deleted after the run.
3. **Build one domain at a time.** Hold a lock file per domain folder while
   `lake build` runs. Checks that only read built `.olean` files need no lock.
4. **Let the app choose the folder.** Keep generated files out of the installed package, in a
   folder the app configures. `WEBGME_LEAN_DIR` covers the toolchain today; add a separate
   setting for generated modules.
5. **Clean up old modules.** Remove folders not used for some time (least recently used), so
   the cache does not grow without bound.

Until then, run one server per user, or check one project at a time.

## Manual check with Lake

From `lean/` after a plugin run (or after writing the three modules yourself):

```sh
lake build Generated.Constraints   # builds Domain first; skips what is unchanged
lake env lean Generated/Check.lean
```

See also [checking-examples.md](./checking-examples.md) for the self-contained example files, which do not use this split.
