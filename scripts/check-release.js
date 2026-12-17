/**
 * Is this folder ready to be released as the given tag?
 *
 *   node scripts/check-release.js v0.1.0
 *
 * The rules are in docs/releasing.md.
 */
'use strict';

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const tag = process.argv[2] || '';
const version = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8')).version;
const locked = JSON.parse(fs.readFileSync(path.join(root, 'package-lock.json'), 'utf8')).version;
const sections = fs.readFileSync(path.join(root, 'CHANGELOG.md'), 'utf8').split(/^## /m).slice(1);
const section = name => sections.find(text => text.startsWith('[' + name + ']'));
const entries = text => /^- /m.test(text || '');
const problems = [];

if (tag !== 'v' + version) {
    problems.push('The tag is "' + tag + '", but package.json says ' + version + ', so it should be v' + version + '.');
}
if (locked !== version) {
    problems.push('package-lock.json says ' + locked + '. Run npm install.');
}
if (!version.includes('-')) {        // The changes of a trial version stay under Unreleased.
    checkChangelog();
}

function checkChangelog() {
    if (!section(version)) {
        problems.push('CHANGELOG.md has no section for ' + version + '.');
    } else if (!/^\[[^\]]+\] - \d{4}-\d{2}-\d{2}\s*$/.test(section(version).split('\n')[0]) || !entries(section(version))) {
        problems.push('The changelog section needs a title like "## [' + version + '] - 2027-01-04" and at least one entry.');
    }
    if (entries(section('Unreleased'))) {
        problems.push('CHANGELOG.md still has entries under Unreleased. Move them to ' + version + '.');
    }
}

problems.forEach(problem => console.error(problem));
console.log(problems.length ? 'Not ready.' : 'Ready to release ' + version + '.');
process.exit(problems.length ? 1 : 0);
