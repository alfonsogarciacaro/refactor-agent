import type { ToolCall } from '../../types/tool.js';

export interface ParsedResponse {
  thoughts?: string;
  toolCalls: ToolCall[];
  isComplete: boolean;
  rawText: string;
}

/**
 * Parses LLM responses to extract tool calls and completion signals.
 *
 * Expected format in LLM response:
 * ```
 * The agent can provide reasoning/thoughts here...
 *
 * ```json
 * {
 *   "tool": "list_dir",
 *   "parameters": {
 *     "path": "src",
 *     "recursive": true
 *   }
 * }
 * ```
 *
 * Or multiple tool calls:
 *
 * ```json
 * {
 *   "tool": "grep",
 *   "parameters": { ... }
 * }
 * ```
 *
 * ```json
 * {
 *   "tool": "read_file",
 *   "parameters": { ... }
 * }
 * ```
 *
 * Completion signal:
 * TASK_COMPLETE or ```TASK_COMPLETE```
 * ```
 */
export class ToolCallParser {
  private static readonly JSON_BLOCK_REGEX = /```(?:json)?\s*\n([\s\S]*?)\n```/g;
  private static readonly COMPLETION_SIGNALS = [
    'TASK_COMPLETE',
    'DONE',
    'FINISHED',
  ];

  /**
   * Parse an LLM response to extract tool calls and completion status
   */
  static parse(response: string): ParsedResponse {
    const rawText = response.trim();
    const toolCalls: ToolCall[] = [];
    let isComplete = false;

    // Check for completion signals
    for (const signal of this.COMPLETION_SIGNALS) {
      if (rawText.includes(signal)) {
        isComplete = true;
        break;
      }
    }

    // Extract all JSON code blocks
    const matches = [...rawText.matchAll(this.JSON_BLOCK_REGEX)];

    for (const match of matches) {
      const jsonContent = match[1].trim();

      // Skip if it's a completion signal in a code block
      if (this.COMPLETION_SIGNALS.some(signal => jsonContent.includes(signal))) {
        isComplete = true;
        continue;
      }

      try {
        const parsed = JSON.parse(jsonContent);

        // Validate it looks like a tool call
        if (this.isValidToolCall(parsed)) {
          toolCalls.push({
            tool: parsed.tool,
            parameters: parsed.parameters || {},
          });
        }
      } catch (error) {
        // Invalid JSON in code block - skip it
        // This is expected as LLMs might include example JSON or other content
        continue;
      }
    }

    // Extract thoughts (text before first code block or all text if no blocks)
    let thoughts: string | undefined;
    if (matches.length > 0) {
      const firstBlockIndex = rawText.indexOf(matches[0][0]);
      const textBeforeFirstBlock = rawText.substring(0, firstBlockIndex).trim();
      if (textBeforeFirstBlock) {
        thoughts = textBeforeFirstBlock;
      }
    } else if (!isComplete) {
      // No code blocks and not complete - treat whole response as thoughts
      thoughts = rawText;
    }

    return {
      thoughts,
      toolCalls,
      isComplete,
      rawText,
    };
  }

  /**
   * Validate that an object looks like a valid tool call
   */
  private static isValidToolCall(obj: any): obj is ToolCall {
    return (
      typeof obj === 'object' &&
      obj !== null &&
      typeof obj.tool === 'string' &&
      obj.tool.length > 0 &&
      (obj.parameters === undefined || typeof obj.parameters === 'object')
    );
  }

  /**
   * Parse a single tool call from JSON string
   * Useful for testing or handling inline JSON
   */
  static parseToolCall(jsonString: string): ToolCall | null {
    try {
      const parsed = JSON.parse(jsonString);
      return this.isValidToolCall(parsed) ? parsed : null;
    } catch {
      return null;
    }
  }

  /**
   * Check if a response indicates task completion
   */
  static isComplete(response: string): boolean {
    return this.COMPLETION_SIGNALS.some(signal =>
      response.includes(signal)
    );
  }

  /**
   * Extract all JSON blocks from text (for debugging)
   */
  static extractJsonBlocks(text: string): string[] {
    const matches = [...text.matchAll(this.JSON_BLOCK_REGEX)];
    return matches.map(match => match[1].trim());
  }
}
