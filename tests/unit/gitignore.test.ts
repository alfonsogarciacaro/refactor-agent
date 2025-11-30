import { describe, it, expect, beforeEach } from 'vitest';
import * as path from 'path';
import { GitignoreParser } from '../../src/utils/gitignore';

const fixturesPath = path.join(__dirname, '..', 'fixtures', 'test-project');

describe('GitignoreParser', () => {
  let parser: GitignoreParser;

  beforeEach(() => {
    parser = new GitignoreParser(fixturesPath);
  });

  describe('load', () => {
    it('should load .gitignore file successfully', async () => {
      const loaded = await parser.load();
      expect(loaded).toBe(true);
      expect(parser.isLoaded()).toBe(true);
      expect(parser.hasGitignore()).toBe(true);
    });

    it('should handle missing .gitignore gracefully', async () => {
      const noGitParser = new GitignoreParser('/tmp/no-gitignore-here');
      const loaded = await noGitParser.load();
      expect(loaded).toBe(false);
      expect(noGitParser.isLoaded()).toBe(true);
      expect(noGitParser.hasGitignore()).toBe(false);
    });

    it('should only load once', async () => {
      await parser.load();
      await parser.load(); // Should not reload
      expect(parser.isLoaded()).toBe(true);
    });
  });

  describe('isIgnored', () => {
    beforeEach(async () => {
      await parser.load();
    });

    it('should throw if not loaded', () => {
      const unloadedParser = new GitignoreParser(fixturesPath);
      expect(() => unloadedParser.isIgnored('test.txt')).toThrow('not loaded');
    });

    it('should ignore files matching patterns', () => {
      expect(parser.isIgnored('bin/app.exe')).toBe(true);
      expect(parser.isIgnored('secrets.json')).toBe(true);
      expect(parser.isIgnored('debug.log')).toBe(true);
    });

    it('should ignore directories', () => {
      expect(parser.isIgnored('bin/something.txt')).toBe(true);
      expect(parser.isIgnored('node_modules/package/index.js')).toBe(true);
      expect(parser.isIgnored('.vscode/settings.json')).toBe(true);
    });

    it('should not ignore non-matching files', () => {
      expect(parser.isIgnored('src/example.cs')).toBe(false);
      expect(parser.isIgnored('README.md')).toBe(false);
      expect(parser.isIgnored('package.json')).toBe(false);
    });

    it('should handle wildcard patterns', () => {
      expect(parser.isIgnored('test.dll')).toBe(true);
      expect(parser.isIgnored('lib/native.dll')).toBe(true);
      expect(parser.isIgnored('.env')).toBe(true);
      expect(parser.isIgnored('.env.local')).toBe(true);
    });

    it('should handle absolute paths', () => {
      const absolutePath = path.join(fixturesPath, 'bin', 'app.exe');
      expect(parser.isIgnored(absolutePath)).toBe(true);
    });

    it('should handle relative paths with ./ prefix', () => {
      expect(parser.isIgnored('bin/app.exe')).toBe(true);
      expect(parser.isIgnored('./bin/app.exe')).toBe(true); // Should strip ./ prefix
    });

    it('should normalize path separators', () => {
      // Test with both forward and backslashes
      expect(parser.isIgnored('bin/app.exe')).toBe(true);
      expect(parser.isIgnored(path.join('bin', 'app.exe'))).toBe(true);
    });
  });

  describe('filter', () => {
    beforeEach(async () => {
      await parser.load();
    });

    it('should filter out ignored files', () => {
      const files = [
        'src/example.cs',
        'bin/app.exe',
        'secrets.json',
        'package.json',
        'debug.log',
      ];

      const filtered = parser.filter(files);

      expect(filtered).toEqual([
        'src/example.cs',
        'package.json',
      ]);
    });

    it('should handle empty array', () => {
      const filtered = parser.filter([]);
      expect(filtered).toEqual([]);
    });

    it('should return all files when no .gitignore', async () => {
      const noGitParser = new GitignoreParser('/tmp/no-gitignore');
      await noGitParser.load();

      const files = ['a.txt', 'b.txt'];
      const filtered = noGitParser.filter(files);

      expect(filtered).toEqual(files);
    });

    it('should handle absolute paths in filter', () => {
      const files = [
        path.join(fixturesPath, 'src', 'example.cs'),
        path.join(fixturesPath, 'bin', 'app.exe'),
      ];

      const filtered = parser.filter(files);

      expect(filtered).toHaveLength(1);
      expect(filtered[0]).toContain('example.cs');
    });
  });

  describe('edge cases', () => {
    beforeEach(async () => {
      await parser.load();
    });

    it('should handle nested ignored directories', () => {
      expect(parser.isIgnored('node_modules/pkg/lib/index.js')).toBe(true);
    });

    it('should handle files in root vs subdirectories', () => {
      expect(parser.isIgnored('secrets.json')).toBe(true);
      expect(parser.isIgnored('config/secrets.json')).toBe(true);
    });

    it('should handle case sensitivity', () => {
      // Note: The 'ignore' library may match case-insensitively on some systems
      // This is platform/filesystem dependent behavior
      expect(parser.isIgnored('bin/app.exe')).toBe(true);
      expect(parser.isIgnored('bin/APP.EXE')).toBe(true);
    });
  });
});
