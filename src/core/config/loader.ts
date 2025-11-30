import * as fs from 'fs/promises';
import * as path from 'path';
import * as yaml from 'yaml';
import { validateConfig, type Config } from './schema';

export class ConfigLoader {
  /**
   * Load and validate configuration from a file
   */
  async load(configPath?: string): Promise<Config> {
    const resolvedPath = configPath || await this.findConfigFile();

    // Read file
    const content = await fs.readFile(resolvedPath, 'utf-8');

    // Parse YAML
    const rawConfig = yaml.parse(content);

    // Substitute environment variables
    const substituted = this.substituteEnvVars(rawConfig);

    // Validate with Zod
    const validated = validateConfig(substituted);

    // Resolve relative paths to absolute
    const resolved = this.resolvePaths(validated, path.dirname(resolvedPath));

    return resolved;
  }

  /**
   * Find configuration file in current directory
   */
  private async findConfigFile(): Promise<string> {
    const candidates = [
      '.codemod-agent.yml',
      '.codemod-agent.yaml',
      'codemod-agent.config.yml',
      'codemod-agent.config.yaml',
    ];

    for (const candidate of candidates) {
      try {
        await fs.access(candidate);
        return candidate;
      } catch {
        // File doesn't exist, try next
      }
    }

    throw new Error(
      `No configuration file found. Tried: ${candidates.join(', ')}\n` +
      'Run "codemod-agent init" to create a default configuration file.'
    );
  }

  /**
   * Recursively substitute environment variables in format ${VAR_NAME}
   */
  private substituteEnvVars(obj: any): any {
    if (typeof obj === 'string') {
      // Replace ${VAR_NAME} with process.env.VAR_NAME
      return obj.replace(/\$\{([^}]+)\}/g, (match, varName) => {
        // Special case: PROJECT_ROOT is resolved later
        if (varName === 'PROJECT_ROOT') {
          return match; // Keep as-is for now
        }

        const value = process.env[varName];
        if (value === undefined) {
          throw new Error(
            `Environment variable ${varName} is not defined. ` +
            `Referenced in config: ${match}`
          );
        }
        return value;
      });
    }

    if (Array.isArray(obj)) {
      return obj.map(item => this.substituteEnvVars(item));
    }

    if (typeof obj === 'object' && obj !== null) {
      const result: any = {};
      for (const [key, value] of Object.entries(obj)) {
        result[key] = this.substituteEnvVars(value);
      }
      return result;
    }

    return obj;
  }

  /**
   * Resolve relative paths to absolute paths
   */
  private resolvePaths(config: Config, baseDir: string): Config {
    // Resolve project root
    const projectRoot = path.resolve(baseDir, config.project.root);

    // Substitute ${PROJECT_ROOT} now that we know the value
    const resolveProjectRoot = (str: string) =>
      str.replace(/\$\{PROJECT_ROOT\}/g, projectRoot);

    return {
      ...config,
      project: {
        ...config.project,
        root: projectRoot,
      },
      security: {
        ...config.security,
        sandbox: {
          ...config.security.sandbox,
          allowedPaths: config.security.sandbox.allowedPaths.map(p =>
            path.resolve(baseDir, resolveProjectRoot(p))
          ),
          deniedPaths: config.security.sandbox.deniedPaths.map(p =>
            path.resolve(baseDir, resolveProjectRoot(p))
          ),
        },
        auditLog: {
          ...config.security.auditLog,
          path: path.resolve(baseDir, config.security.auditLog.path),
        },
      },
      buildTest: {
        ...config.buildTest,
        build: {
          ...config.buildTest.build,
          workingDir: path.resolve(baseDir, config.buildTest.build.workingDir),
        },
        test: {
          ...config.buildTest.test,
          workingDir: path.resolve(baseDir, config.buildTest.test.workingDir),
        },
      },
      orchestration: {
        ...config.orchestration,
        stateDir: path.resolve(baseDir, config.orchestration.stateDir),
      },
      agents: {
        main: {
          ...config.agents.main,
          systemPromptTemplate: path.resolve(baseDir, config.agents.main.systemPromptTemplate),
        },
        file: {
          ...config.agents.file,
          systemPromptTemplate: path.resolve(baseDir, config.agents.file.systemPromptTemplate),
        },
      },
      tools: {
        ...config.tools,
        limits: {
          ...config.tools.limits,
          edit_file: {
            ...config.tools.limits.edit_file,
            backupDir: path.resolve(baseDir, config.tools.limits.edit_file.backupDir),
          },
        },
      },
    };
  }
}

/**
 * Helper function to load configuration
 */
export async function loadConfig(configPath: string = '.codemod-agent.yml'): Promise<Config> {
  const loader = new ConfigLoader();
  return await loader.load(configPath);
}
