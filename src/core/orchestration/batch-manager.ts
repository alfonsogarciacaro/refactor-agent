import type { Config } from '../../types/config';
import type { ExecutionPlan, BatchResult, BuildError } from '../../types/orchestration';
import type { FileAgentTask } from '../agent/file-agent';
import type { Example } from '../../types/agent';
import { FileAgent, FileAgentCallbacks } from '../agent/file-agent';
import { LLMClient } from '../llm/client';
import { ToolExecutor } from '../tools/executor';
import { PromptBuilder } from '../llm/prompt-builder';
import { BuildRunner } from './build-runner';
import { AuditLogger } from '../audit/logger';
import { StateManager } from '../agent/state-manager';

export interface BatchManagerCallbacks {
  onBatchStart?: (batchId: string, files: string[]) => void | Promise<void>;
  onBatchComplete?: (result: BatchResult) => void | Promise<void>;
  onFileProgress?: (file: string, message: string) => void | Promise<void>;
  onFileComplete?: (file: string, success: boolean) => void | Promise<void>;
  onBuildResult?: (success: boolean, output: string) => void | Promise<void>;
}

/**
 * Manages batch execution of file conversions with build/test feedback
 */
export class BatchManager {
  constructor(
    private config: Config,
    private llmClient: LLMClient,
    private toolExecutor: ToolExecutor,
    private promptBuilder: PromptBuilder,
    private buildRunner: BuildRunner,
    private stateManager: StateManager,
    private callbacks: BatchManagerCallbacks = {},
    private auditLogger?: AuditLogger
  ) {}

  /**
   * Create an execution plan from file list
   */
  createExecutionPlan(files: string[]): ExecutionPlan {
    const batchSize = this.config.orchestration.batchSize;
    const batches: string[][] = [];

    for (let i = 0; i < files.length; i += batchSize) {
      batches.push(files.slice(i, i + batchSize));
    }

    return {
      batches,
      totalFiles: files.length,
      batchSize,
    };
  }

