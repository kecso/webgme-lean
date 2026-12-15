# Evidence store

Keeps, for every commit, which theorems Lean proved about the model in that commit. It is a separate
service that WebGME notifies through a webhook. It is not an add-on, so it has its own process, its
own database and its own page, and nothing in the model changes.

```text
WebGME ── COMMIT webhook ──▶ evidence service ── looks up the input hash ──▶ MongoDB
   ▲                               │
   └── CheckWithLean on that commit ┘   only when the input is new
```

## What happens on a commit

1. WebGME posts the commit's hash to `/webhook`. Only the hash is used; everything that is recorded is
   read back from WebGME.
2. CheckWithLean runs with `generateOnly` and returns the **input hash**: SHA-256 over the three
   generated Lean modules and the Lean version.
3. If a result for that hash is stored, the commit points to it. Otherwise CheckWithLean runs Lean,
   and the new result is stored.

One check runs at a time. A commit that is still waiting when a newer one arrives is marked as
skipped; the page has a button to check it anyway.

## What is stored

| Collection | One document per | Holds |
| --- | --- | --- |
| `proofs` | input hash | Every theorem with its result, the Lean version, the time taken, the first commit, and the id of the run record (all Lean files) in WebGME's blob storage |
| `evidence` | commit and check | Status, the model's root hash, the input hash, and whether an earlier result was reused |

The run record contains the same data as `evidence.json`, so it can be read without the database.

A theorem is `proved` only if Lean finished and no generated definition is broken. A run that was
stopped, or whose record is about another commit or input, is shown as an error and is not stored.

## Using it

An app needs MongoDB for WebGME's projects **and** users (`gmeauth.js`, not `memorygmeauth.js`), because
WebGME looks up webhook addresses there. nfm2027-bluerov is the example:

- `config/config.evidence.js`: the webhook, the page at `/evidence`, the *Evidence* visualizer;
- `config/evidence.json`: addresses, and which constraint file is checked on which node;
- `evidence.js`: starts the service.

New projects get the webhook when they are created. For an existing project, add it with
`PUT /api/projects/<owner>/<name>/hooks/evidence`.

A node that has a `validVisualizers` list shows the *Evidence* tab only if `LeanEvidence` is on it.

## Limits

- The service has no login and listens on 127.0.0.1 only. Others reach it through WebGME's
  `/evidence`, which uses WebGME's login and does not pass the webhook on.
- It calls WebGME without a token, so it works only when authentication is off.
- WebGME sends each webhook once. After a restart the service checks the newest commit and what was
  unfinished; commits in between show "No evidence".
- Results are only as trustworthy as the database: nothing is signed. To recheck one, run Lean on the
  files in its run record.
- The path from the model to the Lean files is trusted, as for every check here.
