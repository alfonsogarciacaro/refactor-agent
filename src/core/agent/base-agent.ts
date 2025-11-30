import type { LLMMessage, AgentState } from '../../types/agent';
import type { ToolCall, ToolExecutionContext, ToolResult } from '../../types/tool';
import { LLMClient } from '../llm/client';
import { ToolCallParser } from '../llm/tool-parser';
import { ToolExecutor } from '../tools/executor';
import { AuditLogger } from '../audit/logger';

export interface AgentConfig {
  id: string;
  type: 'main' | 'file';
  maxTurns: number;
  systemPrompt: string;
  context: ToolExecutionContext;
}

/**
 * Base agent class with conversation loop
 */
export abstract class BaseAgent {
  protected state: AgentState;
  protected messages: LLMMessage[] = [];
  protected turns: number = 0;

  constructor(
    protected config: AgentConfig,
    protected llmClient: LLMClient,
    protected toolExecutor: ToolExecutor,
    protected auditLogger?: AuditLogger
  ) {
    this.state = {
      id: config.id,
      type: config.type,
      status: 'idle',
      messages: [],
      attempts: 0,
      maxAttempts: config.maxTurns,
      createdAt: new Date(),
    };

    // Initialize with system prompt
    this.messages.push({
      role: 'system',
      content: config.systemPrompt,
    });
  }

  /**
   * Run the agent conversation loop
   */
  async run(initialMessage?: string): Promise<void> {
    this.state.status = 'running';
    this.state.startedAt = new Date();

    try {
      await this.auditLogger?.logAgentLifecycle({
        agentId: this.config.id,
        event: 'started',
        timestamp: new Date(),
      });

      // Add initial user message if provided
      if (initialMessage) {
        this.addMessage('user', initialMessage);
      }

      // Conversation loop
      while (this.turns < this.config.maxTurns) {
        this.turns++;

        // Get response from LLM
        const response = await this.getLLMResponse();

        // Parse response for tool calls and completion
        const parsed = ToolCallParser.parse(response);

        // Log thoughts if present
        if (parsed.thoughts) {
          await this.onThoughts(parsed.thoughts);
        }

        // Check for completion
        if (parsed.isComplete) {
          this.state.status = 'completed';
          this.state.completedAt = new Date();
          await this.onComplete();
          break;
        }

        // Execute tool calls
        if (parsed.toolCalls.length > 0) {
          const results = await this.executeTools(parsed.toolCalls);

          // Add tool results as user message
          const resultsMessage = this.formatToolResults(results);
          this.addMessage('user', resultsMessage);

          // Allow subclass to handle tool results
          await this.onToolResults(results);
        } else {
          // No tool calls and not complete - might be asking a question
          await this.onNoToolCalls(response);

          // If this is an interactive agent, wait for user input
          if (this.config.type === 'main') {
            break; // Return control to caller for user input
          } else {
            // File agents should always make progress
            throw new Error('File agent did not make progress (no tool calls and not complete)');
          }
        }
      }

      // Check if we hit max turns without completing
      if (this.turns >= this.config.maxTurns && this.state.status === 'running') {
        this.state.status = 'failed';
        this.state.lastError = 'Maximum turns exceeded';
        await this.onMaxTurnsExceeded();
      }

      await this.auditLogger?.logAgentLifecycle({
        agentId: this.config.id,
        event: this.state.status === 'completed' ? 'completed' : 'failed',
        timestamp: new Date(),
        metadata: {
          turns: this.turns,
          error: this.state.lastError,
        },
      });
    } catch (error) {
      this.state.status = 'failed';
      this.state.lastError = error instanceof Error ? error.message : 'Unknown error';
      this.state.completedAt = new Date();

      await this.auditLogger?.logAgentLifecycle({
        agentId: this.config.id,
        event: 'failed',
        timestamp: new Date(),
        metadata: {
          error: this.state.lastError,
          turns: this.turns,
        },
      });

      throw error;
    }
  }

  /**
   * Continue the conversation with a new user message
   */
  async continueWith(userMessage: string): Promise<void> {
    if (this.state.status === 'completed') {
      throw new Error('Agent has already completed');
    }

    this.addMessage('user', userMessage);
    await this.run();
  }

  /**
   * Get response from LLM
   */
  private async getLLMResponse(): Promise<string> {
    const response = await this.llmClient.chatCompletion(this.messages);

    // Add assistant response to messages
    this.addMessage('assistant', response.content);

    return response.content;
  }

  /**
   * Execute multiple tool calls
   */
  private async executeTools(toolCalls: ToolCall[]): Promise<ToolResult[]> {
    const results: ToolResult[] = [];

    for (const toolCall of toolCalls) {
      try {
        const result = await this.toolExecutor.execute(
          toolCall,
          this.config.context
        );
        results.push(result);
      } catch (error) {
        results.push({
          success: false,
          error: error instanceof Error ? error.message : 'Unknown error',
        });
      }
    }

    return results;
  }

  /**
   * Format tool results for LLM consumption
   */
  private formatToolResults(results: ToolResult[]): string {
    const formatted = results.map((result, index) => {
      if (result.success) {
        return `Tool ${index + 1} Result:\n${JSON.stringify(result.data, null, 2)}`;
      } else {
        return `Tool ${index + 1} Error:\n${result.error}`;
      }
    });

    return formatted.join('\n\n');
  }

  /**
   * Add message to conversation
   */
  protected addMessage(role: 'user' | 'assistant' | 'system', content: string): void {
    this.messages.push({ role, content });
  }

  /**
   * Get current state
   */
  getState(): AgentState {
    return {
      ...this.state,
      messages: this.messages.map(m => ({
        role: m.role,
        content: m.content,
        timestamp: new Date(),
      })),
    };
  }

  /**
   * Get conversation history
   */
  getMessages(): LLMMessage[] {
    return [...this.messages];
  }

  /**
   * Check if agent is complete
   */
  isComplete(): boolean {
    return this.state.status === 'completed';
  }

  /**
   * Check if agent failed
   */
  isFailed(): boolean {
    return this.state.status === 'failed';
  }

  // Hooks for subclasses to override

  /**
   * Called when agent outputs thoughts/reasoning
   */
  protected async onThoughts(_thoughts: string): Promise<void> {
    // Default: do nothing, subclasses can override
  }

  /**
   * Called when agent completes successfully
   */
  protected async onComplete(): Promise<void> {
    // Default: do nothing, subclasses can override
  }

  /**
   * Called after tool results are received
   */
  protected async onToolResults(_results: ToolResult[]): Promise<void> {
    // Default: do nothing, subclasses can override
  }

  /**
   * Called when agent doesn't produce tool calls
   */
  protected async onNoToolCalls(_response: string): Promise<void> {
    // Default: do nothing, subclasses can override
  }

  /**
   * Called when max turns exceeded
   */
  protected async onMaxTurnsExceeded(): Promise<void> {
    // Default: do nothing, subclasses can override
  }
}
