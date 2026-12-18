/*eslint-env node, mocha*/
/**
 * A pointer with several target types whose target is a subtype of one of them (DesignBIP: a Connector's src may be a
 * Trigger, a subtype of ConnectorEnd). The model must name the declared type's case, not the subtype's.
 */

var assert = require('assert'),
    fs = require('fs'),
    os = require('os'),
    path = require('path'),
    spawnSync = require('child_process').spawnSync,
    leanFix = require('../../src/common/leanFix'),
    leanCheck = require('../../src/common/leanCheck');

var LEAN_DIR = path.join(__dirname, '../../lean');

function concept(name, extra) {
    return Object.assign({
        name: name, isAbstract: false, baseType: name === 'FCO' ? null : 'FCO', mixins: [],
        attributes: name === 'FCO' ? [{name: 'name', type: 'string'}] : [],
        pointers: [], sets: [], containments: []
    }, extra);
}

var NODES = [
    concept('FCO'), concept('End'), concept('Trigger', {baseType: 'End'}), concept('Hub'),
    concept('Link', {pointers: [{name: 'src', targetTypes: ['End', 'Hub'], min: 0, max: 1}]}),
    concept('Arch', {containments: ['End', 'Hub', 'Link'].map(function (name) {
        return {childType: name, min: 0, max: null};
    })})
];

function node(id, metaType, pointers) {
    return {id: id, name: id.slice(-1), metaType: metaType, attributes: {}, pointers: pointers || {}, sets: {}, children: []};
}

describe('a pointer to a subtype of one of several target types', function () {
    this.timeout(120000);

    it('gives a model Lean accepts, and the rule a verdict', function () {
        var dsl = leanFix.generateDomainDSL({name: 'Arch', rootType: 'Arch', nodes: NODES});
        var types = {};
        dsl.typeDefinitions.forEach(function (type) { types[type.name] = type; });
        var nodes = [node('/x/t', 'Trigger'), node('/x/h', 'Hub'), node('/x/l', 'Link', {src: '/x/t'})];
        var root = node('/x', 'Arch');
        root.children = nodes.map(function (child) { return child.id; });
        var program = leanCheck.buildProgram({
            domainSource: leanFix.generateLeanTypes(dsl), scopeType: 'Arch', types: types, rootId: '/x',
            nodes: [root].concat(nodes),
            text: 'constraintset T for Arch\nconstraint Linked [error]\nforall l in descendants(Link): l->src != null'
        });
        assert.strictEqual(program.ok, true, program.error);
        assert.ok(/\.cEnd \(\S+ : End\)/.test(program.modelModule), program.modelModule);
        var text = [program.domainModule, program.constraintsModule, program.modelModule].join('\n')
            .replace(/^import (?!WebGMELean).*$/gm, '');
        var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'subtype-'));
        var file = path.join(dir, 'Model.lean');
        fs.writeFileSync(file, text + '\nopen ' + program.namespace + ' in\n#eval decide (Linked checkedModel)\n');
        var run = spawnSync('lake', ['env', 'lean', file], {cwd: LEAN_DIR, encoding: 'utf8'});
        fs.rmSync(dir, {recursive: true});
        assert.ok(!/error/.test(run.stdout + run.stderr) && /true/.test(run.stdout), run.stdout + run.stderr);
    });
});
