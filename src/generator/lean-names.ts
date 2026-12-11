/**
 * How WebGME names become Lean identifiers. The rules are documented in docs/naming.md; this
 * file is their only implementation. leanCheck.js and the editor use it through the leanFix
 * bundle (src/common/leanFix.js, rebuilt with `npm run bundle`).
 *
 * The mapping is total over the names it accepts and injective: two different names never
 * give the same identifier, and the identifier spells the name exactly. A name that is a plain
 * identifier stays as it is; any other name is wrapped in Lean's «» quotes, which keep every
 * character, dots included, as one name component.
 */

/** Words that cannot be a plain Lean identifier. Quoting a word that needs no quotes is harmless. */
export const LEAN_RESERVED: ReadonlySet<string> = new Set([
  'abbrev', 'at', 'attribute', 'axiom', 'break', 'by', 'calc', 'catch', 'class', 'continue',
  'decreasing_by', 'def', 'deriving', 'do', 'elab', 'else', 'end', 'example', 'exists',
  'export', 'extends', 'false', 'finally', 'for', 'forall', 'from', 'fun', 'have', 'hiding',
  'if', 'import', 'in', 'include', 'inductive', 'infix', 'infixl', 'infixr', 'instance', 'let',
  'local', 'macro', 'macro_rules', 'match', 'mut', 'mutual', 'namespace', 'nofun', 'nomatch',
  'noncomputable', 'nonrec', 'notation', 'omit', 'opaque', 'open', 'partial', 'postfix',
  'prefix', 'private', 'protected', 'Prop', 'public', 'renaming', 'return', 'scoped',
  'section', 'set_option', 'show', 'Sort', 'structure', 'suffices', 'syntax', 'termination_by',
  'then', 'theorem', 'true', 'try', 'Type', 'universe', 'unless', 'unsafe', 'variable', 'where',
  'with'
]);

const PLAIN = /^[A-Za-z_][A-Za-z0-9_']*$/;
// « and » cannot appear inside a quoted Lean name; control characters cannot appear in a name.
const UNQUOTABLE = /[«»\u0000-\u001f\u007f]/;

export class LeanNameError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'LeanNameError';
  }
}

/** True when `raw` can be written in Lean, plain or quoted. */
export function isLeanNameable(raw: string): boolean {
  return typeof raw === 'string' && raw.length > 0 && !UNQUOTABLE.test(raw);
}

/**
 * One Lean name component for the exact string `raw`: plain when it is already a Lean
 * identifier, «raw» otherwise. Throws for a string Lean cannot spell.
 */
export function leanAtom(raw: string): string {
  if (!isLeanNameable(raw)) {
    throw new LeanNameError(
      `Lean cannot name ${JSON.stringify(raw)}: a name must be non-empty and contain no «, » or control characters.`
    );
  }
  if (PLAIN.test(raw) && !LEAN_RESERVED.has(raw)) {
    return raw;
  }
  return `«${raw}»`;
}

/** The `_Type` constructor of a concept: `c` followed by its key, as one component. */
export function ctorIdent(conceptKey: string): string {
  return leanAtom(`c${conceptKey}`);
}

/** The projection Lean generates for `structure S extends P`: `to` followed by P's name. */
export function parentProjection(baseKey: string): string {
  return leanAtom(`to${baseKey}`);
}

/**
 * A generated definition whose name is built from several WebGME names, such as
 * `_Owner_child_type`: the raw parts are joined first and the result is quoted once.
 */
export function derivedIdent(...parts: string[]): string {
  return leanAtom(parts.join(''));
}

/**
 * Throws when a WebGME name would take a name the generator reserves. Generated names
 * (`_NodeId`, `_Type`, rule definitions, the `_id`/`_type`/`_containment`/`_parent` fields)
 * all start with `_`, so concepts and members may not.
 */
export function assertUserName(raw: string, what: string): void {
  if (!isLeanNameable(raw)) {
    leanAtom(raw);
  }
  if (raw.startsWith('_')) {
    throw new LeanNameError(
      `${what} ${JSON.stringify(raw)} starts with "_", which is reserved for generated Lean names.`
    );
  }
}

/** One META node, as far as naming is concerned. */
export interface ConceptNameEntry {
  path: string;
  name: string;
  /** WebGME fully qualified name: library namespaces and the name, joined by `.`. */
  fullyQualifiedName?: string | null;
  guid?: string | null;
}

function guidHex(guid: string | null | undefined): string {
  return String(guid || '').replace(/-/g, '').toLowerCase();
}

/**
 * The key of every META node: the name constraints and Lean use for that concept.
 *
 * 1. The name, when no other META node has it.
 * 2. Otherwise the fully qualified name (library namespaces + name), for every node that
 *    shares the name. A host node's fully qualified name is its plain name.
 * 3. Otherwise, for nodes whose fully qualified names are equal too, that name followed by `#`
 *    and the first 8 hex digits of the GUID (all 32 if 8 do not separate them).
 *
 * The result depends only on the set of entries, not on their order. Throws when two keys
 * still coincide, or a name cannot be written in Lean.
 */
export function conceptKeys(entries: ConceptNameEntry[]): Map<string, string> {
  const keys = new Map<string, string>();
  const byName = new Map<string, ConceptNameEntry[]>();
  for (const entry of entries) {
    assertUserName(entry.name, 'Concept name');
    const group = byName.get(entry.name) || [];
    group.push(entry);
    byName.set(entry.name, group);
  }
  for (const [name, group] of byName) {
    if (group.length === 1) {
      keys.set(group[0].path, name);
      continue;
    }
    const byFqn = new Map<string, ConceptNameEntry[]>();
    for (const entry of group) {
      const fqn = entry.fullyQualifiedName || name;
      const same = byFqn.get(fqn) || [];
      same.push(entry);
      byFqn.set(fqn, same);
    }
    for (const [fqn, same] of byFqn) {
      if (same.length === 1) {
        keys.set(same[0].path, fqn);
        continue;
      }
      const short = same.map(entry => guidHex(entry.guid).slice(0, 8));
      const width = new Set(short).size === same.length && short.every(Boolean) ? 8 : 32;
      for (const entry of same) {
        const hex = guidHex(entry.guid).slice(0, width);
        if (!hex) {
          throw new LeanNameError(`Concept ${fqn} at ${entry.path} shares its name and has no GUID to tell it apart.`);
        }
        keys.set(entry.path, `${fqn}#${hex}`);
      }
    }
  }
  const owners = new Map<string, string>();
  for (const [path, key] of keys) {
    leanAtom(key);
    const other = owners.get(key);
    if (other !== undefined) {
      throw new LeanNameError(`Concepts at ${other} and ${path} both get the key ${JSON.stringify(key)}.`);
    }
    owners.set(key, path);
  }
  return keys;
}
