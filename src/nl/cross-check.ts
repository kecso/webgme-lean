/**
 * Asks a language model whether a rule says what was asked for. Lean proves what the rule says and cannot
 * notice that it says something else. The answer is a warning for the person who reads the rule, never a verdict.
 */

import { DomainDSL, TypeDefinition } from '../generator/dsl-generator';

export interface CrossCheck {
  /** true: the model doubts the rule; false: it does not; null: it gave no usable answer. */
  doubt: boolean | null;
  reason: string;
}

/**
 * What the metamodel does not say, such as which end of a connection is which. Kept as comments in the
 * constraint set, so that the notes are stored and versioned with the rules:
 *
 *   // Note: In SupportedBy, src is the element being supported and dst is what supports it.
 */
export function domainNotes(constraintSet: string): string[] {
  return [...String(constraintSet || '').matchAll(/^[ \t]*\/\/[ \t]*note:[ \t]*(.+?)[ \t]*$/gim)].map(match => match[1]);
}

// The name and the comments of a draft repeat the request, so the model must not see them.
export function bareRule(constraint: string): string {
  return String(constraint || '').split('\n')
    .filter(line => !/^\s*(\/\/|constraintset\b)/.test(line))
    .map(line => line.replace(/(^|\s)\/\/.*$/, '').replace(/constraint\s+\w+/, 'constraint Rule'))
    .join('\n').trim();
}

// A metamodel can have hundreds of types; only those the rule names, and what they inherit from, matter.
function typesOf(domain: DomainDSL, rule: string): TypeDefinition[] {
  const byName = new Map(domain.typeDefinitions.map(type => [type.name, type] as [string, TypeDefinition]));
  const found = new Set<TypeDefinition>();
  const add = (name: string | null | undefined) => {
    const type = name ? byName.get(name) : undefined;
    if (type && !found.has(type)) {
      found.add(type);
      add(type.baseType);
      (type.mixins || []).forEach(add);
    }
  };
  const words: string[] = rule.match(/[A-Za-z_]\w*/g) || [];
  domain.keywords.filter(name => rule.includes('«' + name + '»') || words.includes(name)).forEach(add);
  return [...found];
}

function describeType(type: TypeDefinition): string {
  const list = (items: string[]) => items.join(', ') || 'none';
  return type.name + (type.baseType ? ` (a kind of ${type.baseType})` : '') +
    ': attributes ' + list(type.attributes.map(item => item.name)) +
    '; pointers ' + list(type.pointers.map(item => item.name + ' to ' + item.targetTypes.join('/'))) +
    '; sets ' + list(type.sets.map(item => item.name));
}

const SYNTAX = `In this language descendants(T) is the list of every T in the model itself (not of what is inside a T), and descendants(T, x) every T inside x. x.a is an attribute of x, and x.a != "" says that it has a value. x.parent is the element that contains x. x->p is a pointer, x[s] a set. "one" means exactly one that fits the condition, unique(list, a) means no two share a. supported(x, Rel, End) means: x has at least one Rel starting at it, all chains of Rel from it end in an End, and none is circular; a further Type->p says that a Type on the way stands for what its p points to. A connection points from src to dst.`;

export function crossCheckPrompt(description: string, constraint: string, domain: DomainDSL, notes: string[]): string {
  const rule = bareRule(constraint);
  return [
    'Types:\n' + typesOf(domain, rule).map(describeType).join('\n'),
    SYNTAX + (notes.length ? '\n\nAbout this domain:\n' + notes.map(note => '- ' + note).join('\n') : ''),
    'Rule:\n' + rule,
    `Request: "${description}"`,
    'Does the rule accept and refuse exactly the models the request asks for? Think about which element each ' +
      'side is about, the direction of each connection, and the cases at the edge. Be brief. End with two lines: ' +
      '"REASON: " and one plain sentence about the difference or its absence, then "ANSWER: SAME" or "ANSWER: DIFFERENT".'
  ].join('\n\n');
}

export function readCrossCheck(answer: string): CrossCheck {
  const verdict = [...String(answer || '').matchAll(/ANSWER:\W*(SAME|DIFFERENT)/gi)].pop();
  const reason = [...String(answer || '').matchAll(/REASON:\W*(.+)/gi)].pop();
  return {
    doubt: verdict ? verdict[1].toUpperCase() === 'DIFFERENT' : null,
    reason: reason ? reason[1].replace(/\W*ANSWER:.*$/i, '').replace(/[*_\s]+$/, '').slice(0, 400) : ''
  };
}

export async function crossCheck(input: {
  description: string;
  constraint: string;
  domain: DomainDSL;
  notes?: string[];
  complete: (prompt: string) => Promise<string>;
}): Promise<CrossCheck> {
  return readCrossCheck(await input.complete(
    crossCheckPrompt(input.description, input.constraint, input.domain, input.notes || [])));
}
