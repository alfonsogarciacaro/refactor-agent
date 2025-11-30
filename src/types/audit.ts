// Audit logging types

export type AuditEventType = 'llm_interaction' | 'file_edit' | 'tool_execution' | 'agent_lifecycle' | 'llm_request' | 'llm_response' | 'custom';

export interface AuditEvent {
  type: AuditEventType;
  timestamp: Date;
  agentId: string;
  data: any;
}

export interface LLMInteractionData {
  messageCount: number;
  tokenEstimate: number;
}

export interface FileEditData {
  file: string;
  editsCount: number;
  success: boolean;
}

export interface ToolExecutionData {
  tool: string;
  success: boolean;
  executionTime: number;
  error?: string;
}

export type AgentLifecycleEvent = 'created' | 'started' | 'completed' | 'failed' | 'resumed';

export interface AgentLifecycleData {
  event: AgentLifecycleEvent;
  metadata?: any;
}
