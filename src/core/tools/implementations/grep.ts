import * as fs from 'fs/promises';
import * as path from 'path';
import fg from 'fast-glob';
import { BaseTool } from '../base-tool';
import type {
  ToolDefinition,
  ToolExecutionContext,
  ToolResult,
} from '../../../types/tool';
import { GitignoreParser } from '../../../utils/gitignore';

interface GrepMatch {
  file: string;
  line: number;
  content: string;
}

export class GrepTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'grep',
    description: 'Search for patterns in files using regular expressions',
    parameters: [
      {
        name: 'pattern',
        type: 'string',
        required: true,
        description: 'Regular expression pattern to search for',
      },
      {
        name: 'path',
        type: 'string',
        required: false,
        description: 'Directory or file to search (default: project root)',
      },
      {
        name: 'filePattern',
        type: 'string',
        required: false,
        description: 'Glob pattern to filter files (e.g., "*.cs")',
      },
    ],
    example: {
      tool: 'grep',
      parameters: {
        pattern: 'SqlConnection',
        filePattern: '*.cs',
      },
    },
  };

  async execute(
    parameters: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolResult> {
    const startTime = Date.now();
    const filesAccessed: string[] = [];

    try {
      this.validate(parameters);

      const { pattern, path: searchPath, filePattern } = parameters;

      // Compile regex
      let regex: RegExp;
      try {
        regex = new RegExp(pattern, 'g');
      } catch (error) {
        throw new Error(`Invalid regular expression: ${pattern}`);
      }

      // Determine search scope
      const basePath = searchPath
        ? path.resolve(context.projectRoot, searchPath)
        : context.projectRoot;

      // Validate path
      await this.sandbox.validatePath(basePath);

      // Load .gitignore
      const gitignore = new GitignoreParser(context.projectRoot);
      await gitignore.load();

      // Check if it's a file or directory
      const stat = await fs.stat(basePath);
      let files: string[];

      if (stat.isFile()) {
        files = [basePath];
      } else {
        // Build glob pattern
        const globPattern = filePattern
          ? path.join(basePath, '**', filePattern)
          : path.join(basePath, '**', '*');

        // Find files
        const allFiles = await fg(globPattern, {
          ignore: this.config.project.exclude,
          absolute: true,
          onlyFiles: true,
        });

        // Filter out gitignored files
        files = gitignore.filter(allFiles);
      }

      // Search in files
      const results: GrepMatch[] = [];
      let totalMatches = 0;
      const maxResults = this.config.tools.limits.grep.maxResults;

      for (const file of files) {
        if (totalMatches >= maxResults) {
          break;
        }

        filesAccessed.push(file);

        try {
          const content = await fs.readFile(file, 'utf-8');
          const lines = content.split('\n');

          for (let i = 0; i < lines.length; i++) {
            if (totalMatches >= maxResults) {
              break;
            }

            const line = lines[i];
            if (regex.test(line)) {
              results.push({
                file: path.relative(context.projectRoot, file),
                line: i + 1,
                content: line.trim(),
              });
              totalMatches++;
            }

            // Reset regex lastIndex for global flag
            regex.lastIndex = 0;
          }
        } catch (error) {
          // Skip files that can't be read
          continue;
        }
      }

      return {
        success: true,
        data: {
          pattern,
          matches: results,
          totalMatches,
          truncated: totalMatches >= maxResults,
        },
        metadata: {
          executionTime: Date.now() - startTime,
          filesAccessed,
        },
      };
    } catch (error) {
      return {
        success: false,
        error: error instanceof Error ? error.message : String(error),
        metadata: {
          executionTime: Date.now() - startTime,
          filesAccessed,
        },
      };
    }
  }
}
