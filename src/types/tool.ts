// Tool definition and execution types

export type ParameterType = 'string' | 'number' | 'boolean' | 'array' | 'object';

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: ParameterDefinition[];
  example: Record<string, any>;
}

export interface ParameterDefinition {
  name: string;
  type: ParameterType;
  required: boolean;
  description: string;
  schema?: any;
}

export interface ToolExecutionContext {
  projectRoot: string;
  currentFile?: string;
  agent: {
    id: string;
    type: 'main' | 'file';
  };
}

export interface ToolResult {
  success: boolean;
  data?: any;
  error?: string;
  metadata?: {
    executionTime: number;
    filesAccessed: string[];
  };
}

export interface ToolCall {
  tool: string;
  parameters: Record<string, any>;
}

// Edit operation for edit_file tool
export interface EditOperation {
  search: string;
  replace: string;
  occurrence?: number; // Which occurrence to replace (default: 1)
}
