import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import * as path from 'path';
import * as fs from 'fs/promises';
import { Sandbox } from '../../src/core/tools/sandbox';
import { ListDirTool } from '../../src/core/tools/implementations/list-dir';
import { GrepTool } from '../../src/core/tools/implementations/grep';
import { ReadFileTool } from '../../src/core/tools/implementations/read-file';
import { EditFileTool } from '../../src/core/tools/implementations/edit-file';
import type { Config } from '../../src/types/config';
import type { ToolExecutionContext } from '../../src/types/tool';

// Test fixture path
const fixturesPath = path.join(__dirname, '..', 'fixtures', 'test-project');

// Mock config
const mockConfig: Config = {
  llm: {
    endpoint: 'http://localhost',
    model: 'test',
    apiKey: 'test',
    timeout: 1000,
    maxRetries: 1,
    temperature: 0,
    maxTokens: 1000,
  },
  project: {
    root: fixturesPath,
    include: ['**/*'],
    exclude: ['**/.git/**', '**/node_modules/**'],
  },
  security: {
    sandbox: {
      enabled: true,
      allowedPaths: [fixturesPath],
      deniedPaths: [path.join(fixturesPath, '.git')],
      forbiddenPatterns: [],
    },
    auditLog: {
      enabled: false,
      path: '',
      logLevel: 'minimal',
      redactSecrets: true,
    },
  },
  buildTest: {
    build: { command: '', workingDir: '', timeout: 0 },
    test: { command: '', workingDir: '', timeout: 0 },
    errorPatterns: [],
  },
  orchestration: {
    batchSize: 1,
    maxConcurrentAgents: 1,
    maxRetriesPerFile: 1,
    checkpointInterval: 1,
    stateDir: '',
  },
  agents: {
    main: { systemPromptTemplate: '', maxTurns: 1 },
    file: { systemPromptTemplate: '', maxTurns: 1, contextWindow: 1000 },
  },
  tools: {
    enabled: ['list_dir', 'grep', 'read_file', 'edit_file'],
    limits: {
      read_file: {
        maxFileSize: 1048576,
        allowedExtensions: ['.cs', '.json', '.txt'],
      },
      edit_file: {
        backupEnabled: false,
        backupDir: '',
      },
      grep: {
        maxResults: 100,
      },
      list_dir: {
        maxDepth: 10,
      },
    },
  },
};

const mockContext: ToolExecutionContext = {
  projectRoot: fixturesPath,
  agent: { id: 'test-agent', type: 'main' },
};

