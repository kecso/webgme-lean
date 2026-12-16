/** Whether a rule says what was asked for (src/nl/cross-check.ts). */
import { describe, it, expect } from 'vitest';
import { bareRule, crossCheck, domainNotes, readCrossCheck } from '../src/nl/cross-check';
import { generateDomainDSL } from '../src/generator/dsl-generator';

const node = (name: string, extra = {}) => ({
  name, isAbstract: false, baseType: null as string | null, mixins: [], attributes: [], pointers: [], sets: [], containments: [], ...extra
});
const domain = generateDomainDSL({
  name: 'D', rootType: 'Case',
  nodes: [node('Case'), node('Element'), node('Strategy', { baseType: 'Element' }), node('Unrelated'),
    node('SupportedBy', { pointers: [{ name: 'src', targetTypes: ['Element'], min: 1, max: 1 }] })]
} as any);
const DRAFT = `constraint StrategiesAreUsed [error]
// Every strategy is used to support something
forall s in descendants(Strategy): exists c in descendants(SupportedBy): c->src == s   // used`;

describe('cross-check of a draft', () => {
  it('hides the name and comments, which repeat the request', async () => {
    let prompt = '';
    const result = await crossCheck({
      description: 'Every strategy supports something.', constraint: DRAFT, domain,
      notes: ['src is the element being supported.'],
      complete: async text => { prompt = text; return 'REASON: The rule asks for support of the strategy.\n**ANSWER: DIFFERENT**'; }
    });
    expect(result).toEqual({ doubt: true, reason: 'The rule asks for support of the strategy.' });
    expect(prompt).not.toMatch(/StrategiesAreUsed|is used to support|\/\//);
    expect(prompt).toContain('- src is the element being supported.');
    // Only what the rule names, and what that inherits from.
    expect(prompt).toContain('Element:');
    expect(prompt).not.toContain('Unrelated');
  });

  it('keeps the rule itself', () => {
    expect(bareRule(DRAFT)).toBe('constraint Rule [error]\nforall s in descendants(Strategy): exists c in descendants(SupportedBy): c->src == s');
    expect(bareRule('constraint U [error]\nforall s in X: s.url != "http://x"')).toContain('"http://x"');
  });

  it('has no opinion without a clear answer', () => {
    expect(readCrossCheck('I am not sure.').doubt).toBeNull();
    expect(readCrossCheck('ANSWER: DIFFERENT? No.\nANSWER: SAME').doubt).toBe(false);
  });

  it('reads the notes from the constraint set', () => {
    expect(domainNotes('constraintset S for Case\n// Note: src is supported.\n// other\n  //note: A Ref stands for its target.\n'))
      .toEqual(['src is supported.', 'A Ref stands for its target.']);
  });
});
