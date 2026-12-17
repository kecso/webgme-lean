# Installing webgme-lean in a WebGME app

webgme-lean is one npm package that is added to an existing WebGME server. Nothing is written per modeling language: the
Lean side is generated from the metamodel of whatever project is open.

**Not on npm yet.** Until then, run `npm pack` here and install the `webgme-lean-0.1.0.tgz` it makes.

## What is in the package

| Part | What it does | Needed? |
| --- | --- | --- |
| `src/plugins/CheckWithLean` | Generates Lean from the metamodel, model and rules, runs Lean, reports the result | Yes |
| `src/visualizers` (`LeanEditor`) | The *ConstraintManager* tab, where rules are written and checked | For users in the browser |
| `src/routers/leanllm` | Drafts rules from plain English with a language model, and the bot's endpoint | Optional |
| `src/evidence`, `src/routers/evidence` | Checks every commit and stores the results | Optional |
| `lean/` | The Lean library that generated files build on | Yes |
| `dist/` | The same generator for use from Node, without WebGME | No |

## What the server needs

- Node 20.19 or later, and WebGME 2.50 or later. WebGME is a peer dependency, so the app keeps its own version.
- [elan](https://github.com/leanprover/elan), with `lake` on the server's `PATH`. The first check downloads the Lean
  version named in `lean/lean-toolchain` if it is missing, and compiles the library.
- Write access to `node_modules/webgme-lean/lean` for the user that runs the server. Generated files go there.
- Memory for large models: 12 GB for a safety argument of 9,500 elements, about 1 GB for one of 700.

Users need nothing but the browser.

## A studio made with webgme-cli

```bash
npm install webgme-lean
webgme import plugin CheckWithLean webgme-lean --skip-install
webgme import viz LeanEditor webgme-lean --skip-install
webgme import router leanllm webgme-lean --skip-install     # optional
```

This writes `config/config.webgme.js`. Three lines go into `config/config.default.js` by hand:

```js
config.plugin.allowServerExecution = true;      // Lean runs on the server
config.plugin.displayAll = true;                // or add CheckWithLean to validPlugins of the project
config.requirejsPaths.vs = './node_modules/monaco-editor/min/vs';
```

## A plain WebGME server

After `npm install webgme-lean`, all of it goes into the server's own configuration:

```js
var path = require('path'),
    config = require('webgme/config/config.default'),
    lean = path.dirname(require.resolve('webgme-lean/package.json')),
    here = './node_modules/webgme-lean/src';

config.plugin.allowServerExecution = true;
config.plugin.displayAll = true;
config.plugin.basePaths.push(path.join(lean, 'src/plugins'));
config.requirejsPaths['webgme-lean'] = here + '/common';

config.visualization.visualizerDescriptors.push(path.join(lean, 'src/visualizers/Visualizers.json'));
config.requirejsPaths['panels/LeanEditor'] = here + '/visualizers/panels/LeanEditor';
config.requirejsPaths['widgets/LeanEditor'] = here + '/visualizers/widgets/LeanEditor';
config.requirejsPaths.vs = './node_modules/monaco-editor/min/vs';

// Optional: drafting rules from plain English.
config.rest.components.leanllm = {src: path.join(lean, 'src/routers/leanllm/leanllm.js'), mount: 'leanllm', options: {}};
```

Restart the server. In a project, choose a model and the *ConstraintManager* tab, write a rule, and check it. If a node has a
`validVisualizers` list, the tab shows only if `LeanEditor` is on it.

## Optional parts

- **Language model:** any OpenAI-compatible server, set with `LLM_BASE_URL`, `LLM_MODEL` and `LLM_API_KEY`. Checking does not use it.
- **Evidence for each commit:** needs MongoDB and a second process, and works only with authentication off. See
  [evidence-store.md](evidence-store.md). webgme-cli cannot import it yet.
- **Theories for `always` rules:** put them in the app's `theories/` folder, or name a folder in `WEBGME_LEAN_THEORIES`. Their Lean
  code runs with the server's rights, so only an administrator should add them. See [always.md](always.md).

## What was tried (Dec 17, 2026)

From a packed file, in new folders without this repository: a plain server on WebGME 2.50.0 (before WebGME became a peer
dependency) and a webgme-cli 2.8.5 studio on 2.51.0. On both, the tab opened and the SignalFlow sample was checked with the
expected results; the first check took 3 s with Lean already installed. Not tried: a server with authentication on, the
evidence service from an installed package, several users checking at once, Docker, Windows.

## Before the first release

1. Move the repository to `github.com/webgme/webgme-lean`, then change `repository` in `package.json`.
2. Fix or remove the failing test of `GenerateConstraintLanguage`.
3. Try a server with authentication on, and two checks at the same time.
4. `npm publish --tag next`, then install that in the paper's app in place of the link to the folder next to it.
