/*eslint-env node, mocha*/
/** What the server tells about a drafted constraint before anyone accepts it (src/routers/leanllm). */

var assert = require('assert'),
    leanllm = require('../../src/routers/leanllm/leanllm'),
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
});
