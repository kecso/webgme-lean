/**
 * MCP Server for Constraint Translation
 * 
 * Provides MCP (Model Context Protocol) tools for:
 * - Translating natural language to constraint DSL
 * - Explaining constraints in natural language
 * - Validating constraint syntax
 * - Getting domain information
 * 
 * This server can be used by gmebot or any MCP-compatible client
 * to provide AI-assisted constraint authoring.
 */

import { NLConstraintTranslator, type LLMProvider, type TranslationResult } from '../nl/nl-translator';
import { ConstraintExplainer } from '../nl/constraint-explainer';
import { createDomainContext } from '../nl/domain-context';
import { DomainDSL } from '../generator/dsl-generator';
import { Metamodel } from '../common/types';
import { generateDomainDSL } from '../generator/dsl-generator';

/** What Lean said about a constraint (src/common/leanDraft.js). */
export interface CompileReport {
  status: 'compiled' | 'not valid' | 'no verdict' | 'unavailable';
  errors: string[];
  note: string;
  /** What the rule means for every model, proved by Lean. */
  meanings: string[];
}

export type CompileDraft = (constraint: string) => Promise<CompileReport>;

/** What each asked model thinks of a constraint as an answer to a description (src/nl/cross-check.ts). */
export type CrossCheckDraft = (description: string, constraint: string) =>
  Promise<{ model: string; doubt: boolean | null; reason: string }[]>;

const NOT_COMPILED: CompileReport = {
  status: 'unavailable', errors: [], note: 'This server does not run Lean: only the grammar was checked.', meanings: []
};

export interface MCPServerConfig {
  /** Domain DSL or Metamodel to generate it from */
  domainDSL?: DomainDSL;
  metamodel?: Metamodel;
  /** Optional LLM provider for advanced translations */
  llmProvider?: LLMProvider;
  /** Server name for identification */
  serverName?: string;
  /** Server version */
  version?: string;
  /** Compiles a constraint with Lean. Without it the tools say that nothing was compiled. */
  compile?: CompileDraft;
  /** Asks other models whether a constraint says what was asked for. */
  crossCheck?: CrossCheckDraft;
  /** Constraints the project already has, as context for a new one. */
  existingConstraints?: string;
  /** The concept that the constraints are about. */
  rootType?: string;
}

export interface MCPTool {
  name: string;
  description: string;
  inputSchema: {
    type: 'object';
    properties: Record<string, {
      type: string;
      description: string;
      enum?: string[];
    }>;
    required?: string[];
  };
}

export interface MCPToolCall {
  name: string;
  arguments: Record<string, unknown>;
}

export interface MCPToolResult {
  content: Array<{
    type: 'text';
    text: string;
  }>;
  isError?: boolean;
}

/**
 * MCP Server implementation for constraint translation
 */
export class ConstraintMCPServer {
  private domainDSL: DomainDSL | null = null;
  private translator: NLConstraintTranslator | null = null;
  private explainer: ConstraintExplainer | null = null;
  private llmProvider: LLMProvider | null = null;
  private serverName: string;
  private version: string;
  private compile: CompileDraft | null;
  private crossCheck: CrossCheckDraft | null;
  private existingConstraints: string;
  private rootType: string | undefined;

  constructor(config: MCPServerConfig = {}) {
    this.serverName = config.serverName || 'webgme-lean-constraints';
    this.version = config.version || '1.0.0';
    this.llmProvider = config.llmProvider || null;
    this.compile = config.compile || null;
    this.crossCheck = config.crossCheck || null;
    this.existingConstraints = config.existingConstraints || '';
    this.rootType = config.rootType;

    if (config.domainDSL) {
      this.setDomainDSL(config.domainDSL);
    } else if (config.metamodel) {
      this.setMetamodel(config.metamodel);
    }
  }

  /**
   * Set the domain DSL directly
   */
  setDomainDSL(dsl: DomainDSL): void {
    this.domainDSL = dsl;
    this.initializeServices();
  }

