import * as fs from 'fs/promises';
import * as path from 'path';
import { createTwoFilesPatch } from 'diff';
import { BaseTool } from '../base-tool';
import type {
  ToolDefinition,
  ToolExecutionContext,
  ToolResult,
  EditOperation,
} from '../../../types/tool';

export class EditFileTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'edit_file',
    description: 'Apply search/replace edits to a file',
    parameters: [
      {
        name: 'path',
        type: 'string',
        required: true,
        description: 'Path to the file to edit',
      },
      {
        name: 'edits',
        type: 'array',
        required: true,
        description: 'Array of {search, replace, occurrence} operations',
        schema: {
          items: {
            search: 'string (exact text to find)',
            replace: 'string (replacement text)',
            occurrence: 'number (which occurrence to replace, default: 1)',
          },
        },
      },
    ],
    example: {
      tool: 'edit_file',
      parameters: {
        path: 'src/Example.cs',
        edits: [
          {
            search: 'using System.Data.SqlClient;',
            replace: 'using Microsoft.Data.SqlClient;',
            occurrence: 1,
          },
        ],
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

      const { path: filePath, edits } = parameters;

      if (!Array.isArray(edits) || edits.length === 0) {
        throw new Error('Edits must be a non-empty array');
      }

      // Resolve and validate path
      const absolutePath = path.resolve(context.projectRoot, filePath);
      const validatedPath = await this.sandbox.validatePath(absolutePath);

      // Read current content
      const originalContent = await fs.readFile(validatedPath, 'utf-8');

      // Apply edits sequentially
      let modifiedContent = originalContent;
      const appliedEdits: EditOperation[] = [];

      for (const edit of edits) {
        if (!edit.search || typeof edit.search !== 'string') {
          throw new Error('Each edit must have a "search" string');
        }
        if (edit.replace === undefined) {
          throw new Error('Each edit must have a "replace" value');
        }

        const { search, replace, occurrence = 1 } = edit;

        const result = this.applyEdit(
          modifiedContent,
          search,
          replace,
          occurrence
        );

        if (!result.applied) {
          return {
            success: false,
            error: `Search pattern not found: "${search}" (occurrence ${occurrence})`,
            data: {
              path: filePath,
              failedEdit: edit,
              appliedEdits,
            },
            metadata: {
              executionTime: Date.now() - startTime,
              filesAccessed: [validatedPath],
            },
          };
        }

        modifiedContent = result.content;
        appliedEdits.push({ search, replace, occurrence });
      }

      // Write modified content (atomic write via temp file)
      await this.writeFileAtomic(validatedPath, modifiedContent);

      // Generate diff for audit
      const diff = createTwoFilesPatch(
        filePath,
        filePath,
        originalContent,
        modifiedContent,
        'original',
        'modified'
      );

      return {
        success: true,
        data: {
          path: filePath,
          editsApplied: appliedEdits.length,
          diff,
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

  /**
   * Apply a single edit operation
   */
  private applyEdit(
    content: string,
    search: string,
    replace: string,
    occurrence: number
  ): { applied: boolean; content: string } {
    let count = 0;
    let applied = false;
    const searchEscaped = this.escapeRegex(search);

    const result = content.replace(
      new RegExp(searchEscaped, 'g'),
      (match) => {
        count++;
        if (count === occurrence) {
          applied = true;
          return replace;
        }
        return match;
      }
    );

    return { applied, content: result };
  }

  /**
   * Escape special regex characters
   */
  private escapeRegex(str: string): string {
    return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  /**
   * Write file atomically using temp file + rename
   */
  private async writeFileAtomic(filePath: string, content: string): Promise<void> {
    const tempPath = `${filePath}.tmp.${Date.now()}`;

    try {
      // Write to temp file
      await fs.writeFile(tempPath, content, 'utf-8');

      // Atomic rename
      await fs.rename(tempPath, filePath);
    } catch (error) {
      // Clean up temp file on error
      try {
        await fs.unlink(tempPath);
      } catch {
        // Ignore cleanup errors
      }
      throw error;
    }
  }
}
