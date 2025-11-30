# .gitignore Support

CodeMod Agent automatically respects `.gitignore` files when listing directories and searching files.

## Overview

When using the `list_dir` and `grep` tools, the agent will automatically exclude files and directories that are listed in your project's `.gitignore` file. This ensures agents don't waste time processing or modifying files that are typically generated, cached, or otherwise ignored by version control.

## How It Works

### Automatic Loading

- The `.gitignore` file is automatically loaded from your project root
- If no `.gitignore` exists, all files are accessible (no filtering)
- The `.gitignore` is loaded once per tool execution
- Follows standard `.gitignore` syntax and rules

### Affected Tools

#### list_dir
When listing directories, gitignored files and directories are automatically excluded:

```json
{
  "tool": "list_dir",
  "parameters": {
    "path": ".",
    "recursive": true
  }
}
```

Result will NOT include:
- Files matching `.gitignore` patterns
- Contents of ignored directories

#### grep
When searching for patterns, gitignored files are automatically skipped:

```json
{
  "tool": "grep",
  "parameters": {
    "pattern": "TODO",
    "filePattern": "*.cs"
  }
}
```

Search will NOT look in:
- Files matching `.gitignore` patterns
- Files inside ignored directories

### Not Affected Tools

#### read_file
The `read_file` tool does NOT check `.gitignore`. If you explicitly request a file, you can read it even if it's gitignored. This is intentional - agents might need to read gitignored files in specific cases.

```json
{
  "tool": "read_file",
  "parameters": {
    "path": "bin/app.exe"  // Will succeed if within allowed paths
  }
}
```

#### edit_file
Similarly, `edit_file` does NOT check `.gitignore`. Explicit file operations are allowed.

## Example .gitignore

```gitignore
# Build outputs
bin/
obj/
*.dll
*.exe

# IDE files
.vscode/
.idea/
*.suo
*.user

# Dependencies
node_modules/
packages/

# Secrets
secrets.json
.env*
appsettings.*.json

# Logs
*.log
logs/

# OS files
.DS_Store
Thumbs.db
```

## Pattern Matching

The implementation uses the [`ignore`](https://github.com/kaelzhang/node-ignore) library, which follows gitignore specifications:

### Supported Patterns

| Pattern | Matches | Example |
|---------|---------|---------|
| `file.txt` | Specific file in any directory | `file.txt`, `src/file.txt` |
| `*.dll` | All files with extension | `app.dll`, `lib/native.dll` |
| `dir/` | Directory and its contents | `bin/`, `bin/app.exe` |
| `**/test` | Pattern at any depth | `test`, `src/test`, `a/b/test` |
| `dir/**` | Everything under directory | `bin/a.exe`, `bin/sub/b.dll` |
| `*.{dll,exe}` | Multiple extensions | `app.dll`, `tool.exe` |

### Negation

You can use `!` to negate patterns:

```gitignore
# Ignore all DLLs
*.dll

# Except this important one
!important.dll
```

### Comments

Lines starting with `#` are comments:

```gitignore
# This is a comment
bin/  # Inline comments also work
```

## Cross-Platform Compatibility

- Path separators are automatically normalized (`/` vs `\`)
- Patterns work consistently across Windows, macOS, and Linux
- Case sensitivity follows system defaults (case-insensitive on Windows/macOS, sensitive on Linux)

## Performance

- `.gitignore` is loaded once per tool execution
- Pattern matching is performed in-memory (very fast)
- No performance impact if `.gitignore` doesn't exist
- Minimal overhead even with hundreds of patterns

## Combining with Config Excludes

The agent respects BOTH `.gitignore` AND config excludes:

```yaml
# Config file
project:
  exclude:
    - "**/bin/**"      # Config exclude
    - "**/obj/**"
```

```gitignore
# .gitignore
node_modules/        # Gitignore pattern
*.log
```

Files are excluded if they match EITHER:
1. Config exclude patterns, OR
2. .gitignore patterns

## Debugging

### Check if .gitignore is Loaded

The `GitignoreParser` provides methods to check:

```typescript
const parser = new GitignoreParser(projectRoot);
await parser.load();

parser.isLoaded();      // true if load() was called
parser.hasGitignore();  // true if .gitignore file exists
```

### Test Specific Files

You can test if a file would be ignored:

```typescript
parser.isIgnored('bin/app.exe');        // true
parser.isIgnored('src/index.ts');       // false
```

### View Gitignore Patterns

Unfortunately, the `ignore` library doesn't expose loaded patterns. To debug:
1. Check your `.gitignore` file directly
2. Use `git check-ignore -v <file>` to see which pattern matches

## Common Patterns

### .NET Projects

```gitignore
bin/
obj/
*.dll
*.exe
*.pdb
*.cache
.vs/
```

### Node.js Projects

```gitignore
node_modules/
dist/
build/
*.log
.env*
```

### Python Projects

```gitignore
__pycache__/
*.pyc
*.pyo
.venv/
venv/
*.egg-info/
```

### General Development

```gitignore
# Version control
.git/
.svn/

# IDE
.vscode/
.idea/
*.swp
*.swo

# OS
.DS_Store
Thumbs.db

# Secrets
.env*
secrets.*
credentials.*
```

## Best Practices

1. **Always Have a .gitignore**: Even if empty, create one to document intent
2. **Ignore Build Artifacts**: Don't let agents modify compiled output
3. **Protect Secrets**: Never let agents read/modify credentials
4. **Document Patterns**: Add comments explaining why files are ignored
5. **Test Patterns**: Use `git check-ignore` to verify patterns work

## Limitations

1. **Nested .gitignore Files**: Only the root `.gitignore` is checked (subdirectory `.gitignore` files are not processed)
2. **Global .gitignore**: User's global `.gitignore` (~/.gitignore_global) is NOT loaded
3. **Git Exclusions**: `.git/info/exclude` is NOT checked

These limitations are intentional to keep the implementation simple and focused on project-specific patterns.

## Migration from Config Excludes

If you're currently using config excludes for gitignored files:

**Before:**
```yaml
project:
  exclude:
    - "**/node_modules/**"
    - "**/bin/**"
    - "**/*.dll"
```

**After:**
```yaml
project:
  exclude:
    # Only project-specific excludes
    - "**/TestResults/**"
```

```gitignore
# Standard gitignore
node_modules/
bin/
*.dll
```

Benefits:
- Follows standard conventions
- Shared with git and other tools
- Easier for developers to understand
