// Agent state and conversation types

export type AgentStatus = 'idle' | 'running' | 'waiting' | 'completed' | 'failed';
export type AgentType = 'main' | 'file';
export type MessageRole = 'system' | 'user' | 'assistant';

export interface AgentState {
  id: string;
  type: AgentType;
  status: AgentStatus;

  // Conversation history
  messages: Message[];

  // For file agents
  assignedFile?: string;
  instructions?: string;
  examples?: Example[];

  // Progress tracking
  attempts: number;
  maxAttempts: number;
  lastError?: string;

  // Timestamps
  createdAt: Date;
  startedAt?: Date;
  completedAt?: Date;

  // Checkpointing
  checkpointId?: string;
}

export interface Message {
  role: MessageRole;
  content: string;
  timestamp: Date;
  tokenCount?: number;
}

export interface Example {
  before: string;
  after: string;
  language: string;
  description?: string;
}

export interface ConversionPlan {
  files: string[];
  instructions: string;
  examples: Example[];
  sourceFramework?: string;
  targetFramework?: string;
}

export interface AgentCheckpoint {
  id: string;
  batchId: string;
  timestamp: Date;
  states: AgentState[];
}

// LLM-specific types
export interface LLMMessage {
  role: MessageRole;
  content: string;
}

export interface LLMResponse {
  content: string;
  model: string;
  usage?: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
}

export interface LLMConfig {
  endpoint: string;
  model: string;
  apiKey: string;
  timeout?: number;
  maxRetries?: number;
  temperature?: number;
  maxTokens?: number;
}
