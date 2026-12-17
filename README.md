# webgme-lean

**Write rules about the models of any WebGME language, and let [Lean 4](https://lean-lang.org/) prove whether they hold.**

A WebGME metamodel says which elements a model may contain and how they connect. Many rules do not fit in it: *every input gets a
signal*, *every safety claim ends in evidence*, *no two requirements share an id*. With webgme-lean you write such rules in the words
of your own language. Everything for Lean is generated from the metamodel, so there is nothing to program per language, and no need to
know Lean.

![Two rules checked on a radio receiver: one is broken at a named input, the other holds](docs/images/check-with-lean.png)

## How it works

```mermaid
flowchart LR
  text["A sentence in<br/>plain English"] -. "language model,<br/>optional" .-> rules

  subgraph project["WebGME project"]
    meta["Metamodel"]
    rules["Rules"]
    model["Model"]
  end

  subgraph server["WebGME server"]
    generate["CheckWithLean<br/>generates Lean code"]
    lean{{"Lean 4<br/>checks the proofs"}}
  end

  theory["Equations of the<br/>language, optional"] -.-> generate
  meta --> generate
  rules --> generate
  model --> generate
  generate --> lean
  lean --> results["Result per rule:<br/>holds, or broken and where"]
  lean --> record["Run record:<br/>all Lean files"]
  record -. "each commit,<br/>optional" .-> evidence[("Evidence<br/>store")]
```

1. **You write rules** in the *ConstraintManager* tab. It knows the names in your metamodel and completes them.
2. **The CheckWithLean plugin generates Lean code** from the metamodel, the rules and the model. Only what changed is compiled again
   ([incremental checking](docs/incremental-checking.md)).
3. **Lean checks the proofs.** A rule that holds is proved. For a broken one, the elements at fault are named, and that is proved
   too.
4. **For rules of four common shapes** there is a second theorem, about every model of the language: what the rule amounts to
   ([details](docs/lean-encoding.md#for-every-model)).

| Result | Meaning |
| --- | --- |
| Holds | Lean proved the rule for this model |
| Broken at *n* elements | The rule is false for this model, at these elements |
| Not a valid rule | The rule cannot be put into Lean; the message says why |
| No verdict | Lean did not settle it, for example because it ran out of time |
| Always holds, Not shown | For [rules about behavior](docs/always.md) |

**What you have to trust:** Lean's kernel, and the step from the WebGME model and rules to the Lean files. That step is tested, not
proved. Every run record has the Lean files, so you can read them and run Lean on them yourself.

### Optional parts

| Part | What it adds |
| --- | --- |
| [Drafting](docs/drafting.md) | A language model writes a first version of a rule from plain English. Lean compiles every draft |
| [Evidence for each commit](docs/evidence-store.md) | A service checks every commit and keeps the results |
| [Rules about behavior](docs/always.md) | `always abs(c.v) <= 5`: limits at every moment, proved from equations that an expert writes once per language |

## Try it

You need Node 22.12 or later and [elan](https://lean-lang.org/install/), which installs Lean. Open a new terminal after installing
elan, so that `lake` is found.

```bash
git clone https://github.com/webgme/webgme-lean.git
cd webgme-lean
npm install
npm start
```

1. Open http://localhost:8888 and create a project from the seed **SignalFlowSystem**, a radio receiver that comes with WebGME.
2. Open **FM Receiver** and choose **ConstraintManager** on the left.
3. Choose the scope **Compound** in the toolbar, and add these rules below the first line:

   ```
   constraint InputsFed [error]
   // Every input gets a signal.
   forall i in descendants(Input): exists f in descendants(Flow): f->dst == i

   constraint OutputsArrive [error]
   // Every output can be traced back to an input.
   forall o in descendants(Output): supported(o, Flow, Input)
   ```

4. Press the play button at the right end of the toolbar, choose **FM Receiver**, and press **Run Lean**.

The result is the picture above. The first check also downloads Lean, which takes a few minutes. Projects are kept in memory and are
gone when the server stops.

**To add it to your own WebGME server or studio**, see [Installing](docs/packaging.md).

## Writing rules

```
constraintset Signals for Compound

constraint InputsFed [error]
forall i in descendants(Input): exists f in descendants(Flow): f->dst == i
```

`for Compound` is the scope: the rules are about one `Compound` and what is in it. Choose a concept here. With `ROOT`, the default, the
check usually stops with an error, because the root of a project is rarely an instance of a concept.

| Form | Meaning |
| --- | --- |
| `forall x in T where c: r`, `exists x in T: r`, `one x in T: r` | For every, at least one, exactly one |
| `T`, `descendants(T)`, `descendants(T, x)` | The elements of concept `T` directly in the scope, at any depth, or below `x` |
| `x.attr`, `x->pointer`, `x[set]` | Attribute, pointer target, members of a set |
| `x.children`, `x.parent` | Containment |
| `and`, `or`, `not`, `implies`, `==`, `!=`, `<`, `<=`, `>`, `>=` | The usual operators |
| `count(...)`, `isEmpty(...)`, `unique(T, attr)` | Number of elements, none, no value twice |
| `supported(x, Connection, Evidence)` | All support of `x` ends in evidence, without circles |

Names with spaces or dots, and names that several concepts share, are written in `«…»`, such as `c.«Status Summary»`
([naming](docs/naming.md)). The [tutorial](docs/constraint-tutorial.md) has many examples.

The language also has `define`, `pointingTo`, `reachableVia`, `reachableBy`, `connected`, `all` and `any`. **The Lean check does not
accept these yet**: a rule that uses one is reported as not valid.

The rules are stored in the project, as the registry item `constraints` of its root, so they are versioned with the model.

## Where things are

| Path | What |
| --- | --- |
| `src/plugins/CheckWithLean` | The check, from model to result |
| `src/plugins/ValidateConstraints` | Checks only that the rules are well formed |
| `src/plugins/GenerateConstraintLanguage` | Writes the concepts of a metamodel to a JSON file |
| `src/visualizers/panels`, `src/visualizers/widgets` | The ConstraintManager and Evidence tabs |
| `src/common` | Reading the metamodel, parsing rules, generating Lean, running Lean, the words for results |
| `src/routers/leanllm`, `src/nl`, `src/mcp` | Drafting rules with a language model |
| `src/evidence`, `src/routers/evidence` | Evidence for each commit |
| `lean/WebGMELean` | The Lean library. `Coverage`, `Argument`, `Always` and `Network` are what generated files use |
| `examples/statechart` | Rules for the `StateChart` seed (with `define`, so not for the Lean check yet), and small Lean examples |

## Documentation

| For | Read |
| --- | --- |
| Writing rules | [Tutorial](docs/constraint-tutorial.md), [naming](docs/naming.md), [rules about behavior](docs/always.md), [drafting](docs/drafting.md) |
| Running a server | [Installing](docs/packaging.md), [evidence for each commit](docs/evidence-store.md), [changelog](CHANGELOG.md) |
| Understanding the proofs | [Lean encoding](docs/lean-encoding.md), [checking the examples](docs/checking-examples.md), [incremental checking](docs/incremental-checking.md) |
| Working on webgme-lean | [Releasing](docs/releasing.md), [an idea for checking model changes faster](docs/datalog-incrementality.md) |

## Development

```bash
npm test                 # needs Lean
npm run test:install     # installs the package into new servers and checks a sample there
```

Every push runs both on GitHub. Issues and pull requests are welcome.

## License

MIT, see [LICENSE](LICENSE). Parts of other projects in the package are listed in
[THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt).
