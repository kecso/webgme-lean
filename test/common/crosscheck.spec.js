/*eslint-env node, mocha*/
/** The second opinion on a draft, as the server gives it to Describe and to the bot. */

var assert = require('assert'),
    http = require('http'),
    express = require('express'),
    leanllm = require('../../src/routers/leanllm/leanllm'),
    nl = require('../../src/routers/leanllm/nl-bundle');

function listen(app) {
    return new Promise(function (resolve) {
        var server = http.createServer(app).listen(0, '127.0.0.1', function () { resolve(server); });
    });
}

describe('cross-check of a draft against the request', function () {
    var asked = [];
    var llm, web, base;

    before(async function () {
        var model = express();
        var quiet = {info: function () {}, error: function () {}};
        quiet.fork = function () { return quiet; };
        model.use(express.json());
        model.post('/v1/chat/completions', function (req, res) {
            asked.push(req.body);
            if (req.body.model === 'broken') {
                res.status(500).send('no');
                return;
            }
            res.json({choices: [{message: {content: 'REASON: The direction is reversed.\nANSWER: ' +
                (req.body.model === 'critic' ? 'DIFFERENT' : 'SAME')}}]});
        });
        llm = await listen(model);
        leanllm.initialize({logger: quiet, getUserId: function () { return 'guest'; }, gmeConfig: {rest: {components: {leanllm: {options: {
            llm: {baseUrl: 'http://127.0.0.1:' + llm.address().port + '/v1', model: 'author',
                checkers: ['critic', 'author', 'broken'], request: {reasoning_effort: 'none'}}
        }}}}}});
        web = await listen(express().use(express.json()).use('/leanllm', leanllm.router));
        base = 'http://127.0.0.1:' + web.address().port;
    });
    after(function () { llm.close(); web.close(); });

    it('reports each model, uses the notes, and survives one that fails', async function () {
        var response = await fetch(base + '/leanllm/crosscheck', {
            method: 'POST', headers: {'Content-Type': 'application/json'},
            body: JSON.stringify({
                description: 'Every tank has an alarm.', constraint: 'constraint Watched [error]\nforall t in descendants(Tank): true',
                existing: 'constraintset S for Plant\n// Note: An alarm watches its tank.\n', types: [{name: 'Tank'}]
            })
        });
        var body = await response.json();
        assert.deepStrictEqual(body.notes, ['An alarm watches its tank.']);
        assert.deepStrictEqual(body.checks.map(function (item) { return [item.model, item.doubt]; }),
            [['critic', true], ['author', false], ['broken', null]]);
        assert.strictEqual(body.checks[0].reason, 'The direction is reversed.');
        assert.strictEqual(asked[0].reasoning_effort, 'none');
        assert.ok(/An alarm watches its tank/.test(asked[0].messages[1].content));
    });

    it('tells the bot about doubts without calling the rule invalid', async function () {
        var bot = nl.createMCPHandler({
            metamodel: {name: 'D', rootType: 'Plant', nodes: [{name: 'Tank', isAbstract: false, baseType: null, mixins: [],
                attributes: [{name: 'Id', type: 'string'}], pointers: [], sets: [], containments: []}]},
            compile: async function () { return {status: 'compiled', errors: [], note: '', meanings: []}; },
            crossCheck: async function () { return [{model: 'critic', doubt: true, reason: 'Other end.'}, {model: 'b', doubt: false, reason: ''}]; }
        });
        var ask = async function (args) {
            return JSON.parse((await bot.handleRequest({jsonrpc: '2.0', id: 1, method: 'tools/call',
                params: {name: 'validate_constraint', arguments: args}})).result.content[0].text);
        };
        var rule = 'constraint C [error]\nforall t in descendants(Tank): t.Id != ""';
        var answer = await ask({constraint: rule, description: 'Every tank has an Id.'});
        assert.strictEqual(answer.valid, true);
        assert.strictEqual(answer.crossCheck, 'DOUBTED');
        assert.deepStrictEqual(answer.doubts, ['critic: Other end.']);
        assert.strictEqual((await ask({constraint: rule})).crossCheck, undefined);
    });
});
