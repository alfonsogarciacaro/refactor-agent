// Orchestration types for batch execution and build management

export interface BuildResult {
  success: boolean;
  output: string;
  exitCode: number;
  duration: number;
}

export interface BuildError {
  file: string;
  line: number;
  column: number;
  code: string;
  message: string;
  severity: 'error' | 'warning';
}

export interface BatchResult {
  batchId: string;
  filesProcessed: string[];
  buildSuccess: boolean;
  errors: Map<string, BuildError[]>;
  attempts: number;
  duration: number;
}

export interface ExecutionPlan {
  batches: string[][];
  totalFiles: number;
  batchSize: number;
}
