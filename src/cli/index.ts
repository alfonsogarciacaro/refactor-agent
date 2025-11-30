#!/usr/bin/env node

import { Command } from 'commander';
import chalk from 'chalk';
import { createInitCommand } from './commands/init';
import { createPlanCommand } from './commands/plan';
import { createExecuteCommand } from './commands/execute';
import { createResumeCommand } from './commands/resume';
import { createAuditCommand } from './commands/audit';

// Read package.json for version
const packageJson = require('../../package.json');

const program = new Command();

program
  .name('codemod-agent')
  .description('AI-powered code modernization with strict security controls')
  .version(packageJson.version);

// Add commands
program.addCommand(createInitCommand());
program.addCommand(createPlanCommand());
program.addCommand(createExecuteCommand());
program.addCommand(createResumeCommand());
program.addCommand(createAuditCommand());

// Global error handler
process.on('unhandledRejection', (error) => {
  console.error(chalk.red('\n❌ Unhandled error:'), error);
  process.exit(1);
});

process.on('SIGINT', () => {
  console.log(chalk.yellow('\n\n⚠️  Process interrupted by user'));
  process.exit(130);
});

// Parse command line arguments
program.parse(process.argv);

// Show help if no command provided
if (!process.argv.slice(2).length) {
  program.outputHelp();
}
