import { BaseAgent, AgentConfig } from './base-agent';
import type { ToolResult } from '../../types/tool';
import type { Example } from '../../types/agent';
import { LLMClient } from '../llm/client';
import { ToolExecutor } from '../tools/executor';
import { PromptBuilder } from '../llm/prompt-builder';
import { AuditLogger } from '../audit/logger';

export interface FileAgentCallbacks {
  onProgress?: (message: string) => void | Promise<void>;
  onError?: (error: string) => void | Promise<void>;
  onComplete?: () => void | Promise<void>;
}

export interface FileAgentTask {
  filePath: string;
  instructions: string;
  examples?: Example[];
}

/**
 * File agent for automated file conversion
 */
export class FileAgent extends BaseAgent {
  private callbacks: FileAgentCallbacks;
  private task: FileAgentTask;
  private editsApplied: number = 0;
  private lastError?: string;

  constructor(
    config: AgentConfig,
    task: FileAgentTask,
    llmClient: LLMClient,
    toolExecutor: ToolExecutor,
    callbacks: FileAgentCallbacks = {},
    auditLogger?: AuditLogger
  ) {
    super(config, llmClient, toolExecutor, auditLogger);
    this.callbacks = callbacks;
    this.task = task;
  }

  /**
   * Create a file agent with template
   */
  static async create(
    projectRoot: string,
    task: FileAgentTask,
    llmClient: LLMClient,
    toolExecutor: ToolExecutor,
    promptBuilder: PromptBuilder,
    callbacks: FileAgentCallbacks = {},
    auditLogger?: AuditLogger
  ): Promise<FileAgent> {
    // Build system prompt from template
    const systemPrompt = await promptBuilder.buildFileAgentPrompt({
      tools: toolExecutor.getToolDefinitions(),
      projectRoot,
      taskDescription: task.instructions,
      examples: task.examples?.map(ex => {
        return `**Language:** ${ex.language}\n\n**Before:**\n\`\`\`${ex.language}\n${ex.before}\n\`\`\`\n\n**After:**\n\`\`\`${ex.language}\n${ex.after}\n\`\`\`${ex.description ? `\n\n**Description:** ${ex.description}` : ''}`;
      }),
    });

    const config: AgentConfig = {
      id: `file-${task.filePath.replace(/[^a-zA-Z0-9]/g, '-')}-${Date.now()}`,
      type: 'file',
      maxTurns: 10,
      systemPrompt,
      context: {
        projectRoot,
        currentFile: task.filePath,
        agent: {
          id: `file-${Date.now()}`,
          type: 'file',
        },
      },
    };

    return new FileAgent(
      config,
      task,
      llmClient,
      toolExecutor,
      callbacks,
      auditLogger
    );
  }

  /**
   * Run the file conversion
   */
  async convert(): Promise<boolean> {
    try {
      await this.run(`Convert the file: ${this.task.filePath}`);
      return this.state.status === 'completed';
    } catch (error) {
      this.lastError = error instanceof Error ? error.message : 'Unknown error';

      if (this.callbacks.onError) {
        await this.callbacks.onError(this.lastError);
      }

      return false;
    }
  }

  /**
   * Retry conversion after build error
   */
  async retryWithBuildError(buildError: string): Promise<boolean> {
    if (this.isComplete()) {
      // Re-open the conversation
      this.state.status = 'running';
    }

    const errorMessage = `Build failed with the following error:\n\n${buildError}\n\nPlease fix the issue in ${this.task.filePath}.`;

    try {
      await this.continueWith(errorMessage);
      return this.state.status === 'completed';
    } catch (error) {
      this.lastError = error instanceof Error ? error.message : 'Unknown error';

      if (this.callbacks.onError) {
        await this.callbacks.onError(this.lastError);
      }

      return false;
    }
  }

  /**
   * Called when agent outputs thoughts
   */
  protected async onThoughts(thoughts: string): Promise<void> {
    if (this.callbacks.onProgress) {
      await this.callbacks.onProgress(thoughts);
    }
  }

  /**
   * Called after tool results
   */
  protected async onToolResults(results: ToolResult[]): Promise<void> {
    // Count edit operations
    for (const result of results) {
      if (result.success && result.data?.editsApplied) {
        this.editsApplied += result.data.editsApplied;
      }
    }

    if (this.callbacks.onProgress) {
      const successCount = results.filter(r => r.success).length;
      const failCount = results.filter(r => !r.success).length;

      await this.callbacks.onProgress(
        `Executed ${results.length} tool(s): ${successCount} succeeded, ${failCount} failed`
      );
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
   * Called when agent doesn't produce tool calls
   */
  protected async onNoToolCalls(response: string): Promise<void> {
    // File agent should always make progress
    throw new Error(`File agent did not make progress. Response: ${response.substring(0, 200)}...`);
  }

  /**
   * Called when max turns exceeded
   */
  protected async onMaxTurnsExceeded(): Promise<void> {
    const error = `File agent exceeded maximum turns (${this.config.maxTurns}) without completing conversion of ${this.task.filePath}`;

    if (this.callbacks.onError) {
      await this.callbacks.onError(error);
    }
  }

  /**
   * Get conversion statistics
   */
  getStats(): {
    filePath: string;
    editsApplied: number;
    turns: number;
    status: string;
    error?: string;
  } {
    return {
      filePath: this.task.filePath,
      editsApplied: this.editsApplied,
      turns: this.turns,
      status: this.state.status,
      error: this.lastError,
    };
  }

  /**
   * Get the last error
   */
  getLastError(): string | undefined {
    return this.lastError;
  }
}
