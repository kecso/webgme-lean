/*eslint-env node, mocha*/
/** What the server tells about a drafted constraint before anyone accepts it (src/routers/leanllm). */

var assert = require('assert'),
    leanllm = require('../../src/routers/leanllm/leanllm'),
    leanDraft = require('../../src/common/leanDraft'),
    nl = require('../../src/routers/leanllm/nl-bundle');

function concept(name, extra) {
    return Object.assign({name: name, isAbstract: false, baseType: name === 'FCO' ? null : 'FCO', mixins: [],
        attributes: [], pointers: [], sets: [], containments: []}, extra);
}

var TYPES = [
    concept('FCO', {attributes: [{name: 'name', type: 'string'}]}),
    concept('Plant', {containments: [{childType: 'Area', min: 0, max: null}]}),
    concept('Area', {containments: [{childType: 'Tank', min: 0, max: null}, {childType: 'Alarm', min: 0, max: null}]}),
    concept('Tank', {attributes: [{name: 'Id', type: 'string'}]}),
    concept('Alarm', {pointers: [{name: 'tank', targetTypes: ['Tank'], min: 0, max: 1}]})
];
var SHALLOW = '```constraint\nconstraint Watched [error]\nforall t in Tank: exists a in Alarm: a->tank == t\n```';
var DEEP = '```constraint\nconstraint Watched [error]\nforall t in descendants(Tank): exists a in descendants(Alarm): a->tank == t\n```';

describe('drafting a constraint from a description', function () {
    it('sends back what Lean cannot state, and says what the accepted draft means', function () {
        var read = leanllm.leanReader(TYPES, 'Plant');
        var prompts = [];
        return nl.translateText({
            description: 'Every tank has an alarm.', rootType: 'Plant', types: TYPES,
            check: function (text) { var program = read(text); return program.ok ? [] : [program.error]; },
            complete: function (prompt) { prompts.push(prompt); return Promise.resolve(prompts.length === 1 ? SHALLOW : DEEP); }
        }).then(function (result) {
            assert.strictEqual(result.success, true);
            assert.ok(/descendants\(Tank\)/.test(result.constraint));
            assert.ok(/write descendants\(Tank\)/.test(prompts[1]), prompts[1]);
            assert.deepStrictEqual(read(result.constraint).general.map(function (item) { return item.name; }), ['Watched_without_Alarm']);
        });
    });

    it('compiles every draft with Lean and sends back what the compiler says', function () {
        this.timeout(120000);
        var compile = leanllm.compilerFor(TYPES, 'Plant');
        var prompts = [];
        var answers = ['t.Id > 3', 't.Id != ""'].map(function (body) {
            return '```constraint\nconstraint HasId [error]\nforall t in descendants(Tank): ' + body + '\n```';
        });
        return nl.translateText({
            description: 'Every tank has an Id.', rootType: 'Plant', types: TYPES,
            check: function (text) { return compile(text).then(function (report) { return report.errors; }); },
            complete: function (prompt) { prompts.push(prompt); return Promise.resolve(answers[prompts.length - 1]); }
        }).then(function (result) {
            assert.strictEqual(result.success, true);
            assert.ok(/wrong kind \(text, number/.test(prompts[1]), prompts[1]);
            assert.ok(/t.Id != ""/.test(result.constraint));
            return Promise.all([compile(result.constraint), compile(DEEP.replace(/```(constraint)?/g, ''))]);
        }).then(function (reports) {
            assert.deepStrictEqual(reports.map(function (report) { return report.status; }), ['compiled', 'compiled']);
            assert.ok(/taking away one Alarm/.test(reports[1].meanings[0]));
        });
    });

    it('never calls a draft compiled when Lean did not compile it', function () {
        var read = leanllm.leanReader(TYPES, 'Plant');
        var rule = DEEP.replace(/```(constraint)?/g, '');
        return Promise.all([
            leanDraft.compileDraft(read, rule, {leanDir: '/nowhere'}),
            leanllm.compilerFor(TYPES, 'Nothing')(rule)
        ]).then(function (reports) {
            assert.deepStrictEqual(reports.map(function (report) { return report.status; }), ['unavailable', 'unavailable']);
        });
    });

    it('gives the bot a verdict only from the compiler', function () {
        this.timeout(120000);
        var bot = nl.createMCPHandler({
            metamodel: {name: 'Draft', rootType: 'Plant', nodes: TYPES}, rootType: 'Plant', compile: leanllm.compilerFor(TYPES, 'Plant')
        });
        function ask(body) {
            return bot.handleRequest({jsonrpc: '2.0', id: 1, method: 'tools/call', params: {
                name: 'validate_constraint', arguments: {constraint: 'constraint C [error]\nforall t in descendants(Tank): ' + body}
            }}).then(function (answer) { return JSON.parse(answer.result.content[0].text); });
        }
        return Promise.all([ask('t.Id != ""'), ask('t.Id > 3'), ask('t->nothing != null')]).then(function (answers) {
            assert.deepStrictEqual(answers.map(function (item) { return [item.valid, item.compiledByLean]; }),
                [[true, true], [false, false], [false, false]]);
            assert.ok(/no pointer "nothing"/.test(answers[2].errors[0]));
        });
    });

    it('accepts attributes whose name starts with a capital', function () {
        return nl.translateText({
            description: 'Every tank has an Id.', rootType: 'Plant', types: TYPES,
            complete: function () { return Promise.resolve('```constraint\nconstraint HasId [error]\nforall t in descendants(Tank): t.Id != ""\n```'); }
        }).then(function (result) { assert.strictEqual(result.success, true, JSON.stringify(result)); });
    });

    it('takes the scope from the constraint set in the editor', function () {
        assert.strictEqual(leanllm.scopeOf('constraintset S for Area\n', TYPES, 'Plant'), 'Area');
        assert.strictEqual(leanllm.scopeOf('constraintset S for Nothing\n', TYPES, 'Plant'), 'Plant');
    });

    it('tells the language model only about concepts that can occur in the scope', function () {
        var types = TYPES.concat([concept('SmallTank', {baseType: 'Tank'}), concept('Office')]);
        function names(scope) { return leanllm.typesInScope(types, scope).map(function (type) { return type.name; }); }
        assert.deepStrictEqual(names('Plant'), ['FCO', 'Plant', 'Area', 'Tank', 'Alarm', 'SmallTank']);
        assert.deepStrictEqual(names('Tank'), ['FCO', 'Tank']);
        assert.strictEqual(names('Nothing').length, types.length);
    });

    it('compiles true in a metamodel that has a concept named True', function () {
        this.timeout(120000);
        return leanllm.compilerFor(TYPES.concat([concept('True'), concept('False')]), 'Plant')(
            'constraint Watched [error]\nforall t in descendants(Tank): exists a in descendants(Alarm) where a->tank == t: true'
        ).then(function (report) { assert.strictEqual(report.status, 'compiled', report.errors.join()); });
    });
});
