// Configuration types - these match the Zod schema that will be defined in core/config/schema.ts

export interface Config {
  llm: LLMConfig;
  project: ProjectConfig;
  security: SecurityConfig;
  buildTest: BuildTestConfig;
  orchestration: OrchestrationConfig;
  agents: AgentsConfig;
  tools: ToolsConfig;
}

export interface LLMConfig {
  endpoint: string;
  model: string;
  apiKey: string;
  timeout: number;
  maxRetries: number;
  temperature: number;
  maxTokens: number;
}

export interface ProjectConfig {
  root: string;
  additionalRoots?: string[];  // Additional project directories (e.g., multiple repos)
  include: string[];
  exclude: string[];
}

export interface SecurityConfig {
  sandbox: SandboxConfig;
  auditLog: AuditLogConfig;
}

export interface SandboxConfig {
  enabled: boolean;
  allowedPaths: string[];
  deniedPaths: string[];
  forbiddenPatterns: string[];
}

export interface AuditLogConfig {
  enabled: boolean;
  path: string;
  logLevel: 'minimal' | 'standard' | 'detailed';
  redactSecrets: boolean;
}

export interface BuildTestConfig {
  build: CommandConfig;
  test: CommandConfig;
  errorPatterns: ErrorPatternConfig[];
}

export interface CommandConfig {
  command: string;
  workingDir: string;
  timeout: number;
}

export interface ErrorPatternConfig {
  pattern: string;
  type: string;
}

export interface OrchestrationConfig {
  batchSize: number;
  maxConcurrentAgents: number;
  maxRetriesPerFile: number;
  checkpointInterval: number;
  stateDir: string;
  checkpointPath: string;
}

export interface AgentsConfig {
  main: AgentTemplateConfig;
  file: AgentTemplateConfig;
}

export interface AgentTemplateConfig {
  systemPromptTemplate: string;
  maxTurns: number;
  contextWindow?: number;
}

export interface ToolsConfig {
  enabled: string[];
  limits: ToolsLimitsConfig;
}

export interface ToolsLimitsConfig {
  read_file: {
    maxFileSize: number;
    allowedExtensions: string[];
  };
  edit_file: {
    backupEnabled: boolean;
    backupDir: string;
  };
  grep: {
    maxResults: number;
  };
  list_dir: {
    maxDepth: number;
  };
}
