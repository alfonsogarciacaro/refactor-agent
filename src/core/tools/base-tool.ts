import type {
  ToolDefinition,
  ToolExecutionContext,
  ToolResult,
} from '../../types/tool';
import { Sandbox } from './sandbox';
import type { Config } from '../../types/config';

/**
 * Abstract base class for all tools
 */
export abstract class BaseTool {
  abstract readonly definition: ToolDefinition;

  constructor(
    protected config: Config,
    protected sandbox: Sandbox
  ) {}

  /**
   * Execute the tool with given parameters
   */
  abstract execute(
    parameters: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolResult>;

  /**
   * Validate parameters against tool definition
   */
  protected validate(parameters: Record<string, any>): void {
    for (const param of this.definition.parameters) {
      if (param.required && !(param.name in parameters)) {
        throw new Error(
          `Missing required parameter: ${param.name} for tool ${this.definition.name}`
        );
      }

      if (param.name in parameters) {
        const value = parameters[param.name];
        const actualType = Array.isArray(value) ? 'array' : typeof value;

        // Basic type checking
        if (param.type === 'array' && !Array.isArray(value)) {
          throw new Error(
            `Parameter ${param.name} must be an array, got ${actualType}`
          );
        } else if (param.type !== 'array' && actualType !== param.type) {
          throw new Error(
            `Parameter ${param.name} must be ${param.type}, got ${actualType}`
          );
        }
      }
    }
  }

  /**
   * Get tool name
   */
  getName(): string {
    return this.definition.name;
  }

  /**
   * Get tool definition
   */
  getDefinition(): ToolDefinition {
    return this.definition;
  }
}
