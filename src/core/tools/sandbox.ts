import * as path from 'path';
import * as fs from 'fs/promises';
import { minimatch } from 'minimatch';

/**
 * Security error thrown when sandbox validation fails
 */
export class SecurityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SecurityError';
    Object.setPrototypeOf(this, SecurityError.prototype);
  }
}

/**
 * Sandbox enforces file system access restrictions
 */
export class Sandbox {
  private forbiddenPatterns: string[];

  constructor(
    private allowedPaths: string[],
    private deniedPaths: string[],
    forbiddenPatterns: string[] = []
  ) {
    // Ensure all paths are absolute and normalized
    this.allowedPaths = allowedPaths.map(p => path.normalize(path.resolve(p)));
    this.deniedPaths = deniedPaths.map(p => path.normalize(path.resolve(p)));
    this.forbiddenPatterns = forbiddenPatterns;
  }

  /**
   * Validate that a path is within allowed boundaries
   * @param targetPath - Path to validate (can be relative or absolute)
   * @returns Normalized absolute path if valid
   * @throws SecurityError if path is not allowed
   */
  async validatePath(targetPath: string): Promise<string> {
    // Resolve to absolute path
    const resolved = path.resolve(targetPath);

    // Normalize to prevent traversal attacks (e.g., ../)
    const normalized = path.normalize(resolved);

    // Check denied paths first (higher priority)
    for (const denied of this.deniedPaths) {
      if (this.isPathUnder(normalized, denied)) {
        throw new SecurityError(
          `Access denied: ${normalized} is in restricted path ${denied}`
        );
      }
    }

    // Check allowed paths
    const isAllowed = this.allowedPaths.some(allowed =>
      this.isPathUnder(normalized, allowed)
    );

    if (!isAllowed) {
      throw new SecurityError(
        `Access denied: ${normalized} is outside allowed paths: ${this.allowedPaths.join(', ')}`
      );
    }

    // Check forbidden file patterns (glob patterns within allowed paths)
    if (this.forbiddenPatterns.length > 0) {
      for (const allowed of this.allowedPaths) {
        if (this.isPathUnder(normalized, allowed)) {
          // Get relative path from the allowed base
          const relativePath = path.relative(allowed, normalized);

          // Check against forbidden patterns
          for (const pattern of this.forbiddenPatterns) {
            if (minimatch(relativePath, pattern, { dot: true })) {
              throw new SecurityError(
                `Access denied: ${normalized} matches forbidden pattern "${pattern}"`
              );
            }
          }
          break;
        }
      }
    }

    // Check for symlink attacks
    // If the path exists, resolve symlinks and revalidate
    try {
      const realPath = await fs.realpath(normalized);
      if (realPath !== normalized) {
        // Path is a symlink, validate the real path
        return await this.validatePath(realPath);
      }
    } catch (error: any) {
      // Path doesn't exist yet (e.g., for file creation)
      // That's okay, just use the normalized path
      if (error.code !== 'ENOENT') {
        throw error;
      }
    }

    return normalized;
  }

  /**
   * Check if a file extension is allowed
   * @param filePath - Path to check
   * @param allowedExtensions - List of allowed extensions (e.g., ['.cs', '.json'])
   * @throws SecurityError if extension is not allowed
   */
  validateExtension(filePath: string, allowedExtensions: string[]): void {
    const ext = path.extname(filePath).toLowerCase();

    if (!allowedExtensions.includes(ext)) {
      throw new SecurityError(
        `File extension ${ext} not allowed. Allowed extensions: ${allowedExtensions.join(', ')}`
      );
    }
  }

  /**
   * Check if targetPath is under basePath
   * Handles edge cases like /foo and /foobar (not under)
   */
  private isPathUnder(targetPath: string, basePath: string): boolean {
    const rel = path.relative(basePath, targetPath);

    // If relative path starts with '..' or is absolute, it's not under basePath
    return !rel.startsWith('..') && !path.isAbsolute(rel);
  }

  /**
   * Get allowed paths for display/logging
   */
  getAllowedPaths(): string[] {
    return [...this.allowedPaths];
  }

  /**
   * Get denied paths for display/logging
   */
  getDeniedPaths(): string[] {
    return [...this.deniedPaths];
  }

  /**
   * Get forbidden patterns for display/logging
   */
  getForbiddenPatterns(): string[] {
    return [...this.forbiddenPatterns];
  }
}