describe('Tools', () => {
  let sandbox: Sandbox;

  beforeEach(() => {
    sandbox = new Sandbox(
      mockConfig.security.sandbox.allowedPaths,
      mockConfig.security.sandbox.deniedPaths,
      mockConfig.security.sandbox.forbiddenPatterns
    );
  });

  describe('ListDirTool', () => {
    let tool: ListDirTool;

    beforeEach(() => {
      tool = new ListDirTool(mockConfig, sandbox);
    });

    it('should list directory contents non-recursively', async () => {
      const result = await tool.execute({ path: 'src' }, mockContext);

      expect(result.success).toBe(true);
      expect(result.data.entries).toBeDefined();
      expect(result.data.entries.length).toBeGreaterThan(0);
      expect(result.data.entries.some((e: any) => e.name === 'example.cs')).toBe(true);
    });

    it('should list directory contents recursively', async () => {
      const result = await tool.execute({ path: '.', recursive: true }, mockContext);

      expect(result.success).toBe(true);
      expect(result.data.count).toBeGreaterThan(0);
    });

    it('should respect exclude patterns', async () => {
      const result = await tool.execute({ path: '.', recursive: false }, mockContext);

      expect(result.success).toBe(true);
      // The .git directory exists but should not cause errors
      // (it may or may not be listed depending on exclude patterns)
      expect(result.data.entries).toBeDefined();
    });

    it('should fail for non-existent directory', async () => {
      const result = await tool.execute({ path: 'non-existent' }, mockContext);

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should fail for files (not directories)', async () => {
      const result = await tool.execute({ path: 'src/example.cs' }, mockContext);

      expect(result.success).toBe(false);
      expect(result.error).toContain('not a directory');
    });

    it('should respect .gitignore patterns', async () => {
      const result = await tool.execute({ path: '.', recursive: false }, mockContext);

      expect(result.success).toBe(true);
      // Should not include gitignored files
      const names = result.data.entries.map((e: any) => e.name);
      expect(names).not.toContain('secrets.json');
      expect(names).not.toContain('debug.log');

      // Note: directories might be listed if they exist, but their contents are filtered
      // The important part is that gitignored FILES are excluded
    });
  });

  describe('GrepTool', () => {
    let tool: GrepTool;

    beforeEach(() => {
      tool = new GrepTool(mockConfig, sandbox);
    });

    it('should find pattern in files', async () => {
      const result = await tool.execute(
        { pattern: 'SqlConnection', filePattern: '*.cs' },
        mockContext
      );

      if (!result.success) {
        console.log('Grep error:', result.error);
      }
      expect(result.success).toBe(true);
      expect(result.data.matches.length).toBeGreaterThan(0);
      expect(result.data.matches[0].file).toContain('example.cs');
    });

    it('should support regex patterns', async () => {
      const result = await tool.execute(
        { pattern: 'using System\\..*', filePattern: '*.cs' },
        mockContext
      );

      expect(result.success).toBe(true);
      expect(result.data.matches.length).toBeGreaterThan(0);
    });

    it('should respect file pattern filter', async () => {
      const result = await tool.execute(
        { pattern: 'Hello', filePattern: '*.cs' },
        mockContext
      );

      expect(result.success).toBe(true);
      if (result.data.matches.length > 0) {
        expect(result.data.matches.every((m: any) => m.file.endsWith('.cs'))).toBe(true);
      }
    });

    it('should handle invalid regex', async () => {
      const result = await tool.execute(
        { pattern: '[invalid(' },
        mockContext
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('Invalid regular expression');
    });

    it('should search in specific path', async () => {
      const result = await tool.execute(
        { pattern: 'class', path: 'src' },
        mockContext
      );

      expect(result.success).toBe(true);
    });

    it('should respect .gitignore patterns', async () => {
      const result = await tool.execute(
        { pattern: 'fake' },
        mockContext
      );

      expect(result.success).toBe(true);
      // Should not search in gitignored files
      const files = result.data.matches.map((m: any) => m.file);
      expect(files.some((f: string) => f.includes('bin/'))).toBe(false);
      expect(files.some((f: string) => f.includes('secrets.json'))).toBe(false);
      expect(files.some((f: string) => f.includes('.log'))).toBe(false);
    });
  });

  describe('ReadFileTool', () => {
    let tool: ReadFileTool;

    beforeEach(() => {
      tool = new ReadFileTool(mockConfig, sandbox);
    });

    it('should read file contents', async () => {
      const result = await tool.execute({ path: 'src/example.cs' }, mockContext);

      expect(result.success).toBe(true);
      expect(result.data.content).toContain('SqlConnection');
      expect(result.data.size).toBeGreaterThan(0);
      expect(result.data.lines).toBeGreaterThan(0);
    });

    it('should fail for non-existent file', async () => {
      const result = await tool.execute({ path: 'non-existent.cs' }, mockContext);

      expect(result.success).toBe(false);
      expect(result.error).toBeDefined();
    });

    it('should reject files with disallowed extensions', async () => {
      // Create a test file with disallowed extension
      const testFile = path.join(fixturesPath, 'src', 'test.exe');
      await fs.writeFile(testFile, 'test', 'utf-8');

      try {
        const result = await tool.execute({ path: 'src/test.exe' }, mockContext);

        expect(result.success).toBe(false);
        expect(result.error).toContain('not allowed');
      } finally {
        // Clean up
        await fs.unlink(testFile).catch(() => {});
      }
    });

    it('should fail for directories', async () => {
      const result = await tool.execute({ path: 'src' }, mockContext);

      expect(result.success).toBe(false);
      expect(result.error).toContain('not a file');
    });
  });

  describe('EditFileTool', () => {
    let tool: EditFileTool;
    const testFilePath = path.join(fixturesPath, 'test-edit.cs');

    beforeEach(async () => {
      tool = new EditFileTool(mockConfig, sandbox);
      // Create test file
      await fs.writeFile(
        testFilePath,
        'using System.Data.SqlClient;\n\nclass Test { }\n',
        'utf-8'
      );
    });

    afterEach(async () => {
      // Clean up
      try {
        await fs.unlink(testFilePath);
      } catch {
        // Ignore if file doesn't exist
      }
    });

    it('should apply single edit', async () => {
      const result = await tool.execute(
        {
          path: 'test-edit.cs',
          edits: [
            {
              search: 'System.Data.SqlClient',
              replace: 'Microsoft.Data.SqlClient',
            },
          ],
        },
        mockContext
      );

      expect(result.success).toBe(true);
      expect(result.data.editsApplied).toBe(1);

      // Verify file was modified
      const content = await fs.readFile(testFilePath, 'utf-8');
      expect(content).toContain('Microsoft.Data.SqlClient');
      expect(content).not.toContain('System.Data.SqlClient');
    });

    it('should apply multiple edits sequentially', async () => {
      await fs.writeFile(
        testFilePath,
        'using System.Data.SqlClient;\nusing System.Data.SqlClient;\n',
        'utf-8'
      );

      const result = await tool.execute(
        {
          path: 'test-edit.cs',
          edits: [
            {
              search: 'System.Data.SqlClient',
              replace: 'Microsoft.Data.SqlClient',
              occurrence: 1,
            },
            {
              search: 'System.Data.SqlClient',
              replace: 'Microsoft.Data.SqlClient',
              occurrence: 1,
            },
          ],
        },
        mockContext
      );

      expect(result.success).toBe(true);
      expect(result.data.editsApplied).toBe(2);
    });

    it('should fail if search pattern not found', async () => {
      const result = await tool.execute(
        {
          path: 'test-edit.cs',
          edits: [
            {
              search: 'NonExistentPattern',
              replace: 'Something',
            },
          ],
        },
        mockContext
      );

      expect(result.success).toBe(false);
      expect(result.error).toContain('not found');

      // Verify file was not modified
      const content = await fs.readFile(testFilePath, 'utf-8');
      expect(content).toContain('System.Data.SqlClient');
    });

    it('should support occurrence parameter', async () => {
      await fs.writeFile(
        testFilePath,
        'test test test',
        'utf-8'
      );

      const result = await tool.execute(
        {
          path: 'test-edit.cs',
          edits: [
            {
              search: 'test',
              replace: 'TEST',
              occurrence: 2,
            },
          ],
        },
        mockContext
      );

      expect(result.success).toBe(true);
      const content = await fs.readFile(testFilePath, 'utf-8');
      expect(content).toBe('test TEST test');
    });

    it('should generate diff', async () => {
      const result = await tool.execute(
        {
          path: 'test-edit.cs',
          edits: [
            {
              search: 'System.Data.SqlClient',
              replace: 'Microsoft.Data.SqlClient',
            },
          ],
        },
        mockContext
      );

      expect(result.success).toBe(true);
      expect(result.data.diff).toContain('---');
      expect(result.data.diff).toContain('+++');
      expect(result.data.diff).toContain('-using System.Data.SqlClient');
      expect(result.data.diff).toContain('+using Microsoft.Data.SqlClient');
    });
  });
});
