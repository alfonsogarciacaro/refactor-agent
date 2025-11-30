import * as fs from 'fs/promises';
import * as path from 'path';
import { minimatch } from 'minimatch';
import { BaseTool } from '../base-tool';
import type {
  ToolDefinition,
  ToolExecutionContext,
  ToolResult,
} from '../../../types/tool';
import { GitignoreParser } from '../../../utils/gitignore';

interface DirectoryEntry {
  name: string;
  path: string;
  type: 'file' | 'directory';
  size: number;
  modified: Date;
  children?: DirectoryEntry[];
}

export class ListDirTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'list_dir',
    description: 'List contents of a directory',
    parameters: [
      {
        name: 'path',
        type: 'string',
        required: true,
        description: 'Directory path to list',
      },
      {
        name: 'recursive',
        type: 'boolean',
        required: false,
        description: 'List recursively (default: false)',
      },
    ],
    example: {
      tool: 'list_dir',
      parameters: {
        path: 'src',
        recursive: true,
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

      const { path: dirPath, recursive = false } = parameters;

      // Resolve and validate path
      const absolutePath = path.resolve(context.projectRoot, dirPath);
      const validatedPath = await this.sandbox.validatePath(absolutePath);

      // Check that it's a directory
      const stats = await fs.stat(validatedPath);
      if (!stats.isDirectory()) {
        throw new Error(`Path is not a directory: ${dirPath}`);
      }

      // Load .gitignore
      const gitignore = new GitignoreParser(context.projectRoot);
      await gitignore.load();

      // List directory
      const entries = await this.listDirectory(
        validatedPath,
        context.projectRoot,
        recursive,
        0,
        gitignore
      );

      return {
        success: true,
        data: {
          path: dirPath,
          entries,
          count: this.countEntries(entries),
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

  private async listDirectory(
    dirPath: string,
    projectRoot: string,
    recursive: boolean,
    depth: number,
    gitignore: GitignoreParser
  ): Promise<DirectoryEntry[]> {
    // Prevent too deep recursion
    if (depth > this.config.tools.limits.list_dir.maxDepth) {
      return [];
    }

    const entries = await fs.readdir(dirPath, { withFileTypes: true });
    const results: DirectoryEntry[] = [];

    for (const entry of entries) {
      const fullPath = path.join(dirPath, entry.name);
      const relativePath = path.relative(projectRoot, fullPath);

      // Check if excluded by config patterns
      if (this.isExcluded(relativePath)) {
        continue;
      }

      // Check if ignored by .gitignore
      if (gitignore.isIgnored(relativePath)) {
        continue;
      }

      try {
        const stat = await fs.stat(fullPath);

        const item: DirectoryEntry = {
          name: entry.name,
          path: relativePath,
          type: entry.isDirectory() ? 'directory' : 'file',
          size: stat.size,
          modified: stat.mtime,
        };

        results.push(item);

        // Recurse into subdirectories
        if (entry.isDirectory() && recursive) {
          const children = await this.listDirectory(
            fullPath,
            projectRoot,
            recursive,
            depth + 1,
            gitignore
          );
          if (children.length > 0) {
            item.children = children;
          }
        }
      } catch (error) {
        // Skip entries that can't be accessed
        continue;
      }
    }

    return results;
  }

  private isExcluded(relativePath: string): boolean {
    return this.config.project.exclude.some(pattern =>
      minimatch(relativePath, pattern, { dot: true })
    );
  }

  private countEntries(entries: DirectoryEntry[]): number {
    let count = entries.length;
    for (const entry of entries) {
      if (entry.children) {
        count += this.countEntries(entry.children);
      }
    }
    return count;
  }
}
