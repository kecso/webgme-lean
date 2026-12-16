/*globals define*/
/*eslint-env node, browser*/

/**
 * Generates Lean modules for a model instance and runs them with the
 * toolchain in the lean/ directory. Domain types and constraint defs are
 * written to Generated/Domain.lean and rebuilt only when that text changes,
 * so repeated checks of different instances reuse the compiled domain.
 */

define([
    'plugin/PluginBase',
    'text!./metadata.json',
    'webgme-lean/constraintCheck',
    'webgme-lean/metaLanguage',
    'webgme-lean/leanFix',
    'webgme-lean/leanCheck',
    'crypto',
    'fs',
    'path',
    'child_process'
], function (
    PluginBase,
    pluginMetadata,
    constraintCheck,
    metaLanguage,
    leanFix,
    leanCheck,
    crypto,
    fs,
    path,
    childProcess
) {
    'use strict';

    pluginMetadata = JSON.parse(pluginMetadata);

    function CheckWithLean() {
        PluginBase.call(this);
        this.pluginMetadata = pluginMetadata;
    }

    CheckWithLean.metadata = pluginMetadata;

    CheckWithLean.prototype = Object.create(PluginBase.prototype);
    CheckWithLean.prototype.constructor = CheckWithLean;

    // The concept keys (docs/naming.md) of a node's type, its bases and mixins, nearest first.
    function typeNamesOf(core, node, keys) {
        var names = [];
        var seen = {};
        var queue = [];
        var meta = core.getMetaType(node);
        if (meta) {
            queue.push(meta);
        }
        while (queue.length) {
            var current = queue.shift();
            var path = current && core.getPath(current);
            var name;
            if (!current || seen[path]) {
                continue;
            }
            seen[path] = true;
            name = keys[path];
            if (name) {
                names.push(name);
            }
            if (core.getBase(current)) {
                queue.push(core.getBase(current));
            }
            var mixins = core.getMixinNodes(current) || {};
            Object.keys(mixins).forEach(function (mixinPath) {
                if (mixins[mixinPath]) {
                    queue.push(mixins[mixinPath]);
                }
            });
        }
        return names;
    }

    function describeNode(core, node, keys) {
        var types = typeNamesOf(core, node, keys);
        var attributes = {};
        var pointers = {};
        var sets = {};
        core.getAttributeNames(node).forEach(function (name) {
            attributes[name] = core.getAttribute(node, name);
        });
        core.getPointerNames(node).forEach(function (name) {
            if (name === 'base') {
                return;
            }
            pointers[name] = core.getPointerPath(node, name);
        });
        core.getSetNames(node).forEach(function (name) {
            sets[name] = core.getMemberPaths(node, name) || [];
        });
        return {
            id: core.getPath(node),
            name: core.getAttribute(node, 'name') || '',
            metaType: types[0] || '',
            types: types,
            attributes: attributes,
            pointers: pointers,
            sets: sets,
            children: core.getChildrenPaths(node) || []
        };
    }

    function indexTypes(definitions) {
        var types = {};
        (definitions || []).forEach(function (type) {
            types[type.name] = type;
        });
        return types;
    }

    /**
     * The Lean project the generated file is checked in: WEBGME_LEAN_DIR, else the app's own
     * lean/, else the one shipped with webgme-lean when the app depends on it.
     */
    function leanDirectory() {
        var candidates = [
            process.env.WEBGME_LEAN_DIR,
            path.join(process.cwd(), 'lean'),
            path.join(process.cwd(), 'node_modules', 'webgme-lean', 'lean')
        ].filter(Boolean);
        var i;
        for (i = 0; i < candidates.length; i += 1) {
            if (fs.existsSync(path.join(candidates[i], 'lean-toolchain'))) {
                return candidates[i];
            }
        }
        return candidates[0];
    }

    function projectName(plugin) {
        var id = plugin.projectId || plugin.projectName || 'Domain';
        return String(id).split('+').pop() || 'Domain';
    }

    function runCommand(args, cwd, timeoutMs) {
        return new Promise(function (resolve) {
            var proc;
            var stdout = '';
            var stderr = '';
            var timer;
            try {
                // A process group of its own, so that the time limit also stops the lean that lake starts.
                proc = childProcess.spawn(args[0], args.slice(1), {cwd: cwd, detached: true});
            } catch (err) {
                resolve({code: 127, stdout: '', stderr: err.message || String(err), args: args});
                return;
            }
            timer = setTimeout(function () {
                try {
                    process.kill(-proc.pid, 'SIGKILL');
                } catch (err) {
                    proc.kill('SIGKILL');
                }
            }, timeoutMs || 120000);
            proc.stdout.on('data', function (chunk) {
                stdout += chunk.toString();
            });
            proc.stderr.on('data', function (chunk) {
                stderr += chunk.toString();
            });
            proc.on('error', function (err) {
                clearTimeout(timer);
                resolve({code: 127, stdout: stdout, stderr: err.message || String(err), args: args});
            });
            proc.on('close', function (code) {
                clearTimeout(timer);
                resolve({code: code, stdout: stdout, stderr: stderr, args: args});
            });
        });
    }

    function sha256(text) {
        return crypto.createHash('sha256').update(String(text || ''), 'utf8').digest('hex');
    }

    function writeIfChanged(filePath, contents) {
        var next = String(contents || '');
        var previous = null;
        try {
            previous = fs.readFileSync(filePath, 'utf8');
        } catch (err) {
            previous = null;
        }
        if (previous === next) {
            return false;
        }
        fs.mkdirSync(path.dirname(filePath), {recursive: true});
        fs.writeFileSync(filePath, next);
        return true;
    }

    /**
     * Write the three generated modules and check the model against them.
     *
     *   Generated/Domain.lean       types and META rules       (changes with the META)
     *   Generated/Constraints.lean  constraint defs            (changes with the constraint text)
     *   Generated/Check.lean        the model and its theorems (changes every run)
     *
     * Each module is rewritten only when its text changes, so Lake reuses Domain.olean while
     * constraints are edited, and both .olean files while only the model changes.
     */
    function runIncrementalCheck(program, leanDir) {
        var generatedDir = path.join(leanDir, 'Generated');
        var domainPath = path.join(generatedDir, 'Domain.lean');
        var constraintsPath = path.join(generatedDir, 'Constraints.lean');
        var checkPath = path.join(generatedDir, 'Check.lean');
        var hashPath = path.join(generatedDir, 'modules.hash');
        var hashes = {
            domain: sha256(program.domainModule),
            constraints: sha256(program.constraintsModule)
        };
        var stored = {};
        var domainChanged;
        var constraintsChanged;
        try {
            stored = JSON.parse(fs.readFileSync(hashPath, 'utf8'));
        } catch (err) {
            stored = {};
        }
        domainChanged = writeIfChanged(domainPath, program.domainModule) || stored.domain !== hashes.domain;
        constraintsChanged = writeIfChanged(constraintsPath, program.constraintsModule) ||
            stored.constraints !== hashes.constraints;
        writeIfChanged(checkPath, program.modelModule);

        function result(code, stdout, stderr, command) {
            return {
                code: code,
                stdout: stdout || '',
                stderr: stderr || '',
                command: command,
                domainRebuilt: domainChanged,
                constraintsRebuilt: domainChanged || constraintsChanged,
                checkPath: checkPath,
                domainPath: domainPath,
                constraintsPath: constraintsPath
            };
        }

        function checkModel(build) {
            var prefix = build ? 'lake build Generated.Constraints && ' : '';
            return runCommand(['lake', 'env', 'lean', checkPath], leanDir).then(function (lean) {
                return Object.assign(result(lean.code,
                    ((build && build.stdout) || '') + (lean.stdout || ''),
                    ((build && build.stderr) || '') + (lean.stderr || ''),
                    prefix + 'lake env lean ' + checkPath), {modelChecked: true});
            });
        }

        if (!domainChanged && !constraintsChanged) {
            return checkModel(null);
        }
        // Building Constraints builds Domain first, and Lake skips Domain when it is unchanged.
        return runCommand(['lake', 'build', 'Generated.Constraints'], leanDir).then(function (build) {
            if (build.code !== 0) {
                return result(build.code, build.stdout, build.stderr, 'lake build Generated.Constraints');
            }
            fs.writeFileSync(hashPath, JSON.stringify(hashes) + '\n');
            return checkModel(build);
        });
    }

    /**
     * Check the theorems that hold for every model. They depend on the constraints and the library, not
     * on the model, so Lean runs again only when one of those changed. They are no part of the verdict.
     */
    function runGeneral(program, leanDir) {
        var generatedDir = path.join(leanDir, 'Generated');
        var storedPath = path.join(generatedDir, 'general.json');
        var generalPath = path.join(generatedDir, 'General.lean');
        var key;
        var stored = null;
        if (!program.generalModule) {
            return Promise.resolve([]);
        }
        key = sha256([program.domainModule, program.constraintsModule, program.generalModule].concat(
            ['lean-toolchain', 'WebGMELean/Coverage.lean', 'WebGMELean/Argument.lean'].map(function (file) {
                return fs.readFileSync(path.join(leanDir, file), 'utf8');
            })).join('\n'));
        try {
            stored = JSON.parse(fs.readFileSync(storedPath, 'utf8'));
        } catch (err) {
            stored = null;
        }
        if (stored && stored.key === key) {
            return Promise.resolve(stored.results);
        }
        writeIfChanged(generalPath, program.generalModule);
        return runCommand(['lake', 'build', 'WebGMELean.Coverage', 'WebGMELean.Argument'], leanDir).then(function () {
            return runCommand(['lake', 'env', 'lean', generalPath], leanDir);
        }).then(function (lean) {
            var results = leanCheck.generalResults(program, lean.stdout);
            // A time limit is not an answer to keep.
            if (lean.code === 0 || lean.code === 1) {
                fs.writeFileSync(storedPath, JSON.stringify({key: key, results: results}) + '\n');
            }
            return results;
        });
    }

    /**
     * Run one check at a time in a Lean project. The generated modules are shared files, so without
     * this a second check could replace them while Lean reads them, and a result would be recorded
     * for the wrong model.
     */
    function withLock(leanDir, task) {
        var lockPath = path.join(leanDir, 'Generated', '.lock');
        var deadline = Date.now() + 10 * 60 * 1000;

        function ownerIsGone() {
            try {
                process.kill(Number(fs.readFileSync(lockPath, 'utf8')), 0);
                return false;
            } catch (err) {
                return err.code === 'ESRCH';
            }
        }

        function acquire() {
            fs.mkdirSync(path.dirname(lockPath), {recursive: true});
            try {
                fs.writeFileSync(lockPath, String(process.pid), {flag: 'wx'});
                return Promise.resolve();
            } catch (err) {
                if (err.code !== 'EEXIST') {
                    return Promise.reject(err);
                }
            }
            if (ownerIsGone()) {
                fs.rmSync(lockPath, {force: true});
                return acquire();
            }
            if (Date.now() > deadline) {
                return Promise.reject(new Error('Another Lean check is still running (' + lockPath + ').'));
            }
            return new Promise(function (resolve) {
                setTimeout(resolve, 200);
            }).then(acquire);
        }

        return acquire().then(function () {
            return Promise.resolve().then(task).finally(function () {
                fs.rmSync(lockPath, {force: true});
            });
        });
    }

    /**
     * What a result depends on: the three generated modules, the library files they rest on and the
     * Lean version. The same key
     * means the same proof, whatever commit it was generated from.
     */
    function inputKey(program, leanDir) {
        var inputs = {
            domain: sha256(program.domainModule),
            constraints: sha256(program.constraintsModule),
            model: sha256(program.modelModule),
            library: sha256((program.library || []).map(function (file) {
                return fs.readFileSync(path.join(leanDir, file), 'utf8');
            }).join('\n')),
            toolchain: fs.readFileSync(path.join(leanDir, 'lean-toolchain'), 'utf8').trim()
        };
        return {
            hash: sha256([inputs.domain, inputs.constraints, inputs.model, inputs.library,
                inputs.toolchain].join('\n')),
            inputs: inputs
        };
    }

    function reuseNote(lean) {
        if (lean.domainRebuilt) {
            return 'Domain.lean and Constraints.lean were rebuilt; Check.lean was checked against them.';
        }
        if (lean.constraintsRebuilt) {
            return 'Domain.olean was reused; Constraints.lean was rebuilt; Check.lean was checked against it.';
        }
        return 'Domain.olean and Constraints.olean were reused; only Check.lean was elaborated.';
    }

    function leanLines(output) {
        return String(output || '').split(/\r?\n/).map(function (line) {
            return line.trim();
        }).filter(Boolean);
    }

    function llmSettings(gmeConfig) {
        var component = gmeConfig && gmeConfig.rest && gmeConfig.rest.components &&
            gmeConfig.rest.components.leanllm;
        var llm = (component && component.options && component.options.llm) || {};
        var baseUrl = String(process.env.LLM_BASE_URL || llm.baseUrl || '').trim();
        var model = String(process.env.LLM_MODEL || llm.model || '').trim();
        var apiKey = String(process.env.LLM_API_KEY || llm.apiKey || '').trim();
        return {
            configured: baseUrl !== '' && model !== '',
            baseUrl: baseUrl,
            model: model,
            apiKey: apiKey
        };
    }

    function modelSketch(nodes, rootId) {
        var byId = {};
        var lines = [];
        (nodes || []).forEach(function (node) {
            byId[node.id] = node;
        });
        (nodes || []).slice(0, 40).forEach(function (node) {
            var children = (node.children || []).map(function (id) {
                var child = byId[id];
                return child && child.name ? child.name : id;
            });
            lines.push((node.id === rootId ? 'model ' : '') +
                (node.name || node.metaType || node.id) + ' : ' + (node.metaType || '') +
                (children.length ? ' children ' + children.join(', ') : ''));
        });
        if ((nodes || []).length > 40) {
            lines.push('... ' + ((nodes || []).length - 40) + ' more nodes');
        }
        return lines.join('\n');
    }

    function resultText(diagnosis) {
        if (!diagnosis.ok) {
            return (diagnosis.failures || []).map(function (failure) {
                return failure.detail;
            }).join('\n');
        }
        return 'All checks passed.';
    }

    function summarizeResult(settings, diagnosis, text, nodes, rootId) {
        var headers;
        var controller;
        var timer;
        var prompt;
        if (!settings || !settings.configured) {
            return Promise.resolve('');
        }
        prompt = [
            'Model:',
            modelSketch(nodes, rootId),
            '',
            'Constraints:',
            text || '',
            '',
            diagnosis.ok ? 'Result: every checked constraint holds.' : 'Result: the check failed.',
            resultText(diagnosis)
        ];
        if (diagnosis.unchecked && diagnosis.unchecked.length) {
            prompt.push('Not checked, because the first failure stopped the run: ' + diagnosis.unchecked.join(', '));
        }
        headers = {'Content-Type': 'application/json'};
        if (settings.apiKey) {
            headers.Authorization = 'Bearer ' + settings.apiKey;
        }
        controller = new AbortController();
        timer = setTimeout(function () { controller.abort(); }, 45000);
        return Promise.resolve().then(function () {
            return fetch(settings.baseUrl.replace(/\/$/, '') + '/chat/completions', {
            method: 'POST',
            headers: headers,
            body: JSON.stringify({
                model: settings.model,
                temperature: 0,
                messages: [
                    {
                        role: 'system',
                        content: 'You explain a model check to the person who built the model. ' +
                            'Use plain sentences. Name the constraints that failed and say why. ' +
                            'Report only the failures in the result. Do not invent extra problems. ' +
                            'Do not mention Lean, theorems, or source code. At most four sentences.'
                    },
                    {role: 'user', content: prompt.join('\n')}
                ]
            }),
            signal: controller.signal
            });
        }).then(function (response) {
            return response.text().then(function (body) {
                var json;
                var content;
                if (!response.ok) {
                    throw new Error('The summary request failed (' + response.status + ').');
                }
                json = JSON.parse(body);
                content = json.choices && json.choices[0] && json.choices[0].message &&
                    json.choices[0].message.content;
                if (!content) {
                    throw new Error('The summary response was empty.');
                }
                return String(content).trim();
            });
        }).catch(function () {
            return null;
        }).finally(function () {
            clearTimeout(timer);
        });
    }

    function leanLog(info) {
        var lines = [
            'exit: ' + (info.code === undefined || info.code === null ? 'not run' : info.code)
        ];
        if (info.command) {
            lines.push('command: ' + info.command);
        }
        if (info.cwd) {
            lines.push('cwd: ' + info.cwd);
        }
        if (info.note) {
            lines.push(info.note);
        }
        lines.push('');
        lines.push('--- stdout ---');
        lines.push(info.stdout || '');
        lines.push('--- stderr ---');
        lines.push(info.stderr || '');
        return lines.join('\n');
    }

    function saveRunRecord(plugin, files) {
        var artifact = plugin.blobClient.createArtifact('lean-check');
        return artifact.addFiles(files).then(function () {
            return artifact.save();
        }).then(function (hash) {
            plugin.result.addArtifact(hash);
            plugin.logger.info('Saved Lean run record ' + hash);
            return hash;
        });
    }

    /**
     * Move to the commit named in the configuration. WebGME's REST call for running a plugin takes
     * a commitHash but runs on the head of the branch (webgme-engine 2.32, managerbase.js
     * loadContext reads context.commitHash where the REST route sets context.commit).
     */
    CheckWithLean.prototype._loadCommit = function (commitHash, callback) {
        var self = this;
        var nodePath = self.activeNode ? self.core.getPath(self.activeNode) : '';
        self.project.loadObject(commitHash, function (err, commit) {
            if (err) {
                callback(err);
                return;
            }
            self.core.loadRoot(commit.root, function (rootErr, rootNode) {
                if (rootErr) {
                    callback(rootErr);
                    return;
                }
                self.core.loadByPath(rootNode, nodePath, function (nodeErr, node) {
                    self.commitHash = commitHash;
                    self.rootNode = rootNode;
                    self.activeNode = node;
                    callback(nodeErr);
                });
            });
        });
    };

    CheckWithLean.prototype.main = function (callback) {
        var self = this;
        var commitHash = self.getCurrentConfig().commitHash;
        if (!commitHash || commitHash === self.commitHash) {
            self._check(callback);
            return;
        }
        self._loadCommit(commitHash, function (err) {
            if (err) {
                callback(err, self.result);
                return;
            }
            self._check(callback);
        });
    };

    CheckWithLean.prototype._check = function (callback) {
        var self = this;
        var config = self.getCurrentConfig();
        var stored = constraintCheck.readStored(self.core.getRegistry(self.rootNode, 'constraints'));
        var scope = config.scope || stored.scope || constraintCheck.DEFAULT_SCOPE;
        var text = constraintCheck.ensureHeader(config.text || stored.text, scope);
        var leanDir = leanDirectory();

        if (!self.activeNode) {
            callback(new Error('Choose a model to check with Lean.'), self.result);
            return;
        }

        self.core.loadSubTree(self.activeNode, function (err, subtree) {
            var metaIds = {};
            var described = [];
            var modelType;
            var language;
            var dsl;
            var program;
            var rootPath;
            var rootRecord;

            var keys = {};

            if (err) {
                callback(err, self.result);
                return;
            }
            try {
                language = metaLanguage.buildLanguage(self.core, self.rootNode);
            } catch (languageErr) {
                callback(languageErr, self.result);
                return;
            }
            Object.keys(language.concepts).forEach(function (metaPath) {
                keys[metaPath] = language.concepts[metaPath].key;
            });
            subtree.forEach(function (node) {
                if (self.core.isMetaNode(node)) {
                    metaIds[self.core.getPath(node)] = true;
                }
            });
            subtree.forEach(function (node) {
                var record;
                if (metaIds[self.core.getPath(node)]) {
                    return;
                }
                record = describeNode(self.core, node, keys);
                record.children = record.children.filter(function (id) {
                    return !metaIds[id];
                });
                described.push(record);
            });
            rootPath = self.core.getPath(self.activeNode);
            rootRecord = null;
            described.forEach(function (record) {
                if (record.id === rootPath) {
                    rootRecord = record;
                }
            });
            modelType = rootRecord && rootRecord.metaType;
            if (!modelType || modelType === 'FCO') {
                callback(new Error('Choose an instance of a concept Lean can check.'), self.result);
                return;
            }
            if (scope !== constraintCheck.DEFAULT_SCOPE && modelType !== scope) {
                callback(new Error('Choose a direct instance of ' + scope + '.'), self.result);
                return;
            }
            if (!fs.existsSync(path.join(leanDir, 'lean-toolchain'))) {
                callback(new Error('No Lean project found. Set WEBGME_LEAN_DIR, or run lake update in lean/.'), self.result);
                return;
            }

            try {
                dsl = leanFix.generateDomainDSL({
                    name: projectName(self),
                    rootType: modelType,
                    nodes: leanCheck.metamodelNodes(language)
                });
                program = leanCheck.buildProgram({
                    domainSource: leanFix.generateLeanTypes(dsl),
                    scopeType: modelType,
                    rootId: rootPath,
                    nodes: described,
                    text: text,
                    constraintsOnly: !!config.constraintsOnly,
                    types: indexTypes(dsl.typeDefinitions)
                });
            } catch (buildErr) {
                callback(buildErr, self.result);
                return;
            }
            function runFiles() {
                var files = {
                    'constraints.txt': text,
                    'model.json': JSON.stringify(described, null, 2)
                };
                if (program && program.domainModule) {
                    files['Domain.lean'] = program.domainModule;
                }
                if (program && program.constraintsModule) {
                    files['Constraints.lean'] = program.constraintsModule;
                }
                if (program && program.modelModule) {
                    files['Check.lean'] = program.modelModule;
                }
                if (program && program.generalModule) {
                    files['General.lean'] = program.generalModule;
                }
                (program && program.library || []).forEach(function (file) {
                    files[path.basename(file)] = fs.readFileSync(path.join(leanDir, file), 'utf8');
                });
                if (program && program.source) {
                    files['model.lean'] = program.source;
                }
                return files;
            }

            function publish(logText, report, evidence) {
                var files = runFiles();
                if (evidence) {
                    files['evidence.json'] = JSON.stringify(evidence, null, 2);
                }
                files['lean.log'] = logText;
                saveRunRecord(self, files).then(function () {
                    report();
                    self.result.setSuccess(true);
                    callback(null, self.result);
                }).catch(function (saveErr) {
                    self.logger.error('Could not save the Lean run record:', saveErr);
                    self.createMessage(
                        self.activeNode,
                        'The run record could not be saved: ' + (saveErr.message || saveErr),
                        'warning'
                    );
                    report();
                    self.result.setSuccess(true);
                    callback(null, self.result);
                });
            }

            if (config.generateOnly) {
                self.createMessage(self.activeNode,
                    program.ok ? 'Input hash: ' + inputKey(program, leanDir).hash : program.error,
                    program.ok ? 'info' : 'error');
                self.result.setSuccess(true);
                callback(null, self.result);
                return;
            }

            if (!program.ok) {
                publish(leanLog({note: program.error}), function () {
                    self.createMessage(self.activeNode, program.error, 'error');
                });
                return;
            }

            var startedAt = new Date();

            function evidenceOf(lean, output) {
                var key = inputKey(program, leanDir);
                var results = leanCheck.theoremResults({
                    source: program.modelModule,
                    log: output,
                    text: text,
                    nodes: described,
                    rootId: rootPath,
                    exitCode: lean.code,
                    // A null code means Lean was stopped by the time limit.
                    finished: lean.modelChecked && (lean.code === 0 || lean.code === 1)
                });
                return {
                    format: 1,
                    projectId: self.projectId,
                    commitHash: self.commitHash,
                    rootHash: self.core.getHash(self.rootNode),
                    // With constraintsOnly, fewer nodes are checked than the scope holds, and no META rules.
                    constraintsOnly: !!config.constraintsOnly,
                    nodesInScope: described.length,
                    nodesChecked: program.nodeCount,
                    nodePath: rootPath,
                    nodeName: rootRecord.name,
                    scope: modelType,
                    constraintSet: (/^\s*constraintset\s+(\S+)/m.exec(text) || [])[1] || '',
                    inputHash: key.hash,
                    inputs: key.inputs,
                    status: results.status,
                    error: results.error,
                    theorems: results.theorems,
                    general: lean.general,
                    startedAt: startedAt.toISOString(),
                    seconds: (Date.now() - startedAt.getTime()) / 1000
                };
            }

            withLock(leanDir, function () {
                startedAt = new Date();
                return runIncrementalCheck(program, leanDir).then(function (lean) {
                    // Without built constraints there is nothing to state the theorems about.
                    return (lean.modelChecked ? runGeneral(program, leanDir) : Promise.resolve([])).then(function (general) {
                        return Object.assign(lean, {general: general});
                    });
                });
            }).then(function (lean) {
                var output = (lean.stderr || '') + '\n' + (lean.stdout || '');
                var evidence = evidenceOf(lean, output);
                var diagnosis;
                // Diagnose against the model module: theorem lines and Lean errors live there.
                diagnosis = leanCheck.diagnoseRun({
                    source: program.modelModule,
                    log: output,
                    text: text,
                    nodes: described,
                    rootId: rootPath,
                    ok: lean.code === 0
                });
                function reportMessages(summary) {
                    if (lean.code === 127) {
                        self.createMessage(
                            self.activeNode,
                            leanLines(output)[0] || 'Lean is not available. Install elan, then run lake update in the lean directory.',
                            'error'
                        );
                        return;
                    }
                    if (summary) {
                        self.createMessage(self.activeNode, summary, lean.code === 0 ? 'info' : 'error');
                    } else if (lean.code === 0) {
                        self.createMessage(self.activeNode, resultText(diagnosis), 'info');
                    } else {
                        (diagnosis.failures || []).forEach(function (failure) {
                            self.createMessage(self.activeNode, failure.detail, 'error');
                        });
                    }
                    lean.general.forEach(function (item) {
                        self.createMessage(self.activeNode, item.status === 'proved'
                            ? item.constraint + ', for every model: ' + item.meaning
                            : 'Lean did not accept ' + item.name + ', a theorem generated for every model. This is a ' +
                                'generator error. The result for this model stands.',
                        item.status === 'proved' ? 'info' : 'warning');
                    });
                    self.logger.info('Lean exited ' + lean.code + ' (' +
                        (lean.domainRebuilt ? 'domain rebuilt' : lean.constraintsRebuilt
                            ? 'domain reused, constraints rebuilt' : 'domain and constraints reused') + ')');
                }
                var summaryPromise = lean.code === 0 || lean.code === 127
                    ? Promise.resolve('')
                    : summarizeResult(llmSettings(self.gmeConfig), diagnosis, text, described, rootPath);
                return summaryPromise.then(function (summary) {
                    publish(leanLog({
                        code: lean.code,
                        command: lean.command,
                        cwd: leanDir,
                        note: reuseNote(lean),
                        stdout: lean.stdout,
                        stderr: lean.stderr
                    }), function () {
                        reportMessages(summary);
                    }, evidence);
                });
            }).catch(function (runErr) {
                callback(runErr, self.result);
            });
        });
    };

    return CheckWithLean;
});
