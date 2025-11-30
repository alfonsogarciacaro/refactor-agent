import { exec } from 'child_process';
import { promisify } from 'util';
import type { Config } from '../../types/config';
import type { BuildResult, BuildError } from '../../types/orchestration';
import { ErrorParser } from './error-parser';

const execAsync = promisify(exec);

/**
 * Runs build and test commands with error parsing
 */
export class BuildRunner {
  private errorParser: ErrorParser;

  constructor(private config: Config) {
    this.errorParser = new ErrorParser(config);
  }

  /**
   * Run the build command
   */
  async runBuild(): Promise<BuildResult> {
    const startTime = Date.now();

    try {
      const { stdout, stderr } = await execAsync(
        this.config.buildTest.build.command,
        {
          cwd: this.config.buildTest.build.workingDir,
          timeout: this.config.buildTest.build.timeout || 300000, // 5 minutes default
          maxBuffer: 10 * 1024 * 1024, // 10MB buffer
        }
      );

      const duration = Date.now() - startTime;
      const output = stdout + (stderr ? '\n' + stderr : '');

      return {
        success: true,
        output,
        exitCode: 0,
        duration,
      };
    } catch (error: any) {
      const duration = Date.now() - startTime;
      const output = (error.stdout || '') + '\n' + (error.stderr || '');

      return {
        success: false,
        output,
        exitCode: error.code || 1,
        duration,
      };
    }
  }

  /**
   * Run the test command
   */
  async runTest(): Promise<BuildResult> {
    const startTime = Date.now();

    try {
      const { stdout, stderr } = await execAsync(
        this.config.buildTest.test.command,
        {
          cwd: this.config.buildTest.test.workingDir,
          timeout: this.config.buildTest.test.timeout || 600000, // 10 minutes default
          maxBuffer: 10 * 1024 * 1024, // 10MB buffer
        }
      );

      const duration = Date.now() - startTime;
      const output = stdout + (stderr ? '\n' + stderr : '');

      return {
        success: true,
        output,
        exitCode: 0,
        duration,
      };
    } catch (error: any) {
      const duration = Date.now() - startTime;
      const output = (error.stdout || '') + '\n' + (error.stderr || '');

      return {
        success: false,
        output,
        exitCode: error.code || 1,
        duration,
      };
    }
  }

  /**
   * Run build followed by test
   */
  async runBuildAndTest(): Promise<{
    build: BuildResult;
    test?: BuildResult;
  }> {
    const build = await this.runBuild();

    if (!build.success) {
      return { build };
    }

    const test = await this.runTest();

    return { build, test };
  }

  /**
   * Parse errors from build output
   */
  parseErrors(output: string): BuildError[] {
    return this.errorParser.parse(output);
  }

  /**
   * Get error summary
   */
  getErrorSummary(errors: BuildError[]): string {
    const errorCount = errors.filter(e => e.severity === 'error').length;
    const warningCount = errors.filter(e => e.severity === 'warning').length;

    const lines = [
      `Found ${errorCount} error(s) and ${warningCount} warning(s)`,
      '',
    ];

    // Group by file
    const errorsByFile = new Map<string, BuildError[]>();
    for (const error of errors) {
      if (!errorsByFile.has(error.file)) {
        errorsByFile.set(error.file, []);
      }
      errorsByFile.get(error.file)!.push(error);
    }

    // Format errors by file
    for (const [file, fileErrors] of errorsByFile) {
      lines.push(`${file}:`);
      for (const error of fileErrors) {
        const severity = error.severity === 'error' ? 'ERROR' : 'WARN';
        lines.push(`  [${severity}] Line ${error.line}:${error.column} - ${error.code}: ${error.message}`);
      }
      lines.push('');
    }

    return lines.join('\n');
  }

  /**
   * Check if build output indicates success
   */
  isSuccessOutput(output: string): boolean {
    // Common success indicators
    const successPatterns = [
      /build succeeded/i,
      /compilation successful/i,
      /0 error\(s\)/i,
      /build:\s*succeeded/i,
    ];

    return successPatterns.some(pattern => pattern.test(output));
  }

  /**
   * Extract compilation time from output
   */
  extractCompilationTime(output: string): number | null {
    // Common patterns for build time
    const patterns = [
      /Time Elapsed\s+([\d:.]+)/i,
      /Build succeeded in\s+([\d.]+)\s*s/i,
      /Finished in\s+([\d.]+)\s*s/i,
    ];

    for (const pattern of patterns) {
      const match = output.match(pattern);
      if (match) {
        const timeStr = match[1];
        // Parse time (could be in various formats)
        if (timeStr.includes(':')) {
          // HH:MM:SS format
          const parts = timeStr.split(':');
          return parts.reduce((acc, part, i) => {
            return acc + parseFloat(part) * Math.pow(60, parts.length - 1 - i);
          }, 0) * 1000;
        } else {
          // Seconds
          return parseFloat(timeStr) * 1000;
        }
      }
    }

    return null;
  }
}
