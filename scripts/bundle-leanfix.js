/**
 * Rebuilds src/common/leanFix.js from src/generator/leanFix.ts. The bundle is committed so the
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
