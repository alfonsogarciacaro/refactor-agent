import type { Config } from '../../types/config';

/**
 * Sanitizer removes sensitive information from data before logging
 */
export class Sanitizer {
  private secretPatterns = [
    // API keys
    /api[_-]?key[:\s=]+['"]?([a-zA-Z0-9_\-]{20,})['"]?/gi,
    // Passwords
    /password[:\s=]+['"]?([^'"}\s]{8,})['"]?/gi,
    // Tokens
    /token[:\s=]+['"]?([a-zA-Z0-9_\-\.]{20,})['"]?/gi,
    // Bearer tokens
    /Bearer\s+([a-zA-Z0-9_\-\.]+)/gi,
    // Connection strings
    /(?:password|pwd)[:\s=]+([^;"\s]+)/gi,
  ];

  constructor(private config: Config) {}

  /**
   * Sanitize any value (string, object, array) recursively
   */
  sanitize(input: any): any {
    if (!this.config.security.auditLog.redactSecrets) {
      return input;
    }

    if (typeof input === 'string') {
      return this.sanitizeString(input);
    }

    if (Array.isArray(input)) {
      return input.map(item => this.sanitize(item));
    }

    if (typeof input === 'object' && input !== null) {
      const sanitized: any = {};
      for (const [key, value] of Object.entries(input)) {
        // Also sanitize keys that might contain secrets
        const sanitizedKey = this.sanitizeString(key);
        sanitized[sanitizedKey] = this.sanitize(value);
      }
      return sanitized;
    }

    return input;
  }

  /**
   * Sanitize a string by redacting sensitive patterns
   */
  private sanitizeString(str: string): string {
    let sanitized = str;

    for (const pattern of this.secretPatterns) {
      sanitized = sanitized.replace(pattern, (match, secret) => {
        // Replace the secret part with [REDACTED]
        return match.replace(secret, '[REDACTED]');
      });
    }

    return sanitized;
  }

  /**
   * Add a custom secret pattern
   */
  addPattern(pattern: RegExp): void {
    this.secretPatterns.push(pattern);
  }
}
