/**
 * The words for what a check found, per constraint. "Failed" alone does not say what is at fault:
 *
 *   holds       the model satisfies the rule
 *   broken      the model does not satisfy it; brokenBy names the elements
 *   not-shown   a rule with `always` whose theory does not settle this model; the rule may still be true
 *   invalid     the rule cannot be put into Lean, or Lean refuses it; nothing is said about the model
 *   no-verdict  Lean did not settle it; the model may be right or wrong
 *
 * Used by the CheckWithLean plugin, the Constraint Manager and the evidence page, so that all three say
 * the same. Works under Node, RequireJS, and as a plain script (window.leanVerdicts).
 */
(function (root, factory) {
    if (typeof module === 'object' && module && module.exports) {
        module.exports = factory();
    } else if (typeof define === 'function' && define.amd) {
        define([], factory);
    } else {
        root.leanVerdicts = factory();
    }
}(typeof self === 'undefined' ? this : self, function () {
    'use strict';

    var GENERATOR_ERROR = 'Tool error: Lean did not accept a theorem that was generated about this rule for every ' +
        'model. The result for this model stands.';

    /** What to call a verdict. */
    function label(item) {
        var count = (item.brokenBy || []).length;
        switch (item.verdict) {
        case 'holds': return item.always ? 'Always holds' : 'Holds';
        case 'not-shown': return 'Not shown';
        case 'broken': return count ? 'Broken at ' + count + (count === 1 ? ' element' : ' elements') : 'Broken';
        case 'invalid': return 'Not a valid rule';
        default: return 'No verdict';
        }
    }

    function withGeneral(items, general) {
        items.forEach(function (item) {
            var mine = (general || []).filter(function (theorem) { return theorem.constraint === item.name; });
            item.meanings = mine.filter(function (theorem) { return theorem.status === 'proved'; })
                .map(function (theorem) { return theorem.meaning; });
            item.toolError = mine.some(function (theorem) { return theorem.status !== 'proved'; }) ? GENERATOR_ERROR : '';
            item.label = label(item);
        });
        return items;
    }

    /**
     * One entry per constraint from an evidence record (theorems and general), in the order of the rules.
     * @returns {{name, verdict, label, rule, detail, brokenBy, meanings, toolError}[]}
     */
    function ofEvidence(evidence) {
        var verdicts = {proved: 'holds', failed: 'broken', 'not-shown': 'not-shown'};
        return withGeneral((evidence.theorems || []).filter(function (theorem) {
            return theorem.kind === 'constraint';
        }).map(function (theorem) {
            var verdict = verdicts[theorem.status] || 'no-verdict';
            return {
                name: theorem.name.replace(/_holds$/, ''),
                verdict: verdict,
                rule: theorem.statement || '',
                always: !!theorem.always,
                detail: verdict === 'not-shown' ? 'This does not say that the rule is broken. ' + theorem.message :
                    verdict === 'holds' && theorem.always ? 'Proved for every moment from the equations of the parts, without a simulation ' +
                        '(theory ' + theorem.always.theory + ').' :
                    verdict === 'no-verdict' ? theorem.message || evidence.error || 'Lean did not finish.' :
                    verdict === 'broken' && evidence.proofError && !theorem.refutedBy ?
                        'Lean computed this, but a proof of it was not kept.' : '',
                brokenBy: theorem.brokenBy || theorem.unshownAt || [],
                // Whether Lean accepted a proof of this verdict (Check.lean or Verdict.lean of the run record).
                proved: verdict === 'holds' || !!theorem.refutedBy
            };
        }), evidence.general);
    }

    /** The same when the rules could not be checked: errors maps the name of a faulty rule to what is wrong. */
    function ofInvalid(rules, errors) {
        return withGeneral(rules.map(function (rule) {
            return {
                name: rule.name,
                verdict: errors[rule.name] ? 'invalid' : 'no-verdict',
                rule: rule.lines.join(' '),
                detail: errors[rule.name] || 'Not checked, because another rule in the set is not valid.',
                brokenBy: []
            };
        }), []);
    }

    return {label: label, ofEvidence: ofEvidence, ofInvalid: ofInvalid};
}));
