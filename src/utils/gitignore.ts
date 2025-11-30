import * as fs from 'fs/promises';
import * as path from 'path';
import ignore, { Ignore } from 'ignore';

/**
 * GitignoreParser handles loading and matching .gitignore patterns
 */
export class GitignoreParser {
  private ig: Ignore | null = null;
  private loaded = false;

  constructor(private projectRoot: string) {}

  /**
   * Load .gitignore file from project root
   * Returns true if file was found and loaded, false otherwise
   */
  async load(): Promise<boolean> {
    if (this.loaded) {
      return this.ig !== null;
    }

    const gitignorePath = path.join(this.projectRoot, '.gitignore');

    try {
      const content = await fs.readFile(gitignorePath, 'utf-8');
      this.ig = ignore().add(content);
      this.loaded = true;
      return true;
    } catch (error: any) {
      if (error.code === 'ENOENT') {
        // .gitignore doesn't exist, that's okay
        this.loaded = true;
        return false;
      }
      throw error;
    }
  }

  /**
   * Check if a file path should be ignored
   * @param filePath - Absolute or relative path to check
   * @returns true if file should be ignored, false otherwise
   */
  isIgnored(filePath: string): boolean {
    if (!this.loaded) {
      throw new Error('GitignoreParser not loaded. Call load() first.');
    }

    if (!this.ig) {
      // No .gitignore file, nothing is ignored
      return false;
    }

    // Convert to relative path from project root
    let relativePath = path.isAbsolute(filePath)
      ? path.relative(this.projectRoot, filePath)
      : filePath;

    // Remove leading ./ if present (ignore library doesn't like it)
    if (relativePath.startsWith('./') || relativePath.startsWith('.\\')) {
      relativePath = relativePath.substring(2);
    }

    // Normalize path separators for cross-platform compatibility
    const normalizedPath = relativePath.split(path.sep).join('/');

    return this.ig.ignores(normalizedPath);
  }

  /**
   * Filter an array of file paths, removing ignored ones
   * @param filePaths - Array of absolute or relative paths
   * @returns Filtered array with ignored paths removed
   */
  filter(filePaths: string[]): string[] {
    if (!this.loaded) {
      throw new Error('GitignoreParser not loaded. Call load() first.');
    }

    if (!this.ig) {
      // No .gitignore file, return all paths
      return filePaths;
    }

    return filePaths.filter(filePath => !this.isIgnored(filePath));
  }

  /**
   * Check if .gitignore was loaded
   */
  isLoaded(): boolean {
    return this.loaded;
  }

  /**
   * Check if .gitignore file exists and was successfully parsed
   */
  hasGitignore(): boolean {
    return this.ig !== null;
  }
}
