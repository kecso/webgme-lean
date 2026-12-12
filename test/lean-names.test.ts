import { describe, expect, it } from 'vitest';
import {
  LeanNameError,
  assertUserName,
  conceptKeys,
  ctorIdent,
  derivedIdent,
  leanAtom,
  parentProjection
} from '../src/generator/lean-names';

describe('leanAtom', () => {
  it('keeps a plain identifier', () => {
    expect(leanAtom('Hazard')).toBe('Hazard');
    expect(leanAtom('gsn_id2')).toBe('gsn_id2');
    expect(leanAtom("x'")).toBe("x'");
  });

  it('quotes anything else, keeping every character', () => {
    expect(leanAtom('Status Summary')).toBe('«Status Summary»');
    expect(leanAtom('Result Quality (Percentage)')).toBe('«Result Quality (Percentage)»');
    expect(leanAtom('ALC_EP_Meta.SEAM.Context')).toBe('«ALC_EP_Meta.SEAM.Context»');
    expect(leanAtom('V&V&A')).toBe('«V&V&A»');
    expect(leanAtom('2ndStage')).toBe('«2ndStage»');
    expect(leanAtom('Größe')).toBe('«Größe»');
  });

  it('quotes Lean keywords', () => {
    expect(leanAtom('end')).toBe('«end»');
    expect(leanAtom('Type')).toBe('«Type»');
    expect(leanAtom('structure')).toBe('«structure»');
  });

  it('never maps two names to one identifier', () => {
    const names = ['Status Summary', 'Status_Summary', 'Status.Summary', 'StatusSummary', 'end', '«x', 'x»'];
    const spelled = names.filter(name => !/[«»]/.test(name)).map(leanAtom);
    expect(new Set(spelled).size).toBe(spelled.length);
  });

  it('rejects what Lean cannot spell', () => {
    expect(() => leanAtom('')).toThrow(LeanNameError);
    expect(() => leanAtom('a«b')).toThrow(LeanNameError);
    expect(() => leanAtom('a»b')).toThrow(LeanNameError);
    expect(() => leanAtom('two\nlines')).toThrow(LeanNameError);
  });
});

describe('derived names', () => {
  it('joins the raw names before quoting', () => {
    expect(ctorIdent('State')).toBe('cState');
    expect(ctorIdent('ALC_EP_Meta.SEAM.Context')).toBe('«cALC_EP_Meta.SEAM.Context»');
    expect(parentProjection('ALC_EP_Meta.FCO')).toBe('«toALC_EP_Meta.FCO»');
    expect(derivedIdent('_', 'StateChart', '_child_type')).toBe('_StateChart_child_type');
    expect(derivedIdent('_', 'Assurance Case', '_', 'Hazard', '_child_cardinality'))
      .toBe('«_Assurance Case_Hazard_child_cardinality»');
  });

  it('reserves names that start with an underscore', () => {
    expect(() => assertUserName('_id', 'Attribute')).toThrow(/reserved/);
    expect(() => assertUserName('id', 'Attribute')).not.toThrow();
  });
});

describe('conceptKeys', () => {
  const entries = [
    { path: '/1', name: 'FCO', fullyQualifiedName: 'FCO', guid: 'cd891e7b-e2ea-e929-f6cd-9faf4f1fc045' },
    { path: '/Y/1', name: 'FCO', fullyQualifiedName: 'ALC_EP_Meta.FCO', guid: '11111111-0000-0000-0000-000000000000' },
    { path: '/Y/Dd', name: 'Context', fullyQualifiedName: 'ALC_EP_Meta.Context', guid: '22222222-0000-0000-0000-000000000000' },
    { path: '/Y/8/1', name: 'Context', fullyQualifiedName: 'ALC_EP_Meta.SEAM.Context', guid: '33333333-0000-0000-0000-000000000000' },
    { path: '/Y/7/I', name: 'Campaign', fullyQualifiedName: 'ALC_EP_Meta.Campaign', guid: '480cd197-ce39-a509-7eca-cb74d24d3e99' },
    { path: '/Y/g3', name: 'Campaign', fullyQualifiedName: 'ALC_EP_Meta.Campaign', guid: '6da74923-dbce-c08d-da12-b8d40419f416' },
    { path: '/Y/fZ', name: 'Hazard', fullyQualifiedName: 'ALC_EP_Meta.Hazard', guid: '44444444-0000-0000-0000-000000000000' }
  ];

  it('uses the name, then the fully qualified name, then a GUID prefix', () => {
    const keys = conceptKeys(entries);
    expect(Object.fromEntries(keys)).toEqual({
      '/1': 'FCO',
      '/Y/1': 'ALC_EP_Meta.FCO',
      '/Y/Dd': 'ALC_EP_Meta.Context',
      '/Y/8/1': 'ALC_EP_Meta.SEAM.Context',
      '/Y/7/I': 'ALC_EP_Meta.Campaign#480cd197',
      '/Y/g3': 'ALC_EP_Meta.Campaign#6da74923',
      '/Y/fZ': 'Hazard'
    });
  });

  it('does not depend on the order of the META nodes', () => {
    const forward = Object.fromEntries(conceptKeys(entries));
    const backward = Object.fromEntries(conceptKeys([...entries].reverse()));
    expect(backward).toEqual(forward);
  });

  it('uses the whole GUID when 8 hex digits do not separate the nodes', () => {
    const keys = conceptKeys([
      { path: '/a', name: 'X', fullyQualifiedName: 'L.X', guid: 'abcdef01-0000-0000-0000-00000000000a' },
      { path: '/b', name: 'X', fullyQualifiedName: 'L.X', guid: 'abcdef01-0000-0000-0000-00000000000b' }
    ]);
    expect(keys.get('/a')).toBe('L.X#abcdef0100000000000000000000000a');
    expect(keys.get('/b')).toBe('L.X#abcdef0100000000000000000000000b');
  });

  it('rejects a key that a fully qualified name happens to repeat', () => {
    expect(() => conceptKeys([
      { path: '/a', name: 'L.X', fullyQualifiedName: 'L.X', guid: 'a' },
      { path: '/b', name: 'X', fullyQualifiedName: 'L.X', guid: 'b' },
      { path: '/c', name: 'X', fullyQualifiedName: 'X', guid: 'c' }
    ])).toThrow(/both get the key/);
  });

  it('rejects a concept name that starts with an underscore', () => {
    expect(() => conceptKeys([{ path: '/a', name: '_NodeId', guid: 'a' }])).toThrow(/reserved/);
  });
});
