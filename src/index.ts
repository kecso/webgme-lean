/**
 * webgme-lean from Node, without WebGME: the parser of the constraint language, the generator of Lean types, and the
 * drafting tools. Checking a model is done by the CheckWithLean plugin.
 *
 * ```typescript
 * import { generateDomainDSL, generateLeanTypes, parseConstraint } from 'webgme-lean';
 *
 * const lean = generateLeanTypes(generateDomainDSL(metamodel));
 * const rule = parseConstraint('forall s in State: s.name != ""');
 * ```
 */

export * from './common/types';

export { generateDomainDSL, generateLeanTypes, DomainDSL, TypeDefinition } from './generator/dsl-generator';

export { parseConstraint } from './dsl/parser';

export { NLConstraintTranslator, TranslationConfig, TranslationResult, LLMProvider } from './nl/nl-translator';
export { ConstraintExplainer, ExplanationConfig, ExplanationResult } from './nl/constraint-explainer';

export { ConstraintMCPServer, MCPServerConfig, MCPTool, MCPToolCall, MCPToolResult } from './mcp/constraint-mcp-server';
export { createMCPHandler, MCPHandlerConfig, MCPRequest, MCPResponse } from './mcp/mcp-handler';
