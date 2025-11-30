import { describe, it, expect, beforeEach } from 'vitest';
import * as path from 'path';
import * as os from 'os';
import { Sandbox, SecurityError } from '../../src/core/tools/sandbox';

describe('Sandbox', () => {
  let sandbox: Sandbox;
  const projectRoot = '/home/user/project';
  const allowedPaths = [projectRoot];
  const deniedPaths = [path.join(projectRoot, '.git')];

  beforeEach(() => {
    sandbox = new Sandbox(allowedPaths, deniedPaths);
  });

  describe('validatePath', () => {
    it('should allow paths within project root', async () => {
      const testPath = path.join(projectRoot, 'src', 'index.ts');
      const result = await sandbox.validatePath(testPath);
      expect(result).toBe(path.normalize(testPath));
    });

    it('should reject paths outside allowed paths', async () => {
      const testPath = '/etc/passwd';
      await expect(sandbox.validatePath(testPath)).rejects.toThrow(SecurityError);
      await expect(sandbox.validatePath(testPath)).rejects.toThrow('outside allowed paths');
    });

    it('should reject paths in denied directories', async () => {
      const testPath = path.join(projectRoot, '.git', 'config');
      await expect(sandbox.validatePath(testPath)).rejects.toThrow(SecurityError);
      await expect(sandbox.validatePath(testPath)).rejects.toThrow('restricted path');
    });

    it('should prevent path traversal attacks', async () => {
      const testPath = path.join(projectRoot, '..', '..', 'etc', 'passwd');
      await expect(sandbox.validatePath(testPath)).rejects.toThrow(SecurityError);
    });

    it('should normalize paths correctly', async () => {
      const testPath = path.join(projectRoot, 'src', '..', 'lib', 'index.ts');
      const result = await sandbox.validatePath(testPath);
      expect(result).toBe(path.normalize(path.join(projectRoot, 'lib', 'index.ts')));
    });

    it('should handle relative paths from project root', async () => {
      const testPath = path.join(projectRoot, 'src/index.ts');
      const result = await sandbox.validatePath(testPath);
      // Should be resolved to absolute path
      expect(path.isAbsolute(result)).toBe(true);
      expect(result).toBe(path.normalize(testPath));
    });
  });

  describe('validateExtension', () => {
    it('should allow whitelisted extensions', () => {
      const allowedExts = ['.ts', '.js', '.json'];
      expect(() => {
        sandbox.validateExtension('test.ts', allowedExts);
      }).not.toThrow();
    });

    it('should reject non-whitelisted extensions', () => {
      const allowedExts = ['.ts', '.js'];
      expect(() => {
        sandbox.validateExtension('test.exe', allowedExts);
      }).toThrow(SecurityError);
      expect(() => {
        sandbox.validateExtension('test.exe', allowedExts);
      }).toThrow('not allowed');
    });

    it('should be case-insensitive', () => {
      const allowedExts = ['.ts'];
      expect(() => {
        sandbox.validateExtension('test.TS', allowedExts);
      }).not.toThrow();
    });
  });

  describe('path boundary checks', () => {
    it('should distinguish /foo from /foobar', async () => {
      const sandboxFoo = new Sandbox(['/foo'], []);
      await expect(sandboxFoo.validatePath('/foobar/test.txt')).rejects.toThrow(SecurityError);
    });

    it('should allow exact match of allowed path', async () => {
      const result = await sandbox.validatePath(projectRoot);
      expect(result).toBe(path.normalize(projectRoot));
    });
  });

  describe('getter methods', () => {
    it('should return allowed paths', () => {
      const paths = sandbox.getAllowedPaths();
      expect(paths).toEqual([path.normalize(projectRoot)]);
    });

    it('should return denied paths', () => {
      const paths = sandbox.getDeniedPaths();
      expect(paths).toEqual([path.normalize(path.join(projectRoot, '.git'))]);
    });

    it('should return forbidden patterns', () => {
      const patterns = sandbox.getForbiddenPatterns();
      expect(patterns).toEqual([]);
    });
  });

  describe('forbidden file patterns', () => {
    let sandboxWithPatterns: Sandbox;

    beforeEach(() => {
      sandboxWithPatterns = new Sandbox(
        allowedPaths,
        deniedPaths,
        ['**/*.dll', '**/*.exe', '**/secrets.json', 'build/**']
      );
    });

    it('should reject files matching forbidden patterns', async () => {
      const testPath = path.join(projectRoot, 'lib', 'test.dll');
      await expect(sandboxWithPatterns.validatePath(testPath)).rejects.toThrow(SecurityError);
      await expect(sandboxWithPatterns.validatePath(testPath)).rejects.toThrow('forbidden pattern');
    });

    it('should reject executables', async () => {
      const testPath = path.join(projectRoot, 'bin', 'app.exe');
      await expect(sandboxWithPatterns.validatePath(testPath)).rejects.toThrow(SecurityError);
      await expect(sandboxWithPatterns.validatePath(testPath)).rejects.toThrow('**/*.exe');
    });

    it('should reject specific files by name', async () => {
      const testPath = path.join(projectRoot, 'config', 'secrets.json');
      await expect(sandboxWithPatterns.validatePath(testPath)).rejects.toThrow(SecurityError);
      await expect(sandboxWithPatterns.validatePath(testPath)).rejects.toThrow('secrets.json');
    });

    it('should reject entire directories', async () => {
      const testPath = path.join(projectRoot, 'build', 'output.txt');
      await expect(sandboxWithPatterns.validatePath(testPath)).rejects.toThrow(SecurityError);
      await expect(sandboxWithPatterns.validatePath(testPath)).rejects.toThrow('build/**');
    });

    it('should allow files not matching forbidden patterns', async () => {
      const testPath = path.join(projectRoot, 'src', 'index.ts');
      const result = await sandboxWithPatterns.validatePath(testPath);
      expect(result).toBe(path.normalize(testPath));
    });

    it('should handle dot files in patterns', async () => {
      const sandboxWithDots = new Sandbox(
        allowedPaths,
        deniedPaths,
        ['**/.env*']
      );

      const testPath = path.join(projectRoot, '.env.local');
      await expect(sandboxWithDots.validatePath(testPath)).rejects.toThrow(SecurityError);
    });

    it('should work with nested paths', async () => {
      const testPath = path.join(projectRoot, 'src', 'lib', 'native', 'library.dll');
      await expect(sandboxWithPatterns.validatePath(testPath)).rejects.toThrow(SecurityError);
    });

    it('should return forbidden patterns via getter', () => {
      const patterns = sandboxWithPatterns.getForbiddenPatterns();
      expect(patterns).toEqual(['**/*.dll', '**/*.exe', '**/secrets.json', 'build/**']);
    });
  });
});