  /**
   * Set domain from metamodel
   */
  setMetamodel(metamodel: Metamodel): void {
    this.domainDSL = generateDomainDSL(metamodel);
    this.initializeServices();
  }

  /**
   * Set the LLM provider
   */
  setLLMProvider(provider: LLMProvider): void {
    this.llmProvider = provider;
    this.initializeServices();
  }

  private initializeServices(): void {
    if (this.domainDSL) {
      this.translator = new NLConstraintTranslator({
        domainDSL: this.domainDSL,
        llmProvider: this.llmProvider || undefined,
        existingConstraints: this.existingConstraints,
        rootType: this.rootType,
        check: async constraint => (await this.compileDraft(constraint)).errors
      });

      this.explainer = new ConstraintExplainer({
        domainDSL: this.domainDSL,
        llmProvider: this.llmProvider || undefined
      });
    }
  }

  // The draft was just compiled by the translator when it is asked for again, so the last answer is kept.
  private last: { constraint: string; report: Promise<CompileReport> } | null = null;

  private compileDraft(constraint: string): Promise<CompileReport> {
    if (!this.compile) {
      return Promise.resolve(NOT_COMPILED);
    }
    if (!this.last || this.last.constraint !== constraint) {
      this.last = { constraint, report: this.compile(constraint) };
    }
    return this.last.report;
  }

  // Other models' doubts that the rule says what was asked for. Warnings, so a failure here changes nothing else.
  private async doubts(description: unknown, constraint: string): Promise<Record<string, unknown>> {
    if (!this.crossCheck || typeof description !== 'string' || !description.trim()) {
      return {};
    }
    const answers = await this.crossCheck(description, constraint);
    const doubts = answers.filter(item => item.doubt).map(item => `${item.model}: ${item.reason || 'no reason given'}`);
    return {
      crossCheck: doubts.length ? 'DOUBTED' : answers.some(item => item.doubt === false) ? 'no doubts' : 'no answer',
      doubts: doubts.length ? doubts : undefined,
      crossCheckNote: doubts.length
        ? 'The rule may say something else than was asked. Show these doubts to the user and let them decide.'
        : undefined
    };
  }

