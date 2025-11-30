import type { ToolDefinition } from '../../types/tool';
import type { Config } from '../../types/config';
import { BaseTool } from './base-tool';
import { Sandbox } from './sandbox';

// Import tool implementations
import { ListDirTool } from './implementations/list-dir';
import { GrepTool } from './implementations/grep';
import { ReadFileTool } from './implementations/read-file';
import { EditFileTool } from './implementations/edit-file';
import { GetFileInfoTool } from './implementations/get-file-info';

/**
 * Tool registry manages all available tools
 */
export class ToolRegistry {
  private tools: Map<string, BaseTool> = new Map();

  constructor(
    private config: Config,
    private sandbox: Sandbox
  ) {
    this.registerDefaultTools();
  }

  /**
   * Register default tools
   */
  private registerDefaultTools(): void {
    const allTools = [
      new ListDirTool(this.config, this.sandbox),
      new GrepTool(this.config, this.sandbox),
      new ReadFileTool(this.config, this.sandbox),
      new EditFileTool(this.config, this.sandbox),
      new GetFileInfoTool(this.config, this.sandbox),
    ];

    for (const tool of allTools) {
      if (this.config.tools.enabled.includes(tool.getName())) {
        this.tools.set(tool.getName(), tool);
      }
    }
  }

  /**
   * Get a tool by name
   */
  getTool(name: string): BaseTool | undefined {
    return this.tools.get(name);
  }

  /**
   * Get all enabled tools
   */
  getAllTools(): BaseTool[] {
    return Array.from(this.tools.values());
  }

  /**
   * Get tool definitions for prompt
   */
  getToolDefinitions(): ToolDefinition[] {
    return this.getAllTools().map(tool => tool.getDefinition());
  }

  /**
   * Check if a tool is enabled
   */
  isEnabled(name: string): boolean {
    return this.tools.has(name);
  }
}
