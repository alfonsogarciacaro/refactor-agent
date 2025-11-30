import { Command } from 'commander';
import inquirer from 'inquirer';
import * as fs from 'fs/promises';
import chalk from 'chalk';
import { DEFAULT_CONFIG_TEMPLATE, DEFAULT_ENV_TEMPLATE } from '../../core/config/defaults';

/**
 * Initialize a new CodeMod Agent project
 */
export function createInitCommand(): Command {
  const command = new Command('init');

  command
    .description('Initialize a new CodeMod Agent project')
    .option('-f, --force', 'Overwrite existing configuration')
    .action(async (options) => {
      try {
        await runInit(options.force);
      } catch (error) {
        console.error(chalk.red('Error:'), error instanceof Error ? error.message : 'Unknown error');
        process.exit(1);
      }
    });

  return command;
}

async function runInit(force: boolean): Promise<void> {
  console.log(chalk.blue.bold('\n🚀 CodeMod Agent Initialization\n'));

  // Check if config already exists
  const configPath = '.codemod-agent.yml';
  const envPath = '.env';

  const configExists = await fileExists(configPath);
  const envExists = await fileExists(envPath);

  if ((configExists || envExists) && !force) {
    console.log(chalk.yellow('⚠️  Configuration files already exist:'));
    if (configExists) console.log(`   - ${configPath}`);
    if (envExists) console.log(`   - ${envPath}`);
    console.log(chalk.yellow('\nUse --force to overwrite existing files.'));
    return;
  }

  // Ask for configuration details
  const answers = await inquirer.prompt([
    {
      type: 'input',
      name: 'llmEndpoint',
      message: 'LLM API endpoint:',
      default: 'https://api.company.com/v1/chat/completions',
    },
    {
      type: 'input',
      name: 'llmModel',
      message: 'LLM model name:',
      default: 'gpt-4',
    },
    {
      type: 'input',
      name: 'projectRoot',
      message: 'Project root directory:',
      default: '.',
    },
    {
      type: 'input',
      name: 'includePattern',
      message: 'File include pattern (comma-separated):',
      default: '**/*.cs',
    },
    {
      type: 'input',
      name: 'excludePattern',
      message: 'File exclude pattern (comma-separated):',
      default: '**/bin/**,**/obj/**,**/node_modules/**',
    },
    {
      type: 'input',
      name: 'buildCommand',
      message: 'Build command:',
      default: 'dotnet build',
    },
    {
      type: 'input',
      name: 'testCommand',
      message: 'Test command:',
      default: 'dotnet test',
    },
    {
      type: 'confirm',
      name: 'enableAudit',
      message: 'Enable audit logging?',
      default: true,
    },
  ]);

  // Generate config file
  let configContent = DEFAULT_CONFIG_TEMPLATE;

  // Replace placeholders
  configContent = configContent
    .replace('https://api.company.com/v1/chat/completions', answers.llmEndpoint)
    .replace('"gpt-4"', `"${answers.llmModel}"`)
    .replace('root: "."', `root: "${answers.projectRoot}"`)
    .replace('- "**/*.cs"', answers.includePattern.split(',').map((p: string) => `    - "${p.trim()}"`).join('\n'))
    .replace('- "**/bin/**"\n    - "**/obj/**"', answers.excludePattern.split(',').map((p: string) => `    - "${p.trim()}"`).join('\n'))
    .replace('command: "dotnet build"', `command: "${answers.buildCommand}"`)
    .replace('command: "dotnet test"', `command: "${answers.testCommand}"`)
    .replace('enabled: true', `enabled: ${answers.enableAudit}`);

  // Write config file
  await fs.writeFile(configPath, configContent, 'utf-8');
  console.log(chalk.green(`\n✅ Created ${configPath}`));

  // Generate .env file
  let envContent = DEFAULT_ENV_TEMPLATE;

  // Write .env file
  await fs.writeFile(envPath, envContent, 'utf-8');
  console.log(chalk.green(`✅ Created ${envPath}`));

  // Create directories
  await fs.mkdir('.codemod-agent', { recursive: true });
  await fs.mkdir('.codemod-agent/state', { recursive: true });
  console.log(chalk.green(`✅ Created .codemod-agent directory`));

  // Add to .gitignore
  await addToGitignore();

  console.log(chalk.blue.bold('\n🎉 Initialization complete!\n'));
  console.log(chalk.gray('Next steps:'));
  console.log(chalk.gray('  1. Edit .env and add your API key'));
  console.log(chalk.gray('  2. Review .codemod-agent.yml and adjust settings'));
  console.log(chalk.gray('  3. Run "codemod-agent plan" to start planning'));
  console.log();
}

async function fileExists(filePath: string): Promise<boolean> {
  try {
    await fs.access(filePath);
    return true;
  } catch {
    return false;
  }
}

async function addToGitignore(): Promise<void> {
  const gitignorePath = '.gitignore';
  const entries = [
    '',
    '# CodeMod Agent',
    '.codemod-agent/',
    '.env',
  ].join('\n');

  try {
    const exists = await fileExists(gitignorePath);

    if (exists) {
      const content = await fs.readFile(gitignorePath, 'utf-8');

      // Check if entries already exist
      if (content.includes('.codemod-agent/') && content.includes('.env')) {
        return; // Already added
      }

      // Append entries
      await fs.appendFile(gitignorePath, entries + '\n', 'utf-8');
      console.log(chalk.green(`✅ Updated .gitignore`));
    } else {
      // Create new .gitignore
      await fs.writeFile(gitignorePath, entries.trim() + '\n', 'utf-8');
      console.log(chalk.green(`✅ Created .gitignore`));
    }
  } catch (error) {
    console.warn(chalk.yellow('⚠️  Could not update .gitignore'));
  }
}
