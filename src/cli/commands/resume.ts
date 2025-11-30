import { Command } from 'commander';
import chalk from 'chalk';
import ora from 'ora';
import * as fs from 'fs/promises';
import { loadConfig } from '../../core/config/loader';
import { LLMClient } from '../../core/llm/client';
import { PromptBuilder } from '../../core/llm/prompt-builder';
import { ToolExecutor } from '../../core/tools/executor';
import { Sandbox } from '../../core/tools/sandbox';
import { BatchManager } from '../../core/orchestration/batch-manager';
import { BuildRunner } from '../../core/orchestration/build-runner';
import { StateManager } from '../../core/agent/state-manager';
import { AuditLogger } from '../../core/audit/logger';
import type { ConversionPlan } from '../../types/agent';

/**
 * Resume execution from checkpoint
 */
export function createResumeCommand(): Command {
  const command = new Command('resume');

  command
    .description('Resume execution from last checkpoint')
    .option('-c, --config <path>', 'Path to config file', '.codemod-agent.yml')
    .option('-p, --plan <path>', 'Path to plan file', '.codemod-agent/plan.json')
    .action(async (options) => {
      try {
        await runResume(options.config, options.plan);
      } catch (error) {
        console.error(chalk.red('Error:'), error instanceof Error ? error.message : 'Unknown error');
        process.exit(1);
      }
    });

  return command;
}

async function runResume(configPath: string, planPath: string): Promise<void> {
  console.log(chalk.blue.bold('\n↻  CodeMod Agent - Resume Mode\n'));

  // Load configuration
  const spinner = ora('Loading configuration...').start();
  const config = await loadConfig(configPath);
  spinner.succeed('Configuration loaded');

  // Check for checkpoint
  const stateManager = new StateManager(config);
  await stateManager.initialize();

  const hasCheckpoint = await stateManager.hasCheckpoint();

  if (!hasCheckpoint) {
    spinner.fail('No checkpoint found');
    console.log(chalk.yellow('\n⚠️  No checkpoint file found.'));
    console.log(chalk.gray('Run "codemod-agent execute" to start a new conversion.'));
    return;
  }

  // Load checkpoint info
  const checkpointInfo = await stateManager.getCheckpointInfo();

  if (checkpointInfo) {
    console.log(chalk.gray(`\nCheckpoint found:`));
    console.log(chalk.gray(`  Batch: ${checkpointInfo.batchId}`));
    console.log(chalk.gray(`  Time: ${checkpointInfo.timestamp.toLocaleString()}`));
    console.log(chalk.gray(`  States: ${checkpointInfo.stateCount}`));
    console.log();
  }

  // Load plan
  spinner.start('Loading conversion plan...');
  const planContent = await fs.readFile(planPath, 'utf-8');
  const plan: ConversionPlan = JSON.parse(planContent);
  spinner.succeed('Plan loaded');

  // Initialize components
  const sandbox = new Sandbox(
    config.security.sandbox.allowedPaths,
    config.security.sandbox.deniedPaths,
    config.security.sandbox.forbiddenPatterns
  );

  const toolExecutor = new ToolExecutor(config, sandbox);
  const llmClient = new LLMClient({ config: config.llm });
  const promptBuilder = new PromptBuilder();
  const buildRunner = new BuildRunner(config);

  // Initialize audit logger
  let auditLogger: AuditLogger | undefined;
  if (config.security.auditLog.enabled) {
    auditLogger = new AuditLogger(config);
    await auditLogger.initialize();
  }

  // Create batch manager
  const batchManager = new BatchManager(
    config,
    llmClient,
    toolExecutor,
    promptBuilder,
    buildRunner,
    stateManager,
    {
      onBatchStart: async (batchId, files) => {
        console.log(chalk.blue(`\n📦 Resuming ${batchId} (${files.length} files)`));
      },
      onBatchComplete: async (result) => {
        console.log(chalk.gray(`  Processed ${result.filesProcessed.length} files`));
        if (result.buildSuccess) {
          console.log(chalk.green(`  ✅ Build succeeded`));
        } else {
          console.log(chalk.red(`  ❌ Build failed`));
        }
      },
      onFileProgress: async (file, message) => {
        console.log(chalk.gray(`    ${file}: ${message}`));
      },
    },
    auditLogger
  );

  // Resume execution
  try {
    spinner.start('Resuming execution...');

    const results = await batchManager.resume(plan.instructions, plan.examples);

    spinner.succeed('Resume complete');

    console.log(chalk.blue.bold('\n📊 Summary\n'));
    console.log(chalk.gray(`Batches completed: ${results.length}`));

    const allSucceeded = results.every(r => r.buildSuccess);

    if (allSucceeded) {
      console.log(chalk.green.bold('\n🎉 All conversions completed successfully!'));

      // Clean up checkpoint
      await stateManager.deleteCheckpoint();
      console.log(chalk.gray('Checkpoint removed'));
    } else {
      console.log(chalk.yellow.bold('\n⚠️  Some conversions still failing'));
      console.log(chalk.gray('Run "codemod-agent resume" again to retry'));
    }

  } catch (error) {
    spinner.fail('Resume failed');
    throw error;
  } finally {
    if (auditLogger) {
      await auditLogger.close();
    }
  }

  console.log();
}
