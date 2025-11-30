import * as fs from 'fs/promises';
import * as path from 'path';
import { BaseTool } from '../base-tool';
import type {
  ToolDefinition,
  ToolExecutionContext,
  ToolResult,
} from '../../../types/tool';

export class ReadFileTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'read_file',
    description: 'Read the contents of a file',
    parameters: [
      {
        name: 'path',
        type: 'string',
        required: true,
        description: 'Path to the file to read',
      },
    ],
    example: {
      tool: 'read_file',
      parameters: {
        path: 'src/Example.cs',
      },
    },
  };

  async execute(
    parameters: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolResult> {
    const startTime = Date.now();

    try {
      this.validate(parameters);

      const { path: filePath } = parameters;

      // Resolve relative to project root
      const absolutePath = path.resolve(context.projectRoot, filePath);

      // Sandbox validation
      const validatedPath = await this.sandbox.validatePath(absolutePath);

      // Check if it's a file first
      const stats = await fs.stat(validatedPath);
      if (!stats.isFile()) {
        throw new Error(`Path is not a file: ${filePath}`);
      }

      // Validate extension
      this.sandbox.validateExtension(
        validatedPath,
        this.config.tools.limits.read_file.allowedExtensions
      );

      if (stats.size > this.config.tools.limits.read_file.maxFileSize) {
        throw new Error(
          `File too large: ${stats.size} bytes (max: ${this.config.tools.limits.read_file.maxFileSize})`
        );
      }

      // Read file
      const content = await fs.readFile(validatedPath, 'utf-8');

      return {
        success: true,
        data: {
          path: filePath,
          content,
          size: stats.size,
          lines: content.split('\n').length,
        },
        metadata: {
          executionTime: Date.now() - startTime,
          filesAccessed: [validatedPath],
        },
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
        metadata: {
          executionTime: Date.now() - startTime,
          filesAccessed: [],
        },
      };
    }
  }
}
