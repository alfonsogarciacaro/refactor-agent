import type { ToolCall, ToolExecutionContext, ToolResult } from '../../types/tool';
import type { Config } from '../../types/config';
import { ToolRegistry } from './registry';
import { Sandbox } from './sandbox';

/**
 * Tool executor handles tool execution with error handling
 */
export class ToolExecutor {
  private registry: ToolRegistry;

  constructor(
    config: Config,
    sandbox: Sandbox
  ) {
    this.registry = new ToolRegistry(config, sandbox);
  }

  /**
   * Execute a tool call
   */
  async execute(
    toolCall: ToolCall,
    context: ToolExecutionContext
  ): Promise<ToolResult> {
    const { tool: toolName, parameters } = toolCall;

    // Check if tool exists
    const tool = this.registry.getTool(toolName);
    if (!tool) {
      return {
        success: false,
        error: `Unknown tool: ${toolName}. Available tools: ${this.getAvailableToolNames().join(', ')}`,
        metadata: {
          executionTime: 0,
          filesAccessed: [],
        },
      };
    }

    // Execute tool
    try {
      const result = await tool.execute(parameters, context);
      return result;
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
        metadata: {
          executionTime: 0,
          filesAccessed: [],
        },
      };
    }
  }

  /**
   * Get tool definitions for prompt building
   */
  getToolDefinitions() {
    return this.registry.getToolDefinitions();
  }

  /**
   * Get available tool names
   */
  getAvailableToolNames(): string[] {
    return this.registry.getAllTools().map(t => t.getName());
  }

  /**
   * Check if a tool is available
   */
  isToolAvailable(name: string): boolean {
    return this.registry.isEnabled(name);
  }
}
