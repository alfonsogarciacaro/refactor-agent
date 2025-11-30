import Handlebars from 'handlebars';
import * as fs from 'fs/promises';
import * as path from 'path';
import type { LLMMessage } from '../../types/agent.js';
import type { ToolDefinition } from '../../types/tool.js';

export interface PromptContext {
  tools: ToolDefinition[];
  projectRoot: string;
  taskDescription?: string;
  examples?: string[];
  conversationHistory?: LLMMessage[];
  additionalContext?: Record<string, any>;
}

/**
 * Builds prompts from Handlebars templates with tool definitions
 */
export class PromptBuilder {
  private templates: Map<string, HandlebarsTemplateDelegate> = new Map();
  private templateDir: string;

  constructor(templateDir?: string) {
    // Default to templates/system-prompts in project root
    this.templateDir = templateDir || path.join(process.cwd(), 'templates', 'system-prompts');
    this.registerHelpers();
  }

  /**
   * Register custom Handlebars helpers
   */
  private registerHelpers(): void {
    // Helper to format tool definitions as JSON
    Handlebars.registerHelper('json', (context: any) => {
      return JSON.stringify(context, null, 2);
    });

    // Helper to format tool list
    Handlebars.registerHelper('toolList', (tools: ToolDefinition[]) => {
      return tools.map(t => `- ${t.name}: ${t.description}`).join('\n');
    });

    // Helper to format conversation history
    Handlebars.registerHelper('formatHistory', (messages: LLMMessage[]) => {
      return messages.map(m => `${m.role}: ${m.content}`).join('\n\n');
    });

    // Helper for conditional rendering
    Handlebars.registerHelper('ifCond', function(this: any, v1: any, operator: string, v2: any, options: Handlebars.HelperOptions) {
      switch (operator) {
        case '==': return (v1 == v2) ? options.fn(this) : options.inverse(this);
        case '===': return (v1 === v2) ? options.fn(this) : options.inverse(this);
        case '!=': return (v1 != v2) ? options.fn(this) : options.inverse(this);
        case '!==': return (v1 !== v2) ? options.fn(this) : options.inverse(this);
        case '<': return (v1 < v2) ? options.fn(this) : options.inverse(this);
        case '<=': return (v1 <= v2) ? options.fn(this) : options.inverse(this);
        case '>': return (v1 > v2) ? options.fn(this) : options.inverse(this);
        case '>=': return (v1 >= v2) ? options.fn(this) : options.inverse(this);
        default: return options.inverse(this);
      }
    });
  }

  /**
   * Load a template from file
   */
  async loadTemplate(name: string): Promise<void> {
    const templatePath = path.join(this.templateDir, `${name}.hbs`);

    try {
      const templateContent = await fs.readFile(templatePath, 'utf-8');
      const compiled = Handlebars.compile(templateContent);
      this.templates.set(name, compiled);
    } catch (error) {
      throw new Error(`Failed to load template '${name}' from ${templatePath}: ${error instanceof Error ? error.message : 'Unknown error'}`);
    }
  }

  /**
   * Register a template from string content
   */
  registerTemplate(name: string, content: string): void {
    const compiled = Handlebars.compile(content);
    this.templates.set(name, compiled);
  }

  /**
   * Build a prompt from a template
   */
  async build(templateName: string, context: PromptContext): Promise<string> {
    // Load template if not already loaded
    if (!this.templates.has(templateName)) {
      await this.loadTemplate(templateName);
    }

    const template = this.templates.get(templateName);
    if (!template) {
      throw new Error(`Template '${templateName}' not found`);
    }

    // Build the context with all data
    const fullContext = {
      tools: context.tools,
      projectRoot: context.projectRoot,
      taskDescription: context.taskDescription,
      examples: context.examples,
      conversationHistory: context.conversationHistory,
      ...context.additionalContext,
    };

    return template(fullContext);
  }

  /**
   * Build system prompt for main agent (planning)
   */
  async buildMainAgentPrompt(context: PromptContext): Promise<string> {
    return this.build('main-agent', context);
  }

  /**
   * Build system prompt for file agent (conversion)
   */
  async buildFileAgentPrompt(context: PromptContext): Promise<string> {
    return this.build('file-agent', context);
  }

  /**
   * Build a conversation with system prompt and history
   */
  async buildConversation(
    templateName: string,
    context: PromptContext,
    userMessage: string
  ): Promise<LLMMessage[]> {
    const systemPrompt = await this.build(templateName, context);

    const messages: LLMMessage[] = [
      { role: 'system', content: systemPrompt },
    ];

    // Add conversation history if provided
    if (context.conversationHistory) {
      messages.push(...context.conversationHistory);
    }

    // Add new user message
    messages.push({ role: 'user', content: userMessage });

    return messages;
  }

  /**
   * Format tool definitions for inclusion in prompts
   */
  static formatToolDefinitions(tools: ToolDefinition[]): string {
    const formatted = tools.map(tool => {
      const params = Object.entries(tool.parameters || {})
        .map(([name, def]) => {
          const required = def.required ? ' (required)' : ' (optional)';
          const type = def.type || 'any';
          return `    - ${name}${required}: ${type} - ${def.description}`;
        })
        .join('\n');

      return `### ${tool.name}

${tool.description}

**Parameters:**
${params || '  (none)'}

**Example:**
\`\`\`json
${JSON.stringify(tool.example || { tool: tool.name, parameters: {} }, null, 2)}
\`\`\`
`;
    });

    return formatted.join('\n\n');
  }

  /**
   * Clear all cached templates
   */
  clearCache(): void {
    this.templates.clear();
  }
}
