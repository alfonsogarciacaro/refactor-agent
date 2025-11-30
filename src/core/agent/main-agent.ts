import { BaseAgent, AgentConfig } from './base-agent';
import type { ConversionPlan } from '../../types/agent';
import { LLMClient } from '../llm/client';
import { ToolExecutor } from '../tools/executor';
import { PromptBuilder } from '../llm/prompt-builder';
import { AuditLogger } from '../audit/logger';

export interface MainAgentCallbacks {
  onThoughts?: (thoughts: string) => void | Promise<void>;
  onQuestion?: (question: string) => Promise<string>;
  onPlanReady?: (plan: ConversionPlan) => void | Promise<void>;
  onComplete?: () => void | Promise<void>;
}

/**
 * Main agent for interactive planning and codebase exploration
 */
export class MainAgent extends BaseAgent {
  private callbacks: MainAgentCallbacks;
  private plan?: ConversionPlan;

  constructor(
    config: AgentConfig,
    llmClient: LLMClient,
    toolExecutor: ToolExecutor,
    callbacks: MainAgentCallbacks = {},
    auditLogger?: AuditLogger
  ) {
    super(config, llmClient, toolExecutor, auditLogger);
    this.callbacks = callbacks;
  }

  /**
   * Create a main agent with template
   */
  static async create(
    projectRoot: string,
    taskDescription: string,
    llmClient: LLMClient,
    toolExecutor: ToolExecutor,
    promptBuilder: PromptBuilder,
    callbacks: MainAgentCallbacks = {},
    auditLogger?: AuditLogger
  ): Promise<MainAgent> {
    // Build system prompt from template
    const systemPrompt = await promptBuilder.buildMainAgentPrompt({
      tools: toolExecutor.getToolDefinitions(),
      projectRoot,
      taskDescription,
    });

    const config: AgentConfig = {
      id: `main-${Date.now()}`,
      type: 'main',
      maxTurns: 50,
      systemPrompt,
      context: {
        projectRoot,
        agent: {
          id: `main-${Date.now()}`,
          type: 'main',
        },
      },
    };

    return new MainAgent(
      config,
      llmClient,
      toolExecutor,
      callbacks,
      auditLogger
    );
  }

  /**
   * Called when agent outputs thoughts
   */
  protected async onThoughts(thoughts: string): Promise<void> {
    if (this.callbacks.onThoughts) {
      await this.callbacks.onThoughts(thoughts);
    }
  }

  /**
   * Called when agent asks a question (no tool calls)
   */
  protected async onNoToolCalls(response: string): Promise<void> {
    if (this.callbacks.onQuestion) {
      await this.callbacks.onQuestion(response);
      // User response will be added when continueWith() is called
    }
  }

  /**
   * Called when agent completes
   */
  protected async onComplete(): Promise<void> {
    if (this.callbacks.onComplete) {
      await this.callbacks.onComplete();
    }
  }

  /**
   * Set the conversion plan
   */
  setPlan(plan: ConversionPlan): void {
    this.plan = plan;

    if (this.callbacks.onPlanReady) {
      this.callbacks.onPlanReady(plan);
    }
  }

  /**
   * Get the conversion plan
   */
  getPlan(): ConversionPlan | undefined {
    return this.plan;
  }

  /**
   * Extract plan from conversation
   * This looks for plan-like structures in the agent's responses
   */
  extractPlan(): ConversionPlan | null {
    const messages = this.getMessages();

    // Look for assistant messages that contain plan information
    for (let i = messages.length - 1; i >= 0; i--) {
      const message = messages[i];

      if (message.role !== 'assistant') continue;

      const content = message.content;

      // Look for file list
      const fileListMatch = content.match(/(?:files?|targets?):\s*\n([\s\S]*?)(?:\n\n|$)/i);

      // Look for instructions
      const instructionsMatch = content.match(/(?:instructions?|steps?|plan):\s*\n([\s\S]*?)(?:\n\n|$)/i);

      if (fileListMatch || instructionsMatch) {
        const plan: ConversionPlan = {
          files: [],
          instructions: '',
          examples: [],
        };

        // Extract files
        if (fileListMatch) {
          const fileLines = fileListMatch[1]
            .split('\n')
            .map(l => l.trim())
            .filter(l => l.length > 0 && !l.startsWith('#'))
            .map(l => l.replace(/^[-*]\s*/, '').replace(/^`(.*)`$/, '$1'));

          plan.files = fileLines;
        }

        // Extract instructions
        if (instructionsMatch) {
          plan.instructions = instructionsMatch[1].trim();
        }

        // Try to extract examples from code blocks
        const exampleMatches = content.matchAll(/```(\w+)?\s*\n([\s\S]*?)\n```/g);
        for (const match of exampleMatches) {
          const language = match[1] || 'unknown';
          const code = match[2];

          // Look for before/after patterns
          if (code.includes('before') || code.includes('after')) {
            plan.examples.push({
              before: '', // Would need more sophisticated parsing
              after: '',
              language,
            });
          }
        }

        if (plan.files.length > 0 || plan.instructions.length > 0) {
          return plan;
        }
      }
    }

    return null;
  }
}
