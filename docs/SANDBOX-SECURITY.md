# Sandbox Security

The Sandbox component provides multi-layered file system security for the CodeMod Agent.

## Security Layers

### 1. Allowed Paths (Directory Whitelist)
Defines which directories the agent can access.

```yaml
security:
  sandbox:
    allowedPaths:
      - "${PROJECT_ROOT}"
```

**Behavior:**
- Only files within these directories can be accessed
- Paths are normalized and resolved to absolute paths
- Prevents access to system directories (/etc, /usr, etc.)

### 2. Denied Paths (Directory Blacklist)
Explicitly blocks access to specific directories within allowed paths.

```yaml
security:
  sandbox:
    deniedPaths:
      - "${PROJECT_ROOT}/.git"
      - "${PROJECT_ROOT}/node_modules"
```

**Behavior:**
- Takes priority over allowed paths
- Useful for protecting critical directories
- Paths are checked before forbidden patterns

**Use Cases:**
- Protect version control directories (.git, .svn)
- Prevent modification of dependency directories
- Block access to sensitive configuration directories

### 3. Forbidden Patterns (File-Level Glob Patterns) **NEW!**
Fine-grained control over which files cannot be accessed, even within allowed directories.

```yaml
security:
  sandbox:
    forbiddenPatterns:
      - "**/*.dll"           # Block all DLL files
      - "**/*.exe"           # Block executables
      - "**/secrets.json"    # Block specific file by name
      - "**/.env*"           # Block environment files
      - "build/**"           # Block entire subdirectory
      - "**/packages.lock.json"  # Protect lock files
```

**Behavior:**
- Patterns are relative to the allowed path
- Uses [minimatch](https://github.com/isaacs/minimatch) for pattern matching
- Supports all glob features: `*`, `**`, `?`, `[abc]`, `{a,b}`
- `dot: true` option enabled (matches dotfiles)
- Checked after allowed/denied paths

**Use Cases:**
- Prevent modification of compiled binaries
- Protect lock files and package manifests
- Block access to credential files
- Exclude generated code directories
- Prevent editing of specific file types

## Security Order of Operations

When validating a file path, the Sandbox checks in this order:

1. **Path Normalization** - Resolve to absolute path, normalize traversals
2. **Denied Paths Check** - Reject if in denied directory (highest priority)
3. **Allowed Paths Check** - Reject if outside allowed directories
4. **Forbidden Patterns Check** - Reject if matches any glob pattern
5. **Symlink Resolution** - Resolve symlinks and revalidate
6. **Extension Validation** - Check against tool-specific whitelist (if applicable)

## Examples

### Example 1: Protect Build Artifacts

```yaml
security:
  sandbox:
    allowedPaths:
      - "${PROJECT_ROOT}"
    deniedPaths:
      - "${PROJECT_ROOT}/.git"
    forbiddenPatterns:
      - "bin/**"
      - "obj/**"
      - "**/*.dll"
      - "**/*.exe"
```

### Example 2: Prevent Credential Modification

```yaml
security:
  sandbox:
    forbiddenPatterns:
      - "**/.env*"
      - "**/appsettings.*.json"
      - "**/secrets.json"
      - "**/*.pfx"
      - "**/*.p12"
```

### Example 3: Protect Package Management Files

```yaml
security:
  sandbox:
    forbiddenPatterns:
      - "**/package-lock.json"
      - "**/yarn.lock"
      - "**/pnpm-lock.yaml"
      - "**/packages.lock.json"  # NuGet
      - "**/Gemfile.lock"
```

### Example 4: Block Specific Subdirectories

```yaml
security:
  sandbox:
    forbiddenPatterns:
      - "migrations/**"      # Protect database migrations
      - "scripts/deploy/**"  # Protect deployment scripts
      - "docs/generated/**"  # Protect auto-generated docs
```

## Pattern Matching Details

### Wildcards
- `*` - Matches any characters except `/`
- `**` - Matches any characters including `/` (recursive)
- `?` - Matches exactly one character
- `[abc]` - Matches any character in the set
- `{a,b}` - Matches either `a` or `b`

### Examples
```yaml
# Match any .cs file in any directory
- "**/*.cs"

# Match only .cs files in src directory
- "src/*.cs"

# Match test files at any depth
- "**/*test.cs"
- "**/*Test.cs"

# Match any file starting with temp
- "**/temp*"

# Match config files with any extension
- "**/config.*"

# Match either dev or prod configs
- "**/{dev,prod}.config"
```

### Case Sensitivity
Patterns are case-sensitive by default. To match both `.ENV` and `.env`:
```yaml
- "**/.env*"
- "**/.ENV*"
```

Or use character sets:
```yaml
- "**/.{e,E}{n,N}{v,V}*"
```

## Error Messages

When a file is blocked by forbidden patterns:
```
SecurityError: Access denied: /home/user/project/bin/app.exe matches forbidden pattern "**/*.exe"
```

The error clearly indicates:
- The full path that was blocked
- Which pattern caused the rejection

## Testing Forbidden Patterns

Use the Sandbox directly to test patterns:

```typescript
import { Sandbox } from './src/core/tools/sandbox';

const sandbox = new Sandbox(
  ['/home/user/project'],
  ['/home/user/project/.git'],
  ['**/*.dll', 'secrets/**']
);

// This will throw SecurityError
await sandbox.validatePath('/home/user/project/lib/native.dll');

// This will succeed
await sandbox.validatePath('/home/user/project/src/index.ts');
```

## Best Practices

1. **Be Specific**: Use narrow patterns to avoid blocking legitimate files
   - ❌ `**/*` (blocks everything)
   - ✅ `**/*.exe` (blocks only executables)

2. **Test Patterns**: Verify patterns match what you expect
   ```bash
   # Test with find command
   find . -path "**/bin/**"
   ```

3. **Document Patterns**: Add comments explaining why files are forbidden
   ```yaml
   forbiddenPatterns:
     # Prevent modification of signed assemblies
     - "**/*.dll"
   ```

4. **Layer Security**: Combine with denied paths for defense in depth
   ```yaml
   deniedPaths:
     - "${PROJECT_ROOT}/dist"
   forbiddenPatterns:
     - "build/**"  # Extra protection
   ```

5. **Consider Lock Files**: Always protect package lock files
   ```yaml
   forbiddenPatterns:
     - "**/package-lock.json"
     - "**/*packages.lock.json"
     - "**/yarn.lock"
   ```

## Performance Considerations

- Pattern matching is performed in memory (fast)
- Patterns are checked sequentially (order matters if many patterns)
- Use denied paths for directories (faster than patterns)
- Limit the number of patterns (< 20 recommended)

## Migration from Denied Paths

If you're currently using denied paths for file-level blocking:

**Before:**
```yaml
deniedPaths:
  - "${PROJECT_ROOT}/config/secrets.json"
  - "${PROJECT_ROOT}/bin"
```

**After:**
```yaml
deniedPaths:
  - "${PROJECT_ROOT}/bin"  # Keep for directories
forbiddenPatterns:
  - "**/secrets.json"      # Use patterns for files
```

Benefits:
- More flexible (matches at any depth)
- Easier to maintain
- Better suited for file-level rules