  /**
   * Execute a batch of file conversions
   */
  async executeBatch(
    batchId: string,
    files: string[],
    instructions: string,
    examples?: Example[]
  ): Promise<BatchResult> {
    const startTime = Date.now();
    const filesProcessed: string[] = [];
    const errors = new Map<string, BuildError[]>();
    let attempts = 0;
    const maxRetries = this.config.orchestration.maxRetriesPerFile;

    await this.callbacks.onBatchStart?.(batchId, files);

    // Process files concurrently (up to maxConcurrentAgents)
    const maxConcurrent = this.config.orchestration.maxConcurrentAgents;
    const fileAgents = new Map<string, FileAgent>();

    // Create agents for all files
    for (const file of files) {
      const task: FileAgentTask = {
        filePath: file,
        instructions,
        examples,
      };

      const callbacks: FileAgentCallbacks = {
        onProgress: async (message) => {
          await this.callbacks.onFileProgress?.(file, message);
        },
        onError: async (error) => {
          await this.callbacks.onFileProgress?.(file, `Error: ${error}`);
        },
        onComplete: async () => {
          await this.callbacks.onFileComplete?.(file, true);
        },
      };

      const agent = await FileAgent.create(
        this.config.project.root,
        task,
        this.llmClient,
        this.toolExecutor,
        this.promptBuilder,
        callbacks,
        this.auditLogger
      );

      fileAgents.set(file, agent);
    }

    // Execute conversions in parallel (limited concurrency)
    const executeFile = async (file: string): Promise<boolean> => {
      const agent = fileAgents.get(file)!;
      return await agent.convert();
    };

    // Process in chunks of maxConcurrent
    for (let i = 0; i < files.length; i += maxConcurrent) {
      const chunk = files.slice(i, i + maxConcurrent);
      const results = await Promise.all(chunk.map(f => executeFile(f)));

      // Track which files completed successfully
      chunk.forEach((file, index) => {
        if (results[index]) {
          filesProcessed.push(file);
        }
      });
    }

    // Run build after all conversions
    attempts++;
    const buildResult = await this.buildRunner.runBuild();

    await this.callbacks.onBuildResult?.(buildResult.success, buildResult.output);

    // If build failed, retry files with errors
    let buildSuccess = buildResult.success;

    while (!buildSuccess && attempts < maxRetries) {
      // Parse build errors
      const buildErrors = this.buildRunner.parseErrors(buildResult.output);

      // Group errors by file
      const errorsByFile = new Map<string, BuildError[]>();
      for (const error of buildErrors) {
        if (!errorsByFile.has(error.file)) {
          errorsByFile.set(error.file, []);
        }
        errorsByFile.get(error.file)!.push(error);
      }

      // Retry files that have errors
      const filesToRetry = Array.from(errorsByFile.keys()).filter(f =>
        files.includes(f)
      );

      if (filesToRetry.length === 0) {
        // Build failed but no errors in our files - can't fix
        break;
      }

      await this.callbacks.onFileProgress?.(
        filesToRetry.join(', '),
        `Retrying ${filesToRetry.length} file(s) with build errors`
      );

      // Retry each file with build error feedback
      for (const file of filesToRetry) {
        const agent = fileAgents.get(file)!;
        const fileErrors = errorsByFile.get(file)!;
        const errorMessage = fileErrors
          .map(e => `Line ${e.line}: ${e.message}`)
          .join('\n');

        await agent.retryWithBuildError(errorMessage);
      }

      // Run build again
      attempts++;
      const retryBuildResult = await this.buildRunner.runBuild();

      buildSuccess = retryBuildResult.success;
      await this.callbacks.onBuildResult?.(buildSuccess, retryBuildResult.output);

      if (buildSuccess) {
        break;
      }

      // Update errors map
      for (const [file, errs] of errorsByFile) {
        errors.set(file, errs);
      }
    }

    const duration = Date.now() - startTime;

    const result: BatchResult = {
      batchId,
      filesProcessed,
      buildSuccess,
      errors,
      attempts,
      duration,
    };

    await this.callbacks.onBatchComplete?.(result);

    // Save checkpoint
    const states = Array.from(fileAgents.values()).map(a => a.getState());
    await this.stateManager.createCheckpoint(batchId, states);

    return result;
  }

  /**
   * Execute all batches in sequence
   */
  async executeAll(
    files: string[],
    instructions: string,
    examples?: Example[]
  ): Promise<BatchResult[]> {
    const plan = this.createExecutionPlan(files);
    const results: BatchResult[] = [];

    for (let i = 0; i < plan.batches.length; i++) {
      const batchId = `batch-${i + 1}`;
      const batch = plan.batches[i];

      const result = await this.executeBatch(batchId, batch, instructions, examples);
      results.push(result);

      // If batch failed and we've exhausted retries, stop
      if (!result.buildSuccess && result.attempts >= this.config.orchestration.maxRetriesPerFile) {
        break;
      }
    }

    return results;
  }

  /**
   * Resume from checkpoint
   */
  async resume(instructions: string, examples?: Example[]): Promise<BatchResult[]> {
    const checkpoint = await this.stateManager.loadCheckpoint();

    if (!checkpoint) {
      throw new Error('No checkpoint found to resume from');
    }

    // Find which files were not yet completed
    const completedFiles = checkpoint.states
      .filter(s => s.status === 'completed')
      .map(s => s.assignedFile)
      .filter((f): f is string => f !== undefined);

    // Get all files from the original plan (would need to be stored in checkpoint)
    // For now, assume we can extract from states
    const allFiles = checkpoint.states
      .map(s => s.assignedFile)
      .filter((f): f is string => f !== undefined);

    const remainingFiles = allFiles.filter(f => !completedFiles.includes(f));

    if (remainingFiles.length === 0) {
      return [];
    }

    // Continue with remaining files
    return await this.executeAll(remainingFiles, instructions, examples);
  }
}
