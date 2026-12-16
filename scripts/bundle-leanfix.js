/**
 * Rebuilds src/common/leanFix.js from src/generator/leanFix.ts, and the server's nl-bundle.js. The bundle is committed so the
 * WebGME client and plugins can load it without a TypeScript step:
 *
 *   npm run bundle
 *
 * The wrapper works under RequireJS (`webgme-lean/leanFix`) and Node (`require('./leanFix')`).
 */
'use strict';

var path = require('path');
var fs = require('fs');
var esbuild = require('esbuild');

var root = path.join(__dirname, '..');
var out = path.join(root, 'src/common/leanFix.js');

var built = esbuild.buildSync({
    entryPoints: [path.join(root, 'src/generator/leanFix.ts')],
    bundle: true,
    format: 'iife',
    globalName: 'WebGMELeanFix',
    target: 'es2020',
    write: false
});

var body = built.outputFiles[0].text;
var text = '(function (root, factory) {\n' +
    '    if (typeof module === \'object\' && module && module.exports) {\n' +
    '        module.exports = factory();\n' +
    '    } else if (typeof define === \'function\' && define.amd) {\n' +
    '        define([], factory);\n' +
    '    }\n' +
    '}(this, function () {\n' +
    body +
    '\nreturn WebGMELeanFix;\n' +
    '}));\n';

fs.writeFileSync(out, text);
console.log('wrote ' + path.relative(root, out));

// The server side of Describe and Explain.
var nl = path.join(root, 'src/routers/leanllm/nl-bundle.js');
esbuild.buildSync({
    entryPoints: [path.join(root, 'src/routers/leanllm/nl-entry.ts')],
    bundle: true,
    platform: 'node',
    format: 'cjs',
    outfile: nl
});
console.log('wrote ' + path.relative(root, nl));
