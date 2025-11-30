import { Command } from 'commander';
import inquirer from 'inquirer';
import chalk from 'chalk';
import ora, { Ora } from 'ora';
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
import type { BatchResult } from '../../types/orchestration';

/**
 * Execute conversion based on saved plan
 */
export function createExecuteCommand(): Command {
  const command = new Command('execute');

  command
    .description('Execute code conversion based on saved plan')
    .option('-c, --config <path>', 'Path to config file', '.codemod-agent.yml')
    .option('-p, --plan <path>', 'Path to plan file', '.codemod-agent/plan.json')
    .option('--dry-run', 'Simulate execution without making changes')
    .action(async (options) => {
      try {
        await runExecute(options.config, options.plan, options.dryRun);
      } catch (error) {
        console.error(chalk.red('Error:'), error instanceof Error ? error.message : 'Unknown error');
        process.exit(1);
      }
    });

  return command;
}

async function runExecute(
  configPath: string,
  planPath: string,
  dryRun: boolean
): Promise<void> {
  console.log(chalk.blue.bold('\n⚙️  CodeMod Agent - Execution Mode\n'));

  if (dryRun) {
    console.log(chalk.yellow('🔍 DRY RUN MODE - No changes will be made\n'));
  }

  // Load configuration
  const spinner = ora('Loading configuration...').start();
  const config = await loadConfig(configPath);
  spinner.succeed('Configuration loaded');

  // Load plan
  spinner.start('Loading conversion plan...');
  const planContent = await fs.readFile(planPath, 'utf-8');
  const plan: ConversionPlan = JSON.parse(planContent);
  spinner.succeed(`Plan loaded: ${plan.files.length} files to convert`);

  if (plan.files.length === 0) {
    console.log(chalk.yellow('\n⚠️  No files to convert in plan'));
    return;
  }

  // Confirm execution
  console.log(chalk.gray('\nFiles to be converted:'));
  plan.files.slice(0, 10).forEach(f => console.log(chalk.gray(`  - ${f}`)));
  if (plan.files.length > 10) {
    console.log(chalk.gray(`  ... and ${plan.files.length - 10} more`));
  }
  console.log();

  const { confirm } = await inquirer.prompt([
    {
      type: 'confirm',
      name: 'confirm',
      message: `Proceed with conversion of ${plan.files.length} file(s)?`,
      default: false,
    },
  ]);

  if (!confirm) {
    console.log(chalk.yellow('\n❌ Execution cancelled'));
    return;
  }

  console.log();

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
  const stateManager = new StateManager(config);

  await stateManager.initialize();

  // Initialize audit logger
  let auditLogger: AuditLogger | undefined;
  if (config.security.auditLog.enabled) {
    auditLogger = new AuditLogger(config);
    await auditLogger.initialize();
  }

  // Create batch manager
  let currentBatchSpinner: Ora | undefined;
  let filesCompleted = 0;
  let filesFailed = 0;

  const batchManager = new BatchManager(
    config,
    llmClient,
    toolExecutor,
    promptBuilder,
    buildRunner,
    stateManager,
    {
      onBatchStart: async (batchId, files) => {
        console.log(chalk.blue(`\n📦 Starting ${batchId} (${files.length} files)`));
        currentBatchSpinner = ora('Processing batch...').start();
      },
      onBatchComplete: async (result: BatchResult) => {
        if (currentBatchSpinner) {
          currentBatchSpinner.succeed(
            `Batch complete: ${result.filesProcessed.length} files processed in ${Math.round(result.duration / 1000)}s`
          );
        }

        filesCompleted += result.filesProcessed.length;

        if (!result.buildSuccess) {
          console.log(chalk.red(`  ❌ Build failed after ${result.attempts} attempt(s)`));
          if (result.errors.size > 0) {
            console.log(chalk.red(`  ${result.errors.size} file(s) with errors`));
          }
          filesFailed += result.filesProcessed.length;
        } else {
          console.log(chalk.green(`  ✅ Build succeeded`));
        }
      },
      onFileProgress: async (file, message) => {
        if (currentBatchSpinner) {
          currentBatchSpinner.text = `${file}: ${message}`;
        }
      },
      onFileComplete: async (file, success) => {
        if (currentBatchSpinner) {
          currentBatchSpinner.text = success ? `✓ ${file}` : `✗ ${file}`;
        }
      },
      onBuildResult: async (success, output) => {
        if (!success) {
          // Show first few lines of build output
          const lines = output.split('\n').slice(0, 5);
          console.log(chalk.gray('\n  Build output:'));
          lines.forEach(line => console.log(chalk.gray(`    ${line}`)));
          if (output.split('\n').length > 5) {
            console.log(chalk.gray('    ...'));
          }
        }
      },
    },
    auditLogger
  );

  // Execute all batches
  try {
    const results = await batchManager.executeAll(
      plan.files,
      plan.instructions,
      plan.examples
    );

    // Summary
    console.log(chalk.blue.bold('\n📊 Execution Summary\n'));
    console.log(chalk.gray(`Total batches: ${results.length}`));
    console.log(chalk.gray(`Files processed: ${filesCompleted}/${plan.files.length}`));
    console.log(chalk.gray(`Files failed: ${filesFailed}`));
    console.log();

    const allSucceeded = results.every(r => r.buildSuccess);

    if (allSucceeded) {
      console.log(chalk.green.bold('🎉 All conversions completed successfully!'));
      console.log(chalk.gray('\nNext steps:'));
      console.log(chalk.gray('  1. Review the changes with git diff'));
      console.log(chalk.gray('  2. Run tests to verify functionality'));
      console.log(chalk.gray('  3. Commit the changes when satisfied'));
    } else {
      console.log(chalk.yellow.bold('⚠️  Some conversions failed'));
      console.log(chalk.gray('\nCheck the audit log for details:'));
      console.log(chalk.gray(`  ${config.security.auditLog.path}`));
      console.log(chalk.gray('\nYou can resume with:'));
      console.log(chalk.gray('  codemod-agent resume'));
    }

  } catch (error) {
    if (currentBatchSpinner) {
      currentBatchSpinner.fail('Execution failed');
    }
    throw error;
  } finally {
    if (auditLogger) {
      await auditLogger.close();
    }
  }

  console.log();
}
