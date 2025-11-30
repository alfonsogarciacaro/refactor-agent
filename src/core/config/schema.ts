import { z } from 'zod';

// Zod schema for configuration validation
export const configSchema = z.object({
  llm: z.object({
    endpoint: z.string().url('LLM endpoint must be a valid URL'),
    model: z.string().min(1, 'Model name is required'),
    apiKey: z.string().min(1, 'API key is required'),
    timeout: z.number().positive().default(120000),
    maxRetries: z.number().int().min(0).default(3),
    temperature: z.number().min(0).max(2).default(0.1),
    maxTokens: z.number().positive().default(4000),
  }),

  project: z.object({
    root: z.string().min(1, 'Project root is required'),
    additionalRoots: z.array(z.string()).optional(),  // Multi-repo support
    include: z.array(z.string()).default(['**/*']),
    exclude: z.array(z.string()).default([]),
  }),

  security: z.object({
    sandbox: z.object({
      enabled: z.boolean().default(true),
      allowedPaths: z.array(z.string()),
      deniedPaths: z.array(z.string()).default([]),
      forbiddenPatterns: z.array(z.string()).default([]),
    }),
    auditLog: z.object({
      enabled: z.boolean().default(true),
      path: z.string().default('.codemod-agent/audit.jsonl'),
      logLevel: z.enum(['minimal', 'standard', 'detailed']).default('minimal'),
      redactSecrets: z.boolean().default(true),
    }),
  }),

  buildTest: z.object({
    build: z.object({
      command: z.string().min(1, 'Build command is required'),
      workingDir: z.string(),
      timeout: z.number().positive().default(300000),
    }),
    test: z.object({
      command: z.string().default(''),
      workingDir: z.string(),
      timeout: z.number().positive().default(600000),
    }),
    errorPatterns: z.array(z.object({
      pattern: z.string(),
      type: z.string(),
    })).default([]),
  }),

  orchestration: z.object({
    batchSize: z.number().int().positive().default(5),
    maxConcurrentAgents: z.number().int().positive().default(5),
    maxRetriesPerFile: z.number().int().min(1).default(3),
    checkpointInterval: z.number().int().positive().default(10),
    stateDir: z.string().default('.codemod-agent/state'),
    checkpointPath: z.string().default('.codemod-agent/checkpoint.json'),
  }),

  agents: z.object({
    main: z.object({
      systemPromptTemplate: z.string().default('templates/system-prompts/main-agent.hbs'),
      maxTurns: z.number().int().positive().default(50),
      contextWindow: z.number().int().positive().optional(),
    }),
    file: z.object({
      systemPromptTemplate: z.string().default('templates/system-prompts/file-agent.hbs'),
      maxTurns: z.number().int().positive().default(10),
      contextWindow: z.number().int().positive().default(8000),
    }),
  }),

  tools: z.object({
    enabled: z.array(z.string()).default(['list_dir', 'grep', 'read_file', 'edit_file']),
    limits: z.object({
      read_file: z.object({
        maxFileSize: z.number().positive().default(1048576), // 1MB
        allowedExtensions: z.array(z.string()).default(['.cs', '.csproj', '.json', '.xml', '.config']),
      }),
      edit_file: z.object({
        backupEnabled: z.boolean().default(false), // No backups - user uses git
        backupDir: z.string().default('.codemod-agent/backups'),
      }),
      grep: z.object({
        maxResults: z.number().int().positive().default(500),
      }),
      list_dir: z.object({
        maxDepth: z.number().int().positive().default(10),
      }),
    }),
  }),
});

// Infer TypeScript type from Zod schema
export type Config = z.infer<typeof configSchema>;

// Validation helper
export function validateConfig(data: unknown): Config {
  return configSchema.parse(data);
}
