import * as fs from 'fs/promises';
import * as path from 'path';
import { BaseTool } from '../base-tool';
import type {
  ToolDefinition,
  ToolExecutionContext,
  ToolResult,
} from '../../../types/tool';

interface FileInfo {
  path: string;
  absolutePath: string;
  exists: boolean;
  type?: 'file' | 'directory' | 'symlink';
  size?: number;
  sizeHuman?: string;
  modified?: string;
  created?: string;
  extension?: string;
  permissions?: {
    readable: boolean;
    writable: boolean;
  };
}

/**
 * Get file metadata without reading contents.
 * Useful for checking if files exist and getting basic info.
 */
export class GetFileInfoTool extends BaseTool {
  readonly definition: ToolDefinition = {
    name: 'get_file_info',
    description: 'Get file metadata (size, type, dates) without reading contents',
    parameters: [
      {
        name: 'path',
        type: 'string',
        required: true,
        description: 'Path to file or directory (relative to project root)',
      },
    ],
    example: {
      tool: 'get_file_info',
      parameters: {
        path: 'src/example.cs',
      },
    },
  };

  async execute(
    parameters: Record<string, any>,
    context: ToolExecutionContext
  ): Promise<ToolResult> {
    const filePath = parameters.path as string;

    // Resolve to absolute path
    const absolutePath = path.isAbsolute(filePath)
      ? filePath
      : path.join(context.projectRoot, filePath);

    try {
      // Validate path is within sandbox
      const validatedPath = await this.sandbox.validatePath(absolutePath);

      // Check if file exists
      let exists = true;
      let stats;
      try {
        stats = await fs.lstat(validatedPath); // lstat to detect symlinks
      } catch (error: any) {
        if (error.code === 'ENOENT') {
          exists = false;
        } else {
          throw error;
        }
      }

      const info: FileInfo = {
        path: filePath,
        absolutePath: validatedPath,
        exists,
      };

      if (exists && stats) {
        // Determine file type
        if (stats.isSymbolicLink()) {
          info.type = 'symlink';
        } else if (stats.isDirectory()) {
          info.type = 'directory';
        } else if (stats.isFile()) {
          info.type = 'file';
          info.extension = path.extname(validatedPath);
        }

        // Add size information
        info.size = stats.size;
        info.sizeHuman = this.formatFileSize(stats.size);

        // Add timestamps
        info.modified = stats.mtime.toISOString();
        info.created = stats.birthtime.toISOString();

        // Check permissions
        try {
          await fs.access(validatedPath, fs.constants.R_OK);
          info.permissions = { readable: true, writable: false };
        } catch {
          info.permissions = { readable: false, writable: false };
        }

        try {
          await fs.access(validatedPath, fs.constants.W_OK);
          info.permissions.writable = true;
        } catch {
          // Already set to false
        }
      }

      return {
        success: true,
        data: info,
      };
    } catch (error) {
      return {
        success: false,
        error: `Failed to get file info: ${error instanceof Error ? error.message : 'Unknown error'}`,
      };
    }
  }

  /**
   * Format file size in human-readable format
   */
  private formatFileSize(bytes: number): string {
    if (bytes === 0) return '0 B';

    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    const k = 1024;
    const i = Math.floor(Math.log(bytes) / Math.log(k));

    return `${(bytes / Math.pow(k, i)).toFixed(2)} ${units[i]}`;
  }
}
