import { Command } from 'commander';
import chalk from 'chalk';
import * as fs from 'fs/promises';
import { loadConfig } from '../../core/config/loader';

/**
 * View audit log
 */
export function createAuditCommand(): Command {
  const command = new Command('audit');

  command
    .description('View audit log')
    .option('-c, --config <path>', 'Path to config file', '.codemod-agent.yml')
    .option('-n, --lines <number>', 'Number of lines to show', '50')
    .option('--all', 'Show entire audit log')
    .action(async (options) => {
      try {
        await runAudit(options.config, options.all ? -1 : parseInt(options.lines, 10));
      } catch (error) {
        console.error(chalk.red('Error:'), error instanceof Error ? error.message : 'Unknown error');
        process.exit(1);
      }
    });

  return command;
}

async function runAudit(configPath: string, lines: number): Promise<void> {
  console.log(chalk.blue.bold('\n📜 Audit Log\n'));

  // Load configuration
  const config = await loadConfig(configPath);

  if (!config.security.auditLog.enabled) {
    console.log(chalk.yellow('⚠️  Audit logging is disabled in configuration'));
    return;
  }

  const auditLogPath = config.security.auditLog.path;

  // Check if audit log exists
  try {
    await fs.access(auditLogPath);
  } catch {
    console.log(chalk.yellow(`⚠️  Audit log not found: ${auditLogPath}`));
    console.log(chalk.gray('No events have been logged yet.'));
    return;
  }

  // Read audit log
  const content = await fs.readFile(auditLogPath, 'utf-8');
  const allLines = content.trim().split('\n').filter(l => l.trim());

  if (allLines.length === 0) {
    console.log(chalk.gray('Audit log is empty'));
    return;
  }

  // Show requested number of lines
  const linesToShow = lines < 0 ? allLines : allLines.slice(-lines);

  console.log(chalk.gray(`Showing ${linesToShow.length} of ${allLines.length} events:\n`));

  // Parse and format each event
  for (const line of linesToShow) {
    try {
      const event = JSON.parse(line);
      formatEvent(event);
    } catch {
      console.log(chalk.gray(line));
    }
  }

  if (lines > 0 && allLines.length > lines) {
    console.log(chalk.gray(`\n... and ${allLines.length - lines} more events`));
    console.log(chalk.gray('Use --all to see the complete log'));
  }

  console.log();
}

function formatEvent(event: any): void {
  const timestamp = new Date(event.timestamp).toLocaleTimeString();
  const type = event.type;
  const agentId = event.agentId || 'system';

  let summary = '';

  switch (type) {
    case 'llm_request':
      summary = `LLM request (${event.details.model || 'unknown'})`;
      break;

    case 'llm_response':
      summary = `LLM response (${event.details.tokensUsed || '?'} tokens, ${event.details.duration || '?'}ms)`;
      break;

    case 'llm_interaction':
      summary = `LLM interaction (${event.data.messageCount} messages)`;
      break;

    case 'tool_execution':
      const status = event.data.success ? '✓' : '✗';
      summary = `${status} Tool: ${event.data.tool} (${event.data.executionTime}ms)`;
      if (event.data.error) {
        summary += chalk.red(` - Error: ${event.data.error}`);
      }
      break;

    case 'file_edit':
      const editStatus = event.data.success ? '✓' : '✗';
      summary = `${editStatus} Edited: ${event.data.file} (${event.data.editsCount} edits)`;
      break;

    case 'agent_lifecycle':
      summary = `Agent ${event.data.event}: ${agentId}`;
      if (event.data.metadata) {
        const meta = Object.entries(event.data.metadata)
          .map(([k, v]) => `${k}=${v}`)
          .join(', ');
        summary += ` (${meta})`;
      }
      break;

    default:
      summary = `${type}`;
  }

  const color = event.data?.success === false || event.data?.event === 'failed'
    ? chalk.red
    : chalk.gray;

  console.log(color(`[${timestamp}] ${summary}`));
}
