/**
 * Server entry for constraint explanation and natural-language translation.
 * The router bundles this file and calls an OpenAI-compatible chat endpoint itself.
 */

import { ConstraintExplainer } from '../../nl/constraint-explainer';
import { DraftCheck, NLConstraintTranslator, LLMProvider } from '../../nl/nl-translator';
import { crossCheck } from '../../nl/cross-check';
import { DomainDSL, TypeDefinition } from '../../generator/dsl-generator';

// The bot's tools, for the router to mount on a project.
export { createMCPHandler } from '../../mcp/mcp-handler';

export { domainNotes } from '../../nl/cross-check';

export interface VocabType {
  name: string;
  baseType?: string | null;
  mixins?: string[];
  childMin?: number | null;
  childMax?: number | null;
  attributes?: { name: string; type?: string }[];
  pointers?: { name: string; targetTypes?: string[]; min?: number }[];
  sets?: { name: string; memberTypes?: string[] }[];
  containments?: { childType: string; min?: number; max?: number | null }[];
}

function attrType(type?: string): 'string' | 'int' | 'float' | 'bool' {
  if (type === 'integer' || type === 'int') return 'int';
  if (type === 'float') return 'float';
  if (type === 'boolean' || type === 'bool') return 'bool';
  return 'string';
}

export function vocabularyToDSL(rootType: string | undefined, types: VocabType[] | undefined): DomainDSL {
  const list = (types || []).filter(function (type) { return type && type.name; });
  const typeDefinitions: TypeDefinition[] = list.map(function (type) {
    return {
      name: type.name,
      baseType: type.baseType || null,
      mixins: type.mixins || [],
      childMin: type.childMin ?? null,
      childMax: type.childMax ?? null,
      attributes: (type.attributes || []).map(function (attr) {
        return { name: attr.name, type: attrType(attr.type), leanType: 'String' };
      }),
      pointers: (type.pointers || []).map(function (pointer) {
        return {
          name: pointer.name,
          targetTypes: pointer.targetTypes || [],
          optional: pointer.min === 0
        };
      }),
      sets: (type.sets || []).map(function (set) {
        return {
          name: set.name,
          memberTypes: set.memberTypes || [],
          min: 0,
          max: null,
          members: []
        };
      }),
      containments: (type.containments || []).map(function (child) {
        return {
          childType: child.childType,
          min: child.min || 0,
          max: child.max === undefined ? null : child.max
        };
      })
    };
  });

  return {
    mainType: rootType,
    keywords: typeDefinitions.map(function (type) { return type.name; }),
    typeDefinitions: typeDefinitions,
    validationRules: [],
    leanImports: []
  };
}

const bareDSL: DomainDSL = {
  keywords: [],
  typeDefinitions: [],
  validationRules: [],
  leanImports: []
};

export function explainText(constraint: string) {
  const explainer = new ConstraintExplainer({
    domainDSL: bareDSL,
    includeExamples: false,
    verbosity: 'brief'
  });
  const trimmed = String(constraint || '').trim();
  if (/^constraint\s+/m.test(trimmed)) {
    return explainer.explainConstraintBlock(trimmed);
  }
  return explainer.explainExpression(trimmed);
}

export function translateText(input: {
  description: string;
  existing?: string;
  rootType?: string;
  types?: VocabType[];
  complete: (prompt: string, systemPrompt?: string) => Promise<string>;
  /** Problems of a draft that parses, such as what Lean says when it compiles it. They are sent back for repair. */
  check?: DraftCheck;
}) {
  const provider: LLMProvider = { complete: input.complete };
  const translator = new NLConstraintTranslator({
    domainDSL: vocabularyToDSL(input.rootType, input.types),
    llmProvider: provider,
    existingConstraints: input.existing || '',
    rootType: input.rootType,
    check: input.check
  });
  return translator.translate(input.description);
}

/** Asks one model whether the rule says what was asked for. */
export function crossCheckText(input: {
  description: string;
  constraint: string;
  types?: VocabType[];
  notes?: string[];
  complete: (prompt: string) => Promise<string>;
}) {
  return crossCheck({
    description: input.description, constraint: input.constraint, notes: input.notes,
    domain: vocabularyToDSL(undefined, input.types), complete: input.complete
  });
}
