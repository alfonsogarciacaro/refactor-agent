import { Command } from 'commander';
import inquirer from 'inquirer';
import chalk from 'chalk';
import ora from 'ora';
import { loadConfig } from '../../core/config/loader';
import { LLMClient } from '../../core/llm/client';
import { PromptBuilder } from '../../core/llm/prompt-builder';
import { ToolExecutor } from '../../core/tools/executor';
import { Sandbox } from '../../core/tools/sandbox';
import { MainAgent } from '../../core/agent/main-agent';
import { AuditLogger } from '../../core/audit/logger';
import * as readline from 'readline';

/**
 * Interactive planning command
 */
export function createPlanCommand(): Command {
  const command = new Command('plan');

  command
    .description('Interactive planning session with the agent')
    .option('-c, --config <path>', 'Path to config file', '.codemod-agent.yml')
    .action(async (options) => {
      try {
        await runPlan(options.config);
      } catch (error) {
        console.error(chalk.red('Error:'), error instanceof Error ? error.message : 'Unknown error');
        process.exit(1);
      }
    });

  return command;
}

async function runPlan(configPath: string): Promise<void> {
  console.log(chalk.blue.bold('\n📋 CodeMod Agent - Planning Mode\n'));

  // Load configuration
  const spinner = ora('Loading configuration...').start();
  const config = await loadConfig(configPath);
  spinner.succeed('Configuration loaded');

  // Initialize components
  const sandbox = new Sandbox(
    config.security.sandbox.allowedPaths,
    config.security.sandbox.deniedPaths,
    config.security.sandbox.forbiddenPatterns
  );

  const toolExecutor = new ToolExecutor(config, sandbox);
  const llmClient = new LLMClient({
    config: config.llm,
  });

  const promptBuilder = new PromptBuilder();

  // Initialize audit logger
  let auditLogger: AuditLogger | undefined;
  if (config.security.auditLog.enabled) {
    auditLogger = new AuditLogger(config);
    await auditLogger.initialize();
  }

  // Ask for task description
  const { taskDescription } = await inquirer.prompt([
    {
      type: 'input',
      name: 'taskDescription',
      message: 'Describe the code modernization task:',
      validate: (input: string) => input.trim().length > 0 || 'Task description is required',
    },
  ]);

  console.log();

  // Create main agent
  const agent = await MainAgent.create(
    config.project.root,
    taskDescription,
    llmClient,
    toolExecutor,
    promptBuilder,
    {
      onThoughts: async (thoughts) => {
        console.log(chalk.gray('\n💭 Agent:'));
        console.log(chalk.gray(thoughts));
        console.log();
      },
      onQuestion: async (question) => {
        console.log(chalk.cyan('\n🤖 Agent:'));
        console.log(question);
        console.log();

        // Get user response
        const rl = readline.createInterface({
          input: process.stdin,
          output: process.stdout,
        });

        return new Promise<string>((resolve) => {
          rl.question(chalk.green('👤 You: '), (answer) => {
            rl.close();
            resolve(answer);
          });
        });
      },
      onComplete: async () => {
        console.log(chalk.green.bold('\n✅ Planning complete!'));
      },
    },
    auditLogger
  );

  // Start conversation
  const agentSpinner = ora('Agent is thinking...').start();

  try {
    await agent.run();

    // Agent stopped - either complete or waiting for input
    agentSpinner.stop();

    // Interactive loop
    while (!agent.isComplete() && !agent.isFailed()) {
      // Wait for user input
      const rl = readline.createInterface({
        input: process.stdin,
        output: process.stdout,
      });

      const userInput = await new Promise<string>((resolve) => {
        rl.question(chalk.green('\n👤 You: '), (answer) => {
          rl.close();
          resolve(answer);
        });
      });

      if (!userInput.trim()) {
        continue;
      }

      // Continue conversation
      agentSpinner.start('Agent is thinking...');
      await agent.continueWith(userInput);
      agentSpinner.stop();
    }

    // Try to extract plan
    const plan = agent.extractPlan();

    if (plan) {
      console.log(chalk.blue.bold('\n📄 Extracted Plan:\n'));
      console.log(chalk.gray('Files to convert:'));
      plan.files.forEach(f => console.log(chalk.gray(`  - ${f}`)));
      console.log();

      if (plan.instructions) {
        console.log(chalk.gray('Instructions:'));
        console.log(chalk.gray(plan.instructions));
        console.log();
      }

      // Ask if user wants to save and execute
      const { shouldSave } = await inquirer.prompt([
        {
          type: 'confirm',
          name: 'shouldSave',
          message: 'Save this plan and proceed to execution?',
          default: false,
        },
      ]);

      if (shouldSave) {
        // Save plan to file
        const planData = JSON.stringify(plan, null, 2);
        const fs = await import('fs/promises');
        await fs.writeFile('.codemod-agent/plan.json', planData, 'utf-8');
        console.log(chalk.green('\n✅ Plan saved to .codemod-agent/plan.json'));
        console.log(chalk.gray('\nNext: Run "codemod-agent execute" to start conversion'));
      }
    } else {
      console.log(chalk.yellow('\n⚠️  No plan could be extracted from the conversation.'));
      console.log(chalk.gray('The conversation history has been saved in the audit log.'));
    }

  } catch (error) {
    agentSpinner.fail('Agent encountered an error');
    throw error;
  } finally {
    if (auditLogger) {
      await auditLogger.close();
    }
  }

  console.log();
}
