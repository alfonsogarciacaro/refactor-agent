import type { Config } from '../../types/config';
import type { BuildError } from '../../types/orchestration';
import * as path from 'path';

/**
 * Parses build/compiler errors from output using configured patterns
 */
export class ErrorParser {
  constructor(private config: Config) {}

  /**
   * Parse errors from build output
   */
  parse(output: string): BuildError[] {
    const errors: BuildError[] = [];
    const lines = output.split('\n');

    for (const errorPattern of this.config.buildTest.errorPatterns) {
      const regex = new RegExp(errorPattern.pattern, 'gm');

      for (const line of lines) {
        const match = regex.exec(line);

        if (match && match.groups) {
          const error: BuildError = {
            file: this.normalizePath(match.groups.file || ''),
            line: parseInt(match.groups.line || '0', 10),
            column: parseInt(match.groups.column || '0', 10),
            code: match.groups.code || '',
            message: match.groups.message || line,
            severity: this.determineSeverity(match.groups.code, line),
          };

          errors.push(error);
        }
      }
    }

    return errors;
  }

  /**
   * Parse errors for a specific file
   */
  parseForFile(output: string, filePath: string): BuildError[] {
    const allErrors = this.parse(output);
    const normalizedPath = this.normalizePath(filePath);

    return allErrors.filter(e =>
      this.normalizePath(e.file) === normalizedPath ||
      this.normalizePath(e.file).endsWith(normalizedPath)
    );
  }

  /**
   * Determine error severity from code or message
   */
  private determineSeverity(code: string, message: string): 'error' | 'warning' {
    // Check for warning indicators
    const warningIndicators = [
      /\bwarning\b/i,
      /\bWRN\b/,
      /\bCS\d{4}\b/,  // C# warnings (though could be errors too)
    ];

    for (const indicator of warningIndicators) {
      if (indicator.test(code) || indicator.test(message)) {
        return 'warning';
      }
    }

    // Check for explicit error indicators
    const errorIndicators = [
      /\berror\b/i,
      /\bERR\b/,
      /\bfailed\b/i,
    ];

    for (const indicator of errorIndicators) {
      if (indicator.test(code) || indicator.test(message)) {
        return 'error';
      }
    }

    // Default to error if unsure
    return 'error';
  }

  /**
   * Normalize file path for comparison
   */
  private normalizePath(filePath: string): string {
    // Remove leading/trailing whitespace
    let normalized = filePath.trim();

    // Convert backslashes to forward slashes
    normalized = normalized.replace(/\\/g, '/');

    // Remove leading './'
    if (normalized.startsWith('./')) {
      normalized = normalized.substring(2);
    }

    // Make relative to project root if absolute
    if (path.isAbsolute(normalized)) {
      const projectRoot = this.config.project.root;
      normalized = path.relative(projectRoot, normalized);
    }

    return normalized;
  }

  /**
   * Group errors by file
   */
  groupByFile(errors: BuildError[]): Map<string, BuildError[]> {
    const grouped = new Map<string, BuildError[]>();

    for (const error of errors) {
      const file = this.normalizePath(error.file);

      if (!grouped.has(file)) {
        grouped.set(file, []);
      }

      grouped.get(file)!.push(error);
    }

    return grouped;
  }

  /**
   * Get unique error codes
   */
  getErrorCodes(errors: BuildError[]): string[] {
    const codes = new Set<string>();

    for (const error of errors) {
      if (error.code) {
        codes.add(error.code);
      }
    }

    return Array.from(codes);
  }

  /**
   * Filter errors by severity
   */
  filterBySeverity(errors: BuildError[], severity: 'error' | 'warning'): BuildError[] {
    return errors.filter(e => e.severity === severity);
  }

  /**
   * Sort errors by file and line number
   */
  sort(errors: BuildError[]): BuildError[] {
    return [...errors].sort((a, b) => {
      // First by file
      const fileCompare = a.file.localeCompare(b.file);
      if (fileCompare !== 0) return fileCompare;

      // Then by line
      const lineCompare = a.line - b.line;
      if (lineCompare !== 0) return lineCompare;

      // Then by column
      return a.column - b.column;
    });
  }

  /**
   * Format errors for display
   */
  format(errors: BuildError[]): string {
    const sorted = this.sort(errors);
    const lines: string[] = [];

    let currentFile = '';

    for (const error of sorted) {
      if (error.file !== currentFile) {
        if (currentFile !== '') {
          lines.push(''); // Empty line between files
        }
        currentFile = error.file;
        lines.push(`${currentFile}:`);
      }

      const severity = error.severity === 'error' ? 'ERROR' : 'WARN ';
      const location = `${error.line}:${error.column}`;
      const code = error.code ? `[${error.code}]` : '';

      lines.push(`  ${severity} ${location.padEnd(10)} ${code} ${error.message}`);
    }

    return lines.join('\n');
  }

  /**
   * Create error summary statistics
   */
  getSummary(errors: BuildError[]): {
    totalErrors: number;
    totalWarnings: number;
    filesAffected: number;
    errorCodes: string[];
  } {
    const errorsList = this.filterBySeverity(errors, 'error');
    const warningsList = this.filterBySeverity(errors, 'warning');
    const filesAffected = this.groupByFile(errors).size;
    const errorCodes = this.getErrorCodes(errors);

    return {
      totalErrors: errorsList.length,
      totalWarnings: warningsList.length,
      filesAffected,
      errorCodes,
    };
  }
}
