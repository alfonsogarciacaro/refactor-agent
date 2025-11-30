import * as fs from 'fs';
import * as path from 'path';
import { createWriteStream, WriteStream } from 'fs';
import type { Config } from '../../types/config';
import type {
  AuditEvent,
  AuditEventType,
  LLMInteractionData,
  FileEditData,
  ToolExecutionData,
  AgentLifecycleData,
  AgentLifecycleEvent,
} from '../../types/audit';
import type { Message } from '../../types/agent';
import { Sanitizer } from './sanitizer';

/**
 * Audit logger writes events to JSONL format
 */
export class AuditLogger {
  private writeStream: WriteStream | null = null;
  private sanitizer: Sanitizer;

  constructor(private config: Config) {
    this.sanitizer = new Sanitizer(config);
  }

  /**
   * Initialize the log stream
   * Must be called before logging
   */
  async initialize(): Promise<void> {
    if (!this.config.security.auditLog.enabled) {
      return;
    }

    const logPath = this.config.security.auditLog.path;

    // Create directory if it doesn't exist
    await fs.promises.mkdir(path.dirname(logPath), { recursive: true });

    // Create write stream in append mode
    this.writeStream = createWriteStream(logPath, {
      flags: 'a',
      encoding: 'utf-8',
    });
  }

  /**
   * Log an LLM interaction (minimal level)
   */
  async logLLMInteraction(data: {
    agentId: string;
    messages: Message[];
    response: string;
    timestamp: Date;
  }): Promise<void> {
    const eventData: LLMInteractionData = {
      messageCount: data.messages.length,
      tokenEstimate: this.estimateTokens(data.messages, data.response),
    };

    const event: AuditEvent = {
      type: 'llm_interaction',
      timestamp: data.timestamp,
      agentId: data.agentId,
      data: eventData,
    };

    await this.writeEvent(event);
  }

  /**
   * Log a file edit operation
   */
  async logFileEdit(data: {
    agentId: string;
    filePath: string;
    editsCount: number;
    success: boolean;
    timestamp: Date;
  }): Promise<void> {
    const eventData: FileEditData = {
      file: data.filePath,
      editsCount: data.editsCount,
      success: data.success,
    };

    const event: AuditEvent = {
      type: 'file_edit',
      timestamp: data.timestamp,
      agentId: data.agentId,
      data: eventData,
    };

    await this.writeEvent(event);
  }

  /**
   * Log a tool execution
   */
  async logToolExecution(data: {
    agentId: string;
    toolName: string;
    parameters: any;
    success: boolean;
    executionTime: number;
    error?: string;
    timestamp: Date;
  }): Promise<void> {
    const eventData: ToolExecutionData = {
      tool: data.toolName,
      success: data.success,
      executionTime: data.executionTime,
      error: data.error,
    };

    const event: AuditEvent = {
      type: 'tool_execution',
      timestamp: data.timestamp,
      agentId: data.agentId,
      data: eventData,
    };

    await this.writeEvent(event);
  }

  /**
   * Log an agent lifecycle event
   */
  async logAgentLifecycle(data: {
    agentId: string;
    event: AgentLifecycleEvent;
    timestamp: Date;
    metadata?: any;
  }): Promise<void> {
    const eventData: AgentLifecycleData = {
      event: data.event,
      metadata: data.metadata,
    };

    const event: AuditEvent = {
      type: 'agent_lifecycle',
      timestamp: data.timestamp,
      agentId: data.agentId,
      data: eventData,
    };

    await this.writeEvent(event);
  }

  /**
   * Generic log method for custom events
   */
  async log(event: { type: AuditEventType; timestamp: string; details: any; agentId?: string }): Promise<void> {
    const fullEvent: AuditEvent = {
      type: event.type,
      timestamp: new Date(event.timestamp),
      agentId: event.agentId || 'system',
      data: event.details,
    };

    await this.writeEvent(fullEvent);
  }

  /**
   * Write an event to the log file
   */
  private async writeEvent(event: AuditEvent): Promise<void> {
    if (!this.config.security.auditLog.enabled || !this.writeStream) {
      return;
    }

    // Sanitize event data
    const sanitized = {
      ...event,
      data: this.sanitizer.sanitize(event.data),
    };

    // Write as JSONL (one JSON object per line)
    const line = JSON.stringify(sanitized) + '\n';

    return new Promise((resolve, reject) => {
      this.writeStream!.write(line, (error) => {
        if (error) reject(error);
        else resolve();
      });
    });
  }

  /**
   * Estimate token count (rough approximation: 1 token ~= 4 characters)
   */
  private estimateTokens(messages: Message[], response: string): number {
    const totalChars = messages.reduce((sum, m) => sum + m.content.length, 0) + response.length;
    return Math.ceil(totalChars / 4);
  }

  /**
   * Close the write stream
   */
  async close(): Promise<void> {
    if (!this.writeStream) {
      return;
    }

    return new Promise((resolve) => {
      this.writeStream!.end(() => resolve());
    });
  }
}