  // What the client is told about a draft: whether Lean compiled it is always part of the answer.
  private async withReport(result: TranslationResult, description: string, note?: string): Promise<MCPToolResult> {
    const report = result.success && result.constraint ? await this.compileDraft(result.constraint) : null;
    const success = result.success && !(report && report.errors.length);
    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          success,
          constraint: result.constraint,
          name: result.constraintName,
          severity: result.severity,
          compiledByLean: !!report && report.status === 'compiled',
          meaningForEveryModel: report && report.meanings.length ? report.meanings : undefined,
          ...(success && result.constraint ? await this.doubts(description, result.constraint) : {}),
          explanation: result.explanation,
          errors: report && report.errors.length ? report.errors : result.validationErrors,
          note: [note, report && report.note].filter(Boolean).join(' ') || undefined
        }, null, 2)
      }],
      isError: !success
    };
  }

  /**
   * Get server info (for MCP initialize)
   */
  getServerInfo(): { name: string; version: string } {
    return {
      name: this.serverName,
      version: this.version
    };
  }

  /**
   * List available tools
   */
  listTools(): MCPTool[] {
    return [
      {
        name: 'translate_constraint',
        description: 'Translate a natural language description into a formal constraint in the domain-specific constraint language. Use this when you want to create a new constraint from a plain English description.',
        inputSchema: {
          type: 'object',
          properties: {
            description: {
              type: 'string',
              description: 'Natural language description of the constraint (e.g., "Every state must have a unique name")'
            },
            severity: {
              type: 'string',
              description: 'Constraint severity level',
              enum: ['error', 'warning', 'info']
            },
            existingConstraints: {
              type: 'string',
              description: 'Optional: existing constraints in the project for context'
            }
          },
          required: ['description']
        }
      },
      {
        name: 'explain_constraint',
        description: 'Explain a formal constraint in natural language. Use this to understand what a constraint does or to generate documentation.',
        inputSchema: {
          type: 'object',
          properties: {
            constraint: {
              type: 'string',
              description: 'The constraint code to explain (including name, severity, and expression)'
            },
            verbosity: {
              type: 'string',
              description: 'Level of detail in the explanation',
              enum: ['brief', 'normal', 'detailed']
            }
          },
          required: ['constraint']
        }
      },
      {
        name: 'validate_constraint',
        description: 'Compile a constraint with Lean against this project\'s metamodel. Always call this on a constraint before you offer it or save it, and after every change to it. Only "compiledByLean": true means that the constraint is valid; never claim it otherwise.',
        inputSchema: {
          type: 'object',
          properties: {
            constraint: {
              type: 'string',
              description: 'The constraint code to validate'
            },
            description: {
              type: 'string',
              description: 'What the user asked for, in their own words. With it, other models check that the constraint says that. Always give it when you know it.'
            }
          },
          required: ['constraint']
        }
      },
      {
        name: 'get_domain_info',
        description: 'Get information about the domain types, attributes, and pointers available for writing constraints.',
        inputSchema: {
          type: 'object',
          properties: {
            typeName: {
              type: 'string',
              description: 'Optional: specific type to get detailed info about'
            }
          }
        }
      },
      {
        name: 'get_constraint_syntax',
        description: 'Get the syntax reference for the constraint language, including examples.',
        inputSchema: {
          type: 'object',
          properties: {}
        }
      },
      {
        name: 'generate_constraint_template',
        description: 'Generate a constraint template without using LLM, based on pattern matching. Useful for common constraint patterns.',
        inputSchema: {
          type: 'object',
          properties: {
            description: {
              type: 'string',
              description: 'Natural language description matching a common pattern (e.g., "every X must have unique Y")'
            }
          },
          required: ['description']
        }
      }
    ];
  }

  /**
   * Call a tool
   */
  async callTool(call: MCPToolCall): Promise<MCPToolResult> {
    try {
      switch (call.name) {
        case 'translate_constraint':
          return await this.handleTranslateConstraint(call.arguments);
        case 'explain_constraint':
          return await this.handleExplainConstraint(call.arguments);
        case 'validate_constraint':
          return await this.handleValidateConstraint(call.arguments);
        case 'get_domain_info':
          return this.handleGetDomainInfo(call.arguments);
        case 'get_constraint_syntax':
          return this.handleGetConstraintSyntax();
        case 'generate_constraint_template':
          return await this.handleGenerateTemplate(call.arguments);
        default:
          return {
            content: [{ type: 'text', text: `Unknown tool: ${call.name}` }],
            isError: true
          };
      }
    } catch (error) {
      return {
        content: [{ type: 'text', text: `Error: ${(error as Error).message}` }],
        isError: true
      };
    }
  }

  private async handleTranslateConstraint(args: Record<string, unknown>): Promise<MCPToolResult> {
    if (!this.translator) {
      return {
        content: [{ type: 'text', text: 'Domain not configured. Please set a metamodel or domain DSL first.' }],
        isError: true
      };
    }

    const description = args.description as string;
    
    if (args.existingConstraints) {
      this.translator.updateConfig({
        existingConstraints: args.existingConstraints as string
      });
    }

    if (!this.llmProvider) {
      const template = this.translator.generateTemplate(description);
      return this.withReport(template, description, template.success ? 'Generated using pattern matching.' :
        'No pattern matched. Consider using LLM-based translation.');
    }
    const result = await this.translator.translate(description);
    if (result.success) {
      return this.withReport(result, description);
    }
    const template = this.translator.generateTemplate(description);
    return template.success
      ? this.withReport(template, description, 'Generated using pattern matching (LLM translation failed).')
      : this.withReport(result, description);
  }

  private async handleExplainConstraint(args: Record<string, unknown>): Promise<MCPToolResult> {
    if (!this.explainer) {
      return {
        content: [{ type: 'text', text: 'Domain not configured. Please set a metamodel or domain DSL first.' }],
        isError: true
      };
    }

    const constraint = args.constraint as string;
    const verbosity = (args.verbosity as 'brief' | 'normal' | 'detailed') || 'normal';
    
    this.explainer.updateConfig({ verbosity });
    
    const result = await this.explainer.explainConstraintBlock(constraint);
    
    if (result.success) {
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({
            success: true,
            summary: result.summary,
            explanation: result.explanation,
            severity: result.severity,
            examples: result.examples,
            technicalDetails: result.technicalDetails
          }, null, 2)
        }]
      };
    } else {
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({
            success: false,
            error: result.error
          }, null, 2)
        }],
        isError: true
      };
    }
  }

  private async handleValidateConstraint(args: Record<string, unknown>): Promise<MCPToolResult> {
    if (!this.translator) {
      return {
        content: [{ type: 'text', text: 'Domain not configured.' }],
        isError: true
      };
    }

    const constraint = args.constraint as string;
    const result = this.translator.validateConstraint(constraint);
    const report = result.valid ? await this.compileDraft(constraint) : null;
    // With Lean at hand only a compiled rule is valid. Without it the grammar is all there is, and the note says so.
    const valid = result.valid && (!this.compile || report?.status === 'compiled');

    return {
      content: [{
        type: 'text',
        text: JSON.stringify({
          valid,
          compiledByLean: report?.status === 'compiled',
          errors: result.errors.concat(report?.errors || []),
          warnings: result.warnings,
          meaningForEveryModel: report?.meanings.length ? report.meanings : undefined,
          ...(valid ? await this.doubts(args.description, constraint) : {}),
          note: report?.note || undefined
        }, null, 2)
      }],
      isError: !valid
    };
  }

  private handleGetDomainInfo(args: Record<string, unknown>): MCPToolResult {
    if (!this.domainDSL) {
      return {
        content: [{ type: 'text', text: 'Domain not configured.' }],
        isError: true
      };
    }

    const typeName = args.typeName as string | undefined;
    
    if (typeName) {
      const typeDef = this.domainDSL.typeDefinitions.find(t => t.name === typeName);
      if (!typeDef) {
        return {
          content: [{
            type: 'text',
            text: `Type '${typeName}' not found. Available types: ${this.domainDSL.keywords.join(', ')}`
          }],
          isError: true
        };
      }
      
      return {
        content: [{
          type: 'text',
          text: JSON.stringify({
            name: typeDef.name,
            baseType: typeDef.baseType,
            attributes: typeDef.attributes,
            pointers: typeDef.pointers,
            sets: typeDef.sets,
            containments: typeDef.containments
          }, null, 2)
        }]
      };
    }

    const context = createDomainContext(this.domainDSL);
    return {
      content: [{
        type: 'text',
        text: context.typeDescriptions
      }]
    };
  }

  private handleGetConstraintSyntax(): MCPToolResult {
    if (!this.domainDSL) {
      const ctx = {
        systemPrompt: '',
        syntaxReference: '',
        typeDescriptions: '',
        examples: ''
      };
      return {
        content: [{
          type: 'text',
          text: 'No domain configured yet.\n\n' + require('../nl/domain-context').generateCompactContext({ keywords: [], typeDefinitions: [], validationRules: [], leanImports: [] })
        }]
      };
    }
    
    const context = createDomainContext(this.domainDSL);
    return {
      content: [{
        type: 'text',
        text: context.syntaxReference + '\n\n' + context.examples
      }]
    };
  }

  private async handleGenerateTemplate(args: Record<string, unknown>): Promise<MCPToolResult> {
    if (!this.translator) {
      return {
        content: [{ type: 'text', text: 'Domain not configured.' }],
        isError: true
      };
    }

    const description = args.description as string;
    return this.withReport(this.translator.generateTemplate(description), description);
  }
}

export default ConstraintMCPServer;
