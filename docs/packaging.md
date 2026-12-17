# The npm package

State on Dec 17, 2026: not published. `npm pack` builds `dist/` and makes a package that was installed into a clean copy
of an app, without this repository next to it. The app checked the SignalFlow sample from it, with the same verdicts as
before. The web editor was not opened from an installed package.

## Using it in an app

- Lean comes separately, through [elan](https://github.com/leanprover/elan). The first check compiles the Lean library
  inside `node_modules/webgme-lean/lean`, so that folder has to be writable.
- npm puts Monaco next to this package, not inside it. For the editor, set
  `config.requirejsPaths.vs = './node_modules/monaco-editor/min/vs'`.

## Before the first release

1. Move the repository to `github.com/webgme/webgme-lean`. GitHub redirects the old address. Then change `repository` in
   `package.json`.
2. Make `webgme` a peer dependency. It is pinned to 2.50.0 now, so an app on another version gets two copies of it.
3. Fix or remove the failing test of `GenerateConstraintLanguage`.
4. Try `webgme import` from another app. `webgme-setup.json` has no entry for the evidence view and its router.
5. `npm publish --tag next` first, then install it in the paper's app in place of the link to the folder next to it.

The name `webgme-lean` is free on npm, and fits `webgme-engine` and the others.
