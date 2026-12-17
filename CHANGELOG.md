# Changelog

What changed for users of webgme-lean, newest first. How to write entries and choose the version number:
[docs/releasing.md](docs/releasing.md).

## [Unreleased]

First release, to become 0.1.0.

### Requirements

- Node 22.12 or later, WebGME 2.50 or later, and Lean 4.37.0 through elan.

### Added

- Rules over the concepts of any WebGME metamodel, checked on a model by Lean. *Holds* and *Broken* are both proved, and a broken
  rule names the elements at fault.
- For rules of four common shapes, a proved statement of what the rule means in every model.
- The *ConstraintManager* tab for writing and checking rules, and the CheckWithLean plugin for scripts.
- `always` rules about behavior over time, for languages with a theory. The equations of a theory are written by hand and trusted.
- Optional: drafting rules from plain English with a language model, and checking every commit.
