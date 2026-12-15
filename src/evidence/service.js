'use strict';

const path = require('path');
const express = require('express');

const COMMIT_HASH = /^#[0-9a-f]{40}$/;

/**
 * The evidence service: WebGME posts each commit to /webhook, the service finds or makes the proof
 * for it, and the page at / shows which commit has which evidence. See docs/evidence-store.md.
 *
 * @param {object} options
 * @param {object} options.store - from store.js
 * @param {object} options.webgme - from webgme.js
 * @param {object[]} options.checks - {id, title, projectId, node, scope, text}
 * @param {string} [options.webgmeUrl] - WebGME's address for links when the page is opened directly
 * @param {function} [options.log]
 */
function createService(options) {
    const {store, webgme, checks} = options;
    const log = options.log || (() => {});
    const queue = [];
    let working = null;
    let stopped = false;

    const checksOf = projectId => checks.filter(check => check.projectId === projectId);

    // `requested` marks a check somebody asked for: it runs even when newer commits are waiting.
    async function enqueue(projectId, commitHash, check, requested) {
        const same = job => job.projectId === projectId && job.commitHash === commitHash && job.check === check;
        if (queue.some(same)) {
            return;
        }
        const job = {projectId, commitHash, check, requested};
        queue.push(job);
        await store.setEvidence(projectId, commitHash, check.id, {
            status: 'queued', queuedAt: new Date(), inputHash: null, reused: false, error: ''
        });
        work();
    }

    async function runJob(job) {
        const {projectId, commitHash, check} = job;
        const record = fields => store.setEvidence(projectId, commitHash, check.id, fields);
        const newer = queue.some(other => other.projectId === projectId && other.check === check && !other.requested);
        if (newer && !job.requested) {
            await record({status: 'superseded'});
            return;
        }
        await record({status: 'checking'});
        try {
            const commit = await webgme.commit(projectId, commitHash);
            const inputHash = await webgme.inputHash(projectId, commitHash, check);
            let proof = await store.proof(inputHash);
            const reused = !!proof;
            if (!proof) {
                const run = await webgme.check(projectId, commitHash, check);
                if (run.evidence.status === 'error') {
                    throw new Error(run.evidence.error);
                }
                if (run.evidence.commitHash !== commitHash || run.evidence.inputHash !== inputHash) {
                    throw new Error('The run record is about another model version; the result was not stored.');
                }
                proof = Object.assign({_id: inputHash, artifact: run.artifact, checkId: check.id, text: check.text},
                    run.evidence);
                await store.saveProof(proof);
            }
            await record({
                status: proof.status, inputHash, reused, rootHash: commit.root, finishedAt: new Date()
            });
            log(check.id + ' ' + commitHash.slice(0, 8) + ' ' + proof.status + (reused ? ' (reused)' : ''));
        } catch (err) {
            await record({status: 'error', error: err.message, finishedAt: new Date()});
            log(check.id + ' ' + commitHash.slice(0, 8) + ' error: ' + err.message);
        }
    }

    // One job at a time: Lean uses the whole machine for a large model anyway.
    function work() {
        if (working || stopped) {
            return;
        }
        working = (async () => {
            while (queue.length && !stopped) {
                const job = queue.shift();
                try {
                    await runJob(job);
                } catch (err) {
                    log('store error: ' + err.message);
                }
            }
        })().finally(() => {
            working = null;
        });
    }

    // Webhooks are sent once and not repeated, so look for what was missed while not running.
    async function catchUp() {
        for (const row of await store.unfinished()) {
            const check = checks.find(item => item.id === row.checkId && item.projectId === row.projectId);
            if (check) {
                await enqueue(row.projectId, row.commitHash, check, false);
            }
        }
        for (const projectId of new Set(checks.map(check => check.projectId))) {
            let commits = [];
            try {
                commits = await webgme.commits(projectId, 1);
            } catch (err) {
                log('no commits read for ' + projectId + ': ' + err.message);
            }
            for (const commit of commits) {
                for (const check of checksOf(projectId)) {
                    if (!await store.one(projectId, commit._id, check.id)) {
                        await enqueue(projectId, commit._id, check, false);
                    }
                }
            }
        }
    }

    const app = express();
    const handle = action => (req, res, next) => action(req, res).catch(next);
    app.disable('x-powered-by');
    app.use(express.json({limit: '1mb'}));

    app.post('/webhook', handle(async (req, res) => {
        const {event, projectId, data} = req.body || {};
        const commitHash = data && data.commitHash;
        if (event !== 'COMMIT' || typeof projectId !== 'string' || !COMMIT_HASH.test(commitHash)) {
            res.sendStatus(204);
            return;
        }
        for (const check of checksOf(projectId)) {
            await enqueue(projectId, commitHash, check, false);
        }
        res.sendStatus(202);
    }));

    app.get('/api/projects', (req, res) => {
        const projects = {};
        checks.forEach(check => {
            (projects[check.projectId] = projects[check.projectId] || []).push(
                {id: check.id, title: check.title, node: check.node, scope: check.scope, text: check.text});
        });
        res.json({projects: projects, webgmeUrl: options.webgmeUrl || ''});
    });

    app.get('/api/commits', handle(async (req, res) => {
        const projectId = String(req.query.project || '');
        if (!checksOf(projectId).length) {
            res.status(404).json({error: 'No checks are set up for this project.'});
            return;
        }
        const byCommit = {};
        (await store.evidence(projectId)).forEach(row => {
            (byCommit[row.commitHash] = byCommit[row.commitHash] || {})[row.checkId] = {
                status: row.status, inputHash: row.inputHash, reused: row.reused, error: row.error
            };
        });
        res.json((await webgme.commits(projectId, 100)).map(commit => ({
            hash: commit._id, root: commit.root, parents: commit.parents, updater: commit.updater,
            time: commit.time, message: commit.message, evidence: byCommit[commit._id] || {}
        })));
    }));

    app.get('/api/proofs/:hash', handle(async (req, res) => {
        const proof = await store.proof(req.params.hash);
        if (!proof) {
            res.status(404).json({error: 'No such proof.'});
            return;
        }
        proof.commits = (await store.commitsWithProof(proof._id)).map(row => row.commitHash);
        res.json(proof);
    }));

    app.post('/api/check', handle(async (req, res) => {
        const {projectId, commitHash, checkId} = req.body || {};
        const check = checksOf(projectId).find(item => item.id === checkId);
        if (!check || !COMMIT_HASH.test(commitHash)) {
            res.status(400).json({error: 'Unknown project, commit or check.'});
            return;
        }
        await enqueue(projectId, commitHash, check, true);
        res.sendStatus(202);
    }));

    app.use(express.static(path.join(__dirname, 'public')));

    app.use((err, req, res, next) => {  // eslint-disable-line no-unused-vars
        log(req.path + ': ' + err.message);
        res.status(err.status || 502).json({error: err.message});
    });

    return {
        app,
        catchUp,
        // Resolves when nothing is queued.
        idle: async () => {
            while (working) {
                await working;
            }
        },
        stop: async () => {
            stopped = true;
            await working;
        }
    };
}

module.exports = {createService: createService};
