# webgme-lean

**Lean-based formal verification for WebGME domain models**

This project provides a framework for formally verifying WebGME models using the [Lean 4](https://lean-lang.org/) theorem prover. It enables domain creators to define complex constraints in a high-level, domain-specific language that automatically translates to Lean for rigorous verification.

## Overview

WebGME is a powerful tool for creating domain-specific modeling languages. While WebGME provides basic metamodel constraints (cardinalities, type restrictions), many domains require more sophisticated constraints involving:

- Cross-cutting relationships between nodes
- Attribute value reasoning
- Structural patterns and invariants
- Set-theoretic properties
- Reachability and connectivity

**webgme-lean** is a WebGME application. The metamodel is the META of the project you have open. A plugin reads that META through the core and builds a constraint language server from it. Constraints written against those concepts are translated to Lean 4 for verification.

## Architecture

```
┌─────────────────┐     ┌─────────────────┐     ┌─────────────────┐
│   WebGME        │     │   Constraint    │     │    Lean 4       │
│   Metamodel     │────▶│   DSL           │────▶│    Code         │
└─────────────────┘     └─────────────────┘     └─────────────────┘
                               │                        │
                               ▼                        ▼
                        ┌─────────────────┐     ┌─────────────────┐
                        │   Domain        │     │   Verification  │
                        │   Keywords      │     │   Results       │
                        └─────────────────┘     └─────────────────┘
```

### Components

- **`app.js`**, **`config/`** - WebGME server
- **`src/plugins/GenerateConstraintLanguage/`** - Plugin that walks the open project's META and generates the constraint language server
- **`src/common/metaLanguage.js`** - META traversal and the language server built from it
- **`lean/`** - Lean 4 core library with model structures, graph operations, set theory, and verification tactics
- **`src/dsl/`** - Parser for the constraint language
- **`src/translator/`** - Translates parsed constraints to Lean code

## Quick Start

To add webgme-lean to a studio or a WebGME server you already have, see [docs/packaging.md](docs/packaging.md). To try it from this
repository:

Projects are stored in the server process:

```bash
npm install
npm start
```

Open `http://localhost:8888`, create or open a project, and run **GenerateConstraintLanguage** from the plugin menu. The project is gone when the server stops.

The plugin loads the META nodes of that commit (`core.getAllMetaNodes`), including base, mixins, attributes, pointers, sets, and containment, and writes `constraint-language.json`. Concepts are stored by node path and guid, so a later rename can follow the same node. The language server used for completion, hover, and diagnostics is created from that snapshot each time the plugin runs.

The vocabulary of the constraint language — type names, attributes, pointers, sets — is whatever that project's META defines. See [Constraint Language](#constraint-language).

## Constraint Language

The constraint language is designed to be intuitive for domain experts while being powerful enough for formal verification.

### Names

Concepts are named by their key: the META name, or the fully qualified name (`ALC_EP_Meta.SEAM.Context`) when several concepts share the name. Names that are not plain identifiers are written in `«…»`, the same way Lean writes them: `forall c in «ALC_EP_Meta.SEAM.Context»: c.«Status Summary» != ""`. See [docs/naming.md](docs/naming.md).

### Quantifiers

```
forall <variable> in <Type> [where <condition>]: <body>
exists <variable> in <Type> [where <condition>]: <body>
```

**Examples:**
```
// All states have names
forall s in State: s.name != ""

// There exists an initial state
exists s in State: s.isInitial == true

// All active elements satisfy a condition
forall e in Element where e.active == true: e.value > 0
```

### Operators

| Operator | Description |
|----------|-------------|
| `and`, `or` | Logical conjunction/disjunction |
| `not` | Logical negation |
| `implies` | Logical implication |
| `==`, `!=` | Equality/inequality |
| `<`, `<=`, `>`, `>=` | Comparisons |
| `in` | Membership |

### Functions

| Function | Description |
|----------|-------------|
| `count(collection)` | Number of elements |
| `isEmpty(collection)` | Check if empty |
| `all(collection, predicate)` | Universal quantification |
| `any(collection, predicate)` | Existential quantification |
| `unique(collection, attr)` | Attribute uniqueness |
| `descendants(Type)` | Every `Type` node at any depth below the scope (also as a quantifier domain: `forall x in descendants(Type): …`) |
| `reachable(source, target)` | Graph reachability |

### Navigation

```
node.attributeName    // Access attribute
node->pointerName     // Follow pointer (use arrow to avoid ambiguity with attributes)
node[setName]         // Access set members
node.children         // Get child nodes
node.parent           // Get parent node
node.siblings         // Get sibling nodes
```

## Lean Core Library

The `lean/` directory contains a Lean 4 library for model verification:

### WebGMELean.Core.Model
Core data structures for representing WebGME models:
- `NodeId` - Unique node identifier
- `AttrValue` - Attribute value type
- `Node` - Node with attributes, pointers, sets
- `Model` - Complete model structure

### WebGMELean.Core.Graph
Graph operations for model analysis:
- Edge extraction
- Reachability computation
- Ancestor/descendant relationships
- Cycle detection

### WebGMELean.Core.Set
Set-theoretic operations:
- Union, intersection, difference
- Subset checks
- Filtering and counting
- Uniqueness predicates

### WebGMELean.Core.Cardinality
Cardinality constraints:
- Min/max bounds
- Multiplicity checking
- Uniqueness validation

## CLI Tools

### Generate DSL

Generate domain-specific language from metamodel:

```bash
npm run generate-dsl -- metamodel.json [output-dir]
```

Produces:
- `Domain.lean` - Lean type definitions
- `DSL.md` - Language documentation
- `dsl.json` - DSL specification

### Translate Constraints

Translate constraints to Lean:

```bash
npm run translate -- constraints.wgl metamodel.json [output-dir]
```

### Verify Model

Full verification pipeline:

```bash
npm run verify -- metamodel.json constraints.wgl model.json [options]

Options:
  --output <dir>    Output directory (default: ./generated)
  --lean <path>     Path to lean executable
  --verbose         Verbose output
  --json            Output report as JSON
```

## Constraint Editor Visualizer

The project includes a full-featured WebGME visualizer with Monaco Editor (VS Code's editor component) for writing constraints.

### Features

- **Syntax Highlighting** - Domain-aware highlighting for keywords, types, and operators
- **Autocompletion** - Context-aware suggestions including:
  - Domain types from your metamodel
  - Attribute and pointer names
  - Built-in functions and keywords
- **Real-time Validation** - Instant error checking as you type
- **Hover Documentation** - Hover over types and keywords for documentation
- **Auto-save** - Constraints are automatically saved to the registry

### Installation

1. The editor lives in `src/visualizers/ConstraintEditor`
2. Install Monaco Editor:
   ```bash
   npm install monaco-editor
   ```
3. Register the visualizer in your WebGME config:
   ```javascript
   {
     "visualization": {
       "visualizerDescriptors": ["./src/visualizers/ConstraintEditor/ConstraintEditor.json"]
     }
   }
   ```

### Storage

Constraints are stored as a **registry item** named `constraints` at the project root. The value is a JSON string, `{ "text", "scope" }`. `text` is the constraint dialect and `scope` is the concept it applies to, such as `StateChart`. `ROOT` is the default and means the whole project. A plain string from an older project is still read as the text, and the scope is taken from its `constraintset ... for` line.

### Screenshot

The editor provides a VS Code-like experience:
```
┌─────────────────────────────────────────────────────────────┐
│ Constraint Editor          [Save] [Format] [Verify]         │
├─────────────────────────────────────────────────────────────┤
│  1 │ // Domain Constraints                                  │
│  2 │ constraintset StatechartConstraints for StateMachine   │
│  3 │                                                        │
│  4 │ constraint UniqueStateNames [error]                    │
│  5 │ // Each state must have a unique name                  │
│  6 │ forall s1 in State:                                    │
│  7 │   forall s2 in State where s1.name == s2.name:         │
│  8 │     s1 == s2                                           │
├─────────────────────────────────────────────────────────────┤
│ No issues                                                   │
└─────────────────────────────────────────────────────────────┘
```

## WebGME Plugin

### Installation

1. The verifier lives in `src/plugins/VerificationPlugin`
2. Add to your WebGME configuration:

```javascript
{
  "plugin": {
    "allowServerExecution": true,
    "basePaths": ["src/plugins"]
  }
}
```

### Usage

```javascript
const VerificationPlugin = require('webgme-lean').VerificationPlugin;

// In your plugin
const verifier = new VerificationPlugin({
  constraintsPath: './constraints',
  leanPath: '/usr/bin/lean',
  outputPath: './generated'
});

await verifier.initialize(core, rootNode);
const report = await verifier.verify('constraints.wgl');

if (report.summary.failed > 0) {
  // Handle verification failures
}
```

## Example: Statechart Domain

See `examples/statechart/` for the worked example. The importable project is the `StateChart` seed at `src/seeds/StateChart/StateChart.webgmex`. Its META defines `StateChart`, `State`, `InitState`, `EndState`, and `Transition` (`src` and `dst` point at `State`; `event` and `guard` are attributes of `Transition`). `StateChart` contains `InitState`, `State`, and `Transition`.

- `src/seeds/StateChart/StateChart.webgmex` - WebGME seed project
- `metamodel.json` - the same vocabulary for the file-based tools
- `constraints.wgl` - domain constraints
- `turnstile.wgl`, `counter.wgl` - the constraint text for those two examples; the `.lean` files are the encoded programs
- `sample-model.json` - example model (Traffic Light)

### Sample Constraints

```
constraintset StatechartConstraints for StateChart

constraint UniqueStateNames [error]
forall s1 in State:
  forall s2 in State where s1.name == s2.name:
    s1 == s2

constraint InitialStateExists [error]
exists i in InitState:
  true

constraint TransitionHasSource [error]
forall t in Transition:
  t.src != null
```

## Development

### Prerequisites

- Node.js >= 18
- [elan](https://lean-lang.org/install/) and Lean 4.37.0, pinned by `lean/lean-toolchain`

### Setup

```bash
git clone https://github.com/your-org/webgme-lean.git
cd webgme-lean
npm install
```

### Build

```bash
npm run build
```

### Test

```bash
npm test
```

### Lean setup

Install [elan](https://lean-lang.org/install/). Open a new terminal afterward so `~/.elan/bin` is on `PATH`. `lake: command not found` means that directory is not on `PATH` yet.

The first command downloads the toolchain named in `lean/lean-toolchain` (Lean 4.37.0):

```bash
cd lean
lake update
lake build
```

Check a self-contained example from that same directory. A successful check prints nothing:

```bash
lake env lean ../examples/statechart/Turnstile.lean
lake env lean ../examples/statechart/Counter.lean
```

Details, including what a `theorem ... := rfl` establishes, are in [Checking examples](docs/checking-examples.md).

## API Reference

### Generator

```typescript
import { generateDomainDSL, generateLeanTypes } from 'webgme-lean';

const dsl = generateDomainDSL(metamodel);
const leanCode = generateLeanTypes(dsl);
```

### Parser

```typescript
import { parseConstraint } from 'webgme-lean';

const ast = parseConstraint('forall s in State: s.name != ""');
```

### Translator

```typescript
import { translateConstraintSet } from 'webgme-lean';

const leanCode = translateConstraintSet(constraintSet, domainDSL);
```

## Documentation

- **[Constraint Tutorial](docs/constraint-tutorial.md)** — Complete guide to writing constraints with examples
- **[Lean encoding](docs/lean-encoding.md)** — How a WebGME metamodel becomes the generated Lean program, including containment
- **[Rules about behavior](docs/always.md)** — `always`: what stays true while the modeled system runs, proved from equations without a simulation
- **[Checking examples](docs/checking-examples.md)** — How to run the `.lean` examples with Lean 4.37.0
- **[Incremental checking](docs/incremental-checking.md)** — Reuse Domain.olean when META/constraint defs are fixed
- **[Datalog incrementality](docs/datalog-incrementality.md)** — Edit-time deltas via DDlog/FORMULA; Lean stays a typed prover, not a fact store
- **[DSL Reference](#constraint-language)** — Quick reference for the constraint language

## AI-Powered Constraint Authoring

webgme-lean now includes AI-powered features for natural language constraint authoring and explanation.

### Natural Language to Constraint Translation

Write constraints in plain English and get valid DSL code:

```typescript
import { NLConstraintTranslator } from 'webgme-lean';

const translator = new NLConstraintTranslator({
  domainDSL: myDomainDSL,
  llmProvider: myLLMProvider  // Optional: for advanced translation
});

// Template-based translation (no LLM required)
const result = translator.generateTemplate('Every state must have a unique name');
// Returns: constraint UniqueStateName [error]
//          forall s1 in State:
//            forall s2 in State where s1.name == s2.name:
//              s1 == s2

// LLM-based translation (requires LLM provider)
const advancedResult = await translator.translate(
  'All transitions from final states should be forbidden'
);
```

### Constraint Explanation

Get natural language explanations of existing constraints:

```typescript
import { ConstraintExplainer } from 'webgme-lean';

const explainer = new ConstraintExplainer({
  domainDSL: myDomainDSL
});

const explanation = await explainer.explainConstraintBlock(`
constraint SingleInitialState [error]
forall s1 in State where s1.isInitial == true:
  forall s2 in State where s2.isInitial == true:
    s1 == s2
`);

// Returns:
// {
//   summary: "Every state must have a unique name",
//   explanation: "No two states can share the same name attribute",
//   severity: "error",
//   examples: { valid: [...], invalid: [...] }
// }
```

### MCP Server for gmebot Integration

With the `leanllm` router mounted, a bot reaches the constraint tools of a project at

```
POST /leanllm/mcp/<owner>+<project>?branch=master[&scope=Concept]      (MCP JSON-RPC)
```

The metamodel, the scope and the existing constraints are read from that project with the caller's access
rights. Nothing is saved.

| Tool | What it does |
| --- | --- |
| `validate_constraint` | Compiles the constraint with Lean |
| `translate_constraint` | Drafts a constraint from a description, compiling every draft |
| `generate_constraint_template` | The same from fixed patterns, without a language model |
| `explain_constraint`, `get_domain_info`, `get_constraint_syntax` | Read-only help |

**A draft is valid only when the Lean compiler accepted it** (`"compiledByLean": true`). The server runs the
compiler; whether the bot remembers to do so does not matter. When Lean refuses a draft, its message goes back
to the language model, at most twice. When Lean is missing or does not finish, the answer says so and is not
"valid". The first rule for a metamodel takes longest, because its types are compiled (about 20 s for ALC's 497
concepts); later ones take well under a second. The compiled types are kept in `lean/.lake/build/drafts`.

**Lean proves what a rule says, not that it says what was asked.** When the bot passes the user's words as
`description`, other models are asked whether the rule says that, and the answer lists their doubts. A doubt is a
warning to show to the user, never a verdict.

`ConstraintMCPServer` and `createMCPHandler` can be used without WebGME too. Pass `compile` (see
`src/common/leanDraft.js`); without it the tools check only the grammar and say so.

### WebGME REST Router

For HTTP-based integration, use the constraint router:

```typescript
import { createConstraintRouter } from 'webgme-lean';

const router = createConstraintRouter({
  metamodel: myMetamodel,
  basePath: '/api/constraints'
});

// Available endpoints:
// POST /api/constraints/translate  - NL → DSL
// POST /api/constraints/explain    - DSL → NL
// POST /api/constraints/validate   - Validation
// GET  /api/constraints/domain     - Type info
// GET  /api/constraints/syntax     - Reference
// POST /api/constraints/mcp        - MCP JSON-RPC

// Mount in Express
app.use(router.middleware());

// Or get WebGME router config
const webgmeConfig = router.webgmeRouterConfig();
```

### Constraint Manager popups

The Constraint Manager toolbar holds the scope, the editor actions, and validation.

**Scope** lists ROOT and the concepts in the META. ROOT is the default and means the constraints apply across the whole project. Choosing one stores it in the constraints registry immediately and rewrites the first line, `constraintset … for …`. That line is always present and cannot be edited in the text.

**Cheat sheet** opens a panel on the right side of the window. It stays open while you edit, and its examples use the concepts of the current project.

**Explain** reads the constraint at the cursor and shows a sentence. The button stays disabled until the cursor is inside a constraint. That call does not use a model.

**Describe** opens a dialog. The description is sent to `POST /leanllm/translate`, which calls an OpenAI-compatible chat endpoint and can insert the constraint it returns. Every draft is compiled with Lean, and one that Lean refuses is sent back to the model with the reason, at most twice. With an accepted draft the dialog shows what it means for every model, when its form is known ([docs/lean-encoding.md](docs/lean-encoding.md#for-every-model)). That sentence comes from the constraint, not from the model. After the draft is shown, the models listed as `checkers` are asked whether it says what you described, and their doubts appear as warnings (see [Cross-check](#cross-check)). Read the rule all the same, and try it on a model that should fail. The button stays disabled until `GET /leanllm/status` can reach the configured model.

**Validate** checks that the constraint text parses and that every concept, attribute, pointer, and set it names exists in the META.

**Check with Lean** runs the `CheckWithLean` plugin. For ROOT it checks the project root. For any other scope it asks for a direct instance of that concept, shown as `name (/folder/instance)`. The plugin writes `lean/Generated/Domain.lean` (types and META rules), `lean/Generated/Constraints.lean` (constraint defs) and `lean/Generated/Check.lean` (the instance and theorems). It rebuilds a module only when its text changed, then runs `lake env lean` on the check module. Editing constraints reuses `Domain.olean`; editing the model reuses both. Lean accepts the model when the check elaborates and each constraint theorem holds. See [Incremental checking](docs/incremental-checking.md). Both plugins are loaded when the WebGME server starts.

Point the endpoint at vLLM, llama.cpp, or Ollama in `config/config.default.js`:

```javascript
config.rest.components.leanllm.options = {
  llm: {
    backend: 'openai',
    baseUrl: 'http://127.0.0.1:8000/v1', // llama.cpp :8080, Ollama :11434
    model: 'served-model-name',
    apiKey: ''
  }
};
```

`baseUrl` is the `/v1` root. The router posts to `{baseUrl}/chat/completions`. `LLM_BACKEND`, `LLM_BASE_URL`, `LLM_MODEL`, and `LLM_API_KEY` override those fields when they are set. Those are the same names gmebot's router reads.

The server reads the metamodel from the open branch and tells the language model only about concepts that can
occur in the scope (220 of ALC's 497 for `Assurance`, about 19,000 tokens). The model needs a context that
large: choose a narrow scope, or set a larger one.

#### Cross-check

`checkers` in the same `llm` settings names the models to ask, for example `['qwen3-coder:30b', 'gemma4:31b']`
(or `LLM_CHECKERS`, comma-separated). Without it the drafting model checks itself. They are asked one after the
other, without the draft's name and comments, which repeat the request. `request` adds fields to every chat
request, such as `{reasoning_effort: 'none'}` to turn reasoning off in Ollama.

Write what the metamodel does not say as notes in the constraint set. They are given to the drafting model and
to the checkers, and are stored and versioned with the rules:

```
constraintset GsnSupport for Assurance
// Note: In SupportedBy, src is the element being supported and dst is what supports it.
```

## Roadmap

- [x] Interactive constraint editor with syntax highlighting
- [x] AI-powered natural language constraint authoring
- [x] MCP server for gmebot integration
- [x] REST API for constraint services
- [ ] Lean proof automation for common patterns
- [ ] Support for temporal constraints
- [ ] Model repair suggestions

## Contributing

Contributions are welcome! Please read our contributing guidelines and submit pull requests.

## License

MIT License - see LICENSE file for details.

## Acknowledgments

- [WebGME](https://webgme.org/) - Web-based Generic Modeling Environment
- [Lean 4](https://lean-lang.org/) - Theorem prover and programming language
- [Chevrotain](https://chevrotain.io/) - Parser building toolkit
