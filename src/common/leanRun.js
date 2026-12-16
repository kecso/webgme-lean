/**
 * Runs Lean: where its project is, one command with a time limit, and one check at a time.
 * Used by the CheckWithLean plugin (RequireJS) and by leanDraft.js (Node).
 */
(function (root, factory) {
    if (typeof module === 'object' && module && module.exports) {
        module.exports = factory(require('crypto'), require('fs'), require('path'), require('child_process'));
    } else if (typeof define === 'function' && define.amd) {
        define(['crypto', 'fs', 'path', 'child_process'], factory);
    }
}(this, function (crypto, fs, path, childProcess) {
    'use strict';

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

    function runCommand(args, cwd, timeoutMs, env) {
        return new Promise(function (resolve) {
            var proc;
            var stdout = '';
            var stderr = '';
            var timer;
            try {
                // A process group of its own, so that the time limit also stops the lean that lake starts.
                proc = childProcess.spawn(args[0], args.slice(1), {cwd: cwd, detached: true,
                    env: Object.assign({}, process.env, env)});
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

    return {
        leanDirectory: leanDirectory,
        runCommand: runCommand,
        sha256: sha256,
        withLock: withLock
    };
}));
