# Additional Tool Proposals for Code Refactor Agents

## Overview

The current tool set (list_dir, grep, read_file, edit_file) covers basic file operations. Here are additional tools that would be valuable for code refactoring tasks.

## Proposed Tools

### 1. find_references (High Priority)
**Purpose:** Find all references/usages of a symbol (class, method, variable) across the codebase.

**Use Case:**
- Before renaming a class, find all files that use it
- Understand impact of changing a method signature
- Find all usages of a deprecated API

**Parameters:**
```typescript
{
  tool: 'find_references',
  parameters: {
    symbol: 'SqlConnection',          // Symbol to search for
    symbolType: 'class',              // class | method | variable | interface
    filePattern: '*.cs',              // Optional: filter files
    includeComments: false            // Whether to include matches in comments
  }
}
```

**Returns:**
```typescript
{
  success: true,
  data: {
    symbol: 'SqlConnection',
    totalReferences: 15,
    files: [
      {
        file: 'src/DataAccess.cs',
        references: [
          { line: 12, context: 'private SqlConnection connection;', type: 'field' },
          { line: 45, context: 'connection = new SqlConnection()', type: 'instantiation' }
        ]
      }
    ]
  }
}
```

**Implementation Notes:**
- More sophisticated than simple grep (understands code structure)
- Could use regex patterns for different languages
- Should distinguish between definitions and usages

---

### 2. get_file_info (Medium Priority)
**Purpose:** Get comprehensive metadata about a file without reading full contents.

**Use Case:**
- Check if file is too large before reading
- Get last modified time to understand file history
- Check file dependencies/imports

**Parameters:**
```typescript
{
  tool: 'get_file_info',
  parameters: {
    path: 'src/DataAccess.cs',
    includeImports: true,     // Extract import/using statements
    includeSymbols: false     // List top-level symbols (classes, methods)
  }
}
```

**Returns:**
```typescript
{
  success: true,
  data: {
    path: 'src/DataAccess.cs',
    size: 4523,
    lines: 125,
    encoding: 'utf-8',
    lastModified: '2025-01-15T10:30:00Z',
    imports: [
      'System',
      'System.Data.SqlClient',
      'Microsoft.Extensions.Configuration'
    ],
    symbols: ['DataAccess', 'ConnectionManager'],  // if includeSymbols: true
    language: 'csharp'
  }
}
```

**Benefits:**
- Faster than reading full file
- Helps agent understand dependencies
- Useful for planning refactoring strategy

---

### 3. list_symbols (Medium Priority)
**Purpose:** List classes, methods, functions, interfaces in a file (code structure).

**Use Case:**
- Understand file structure before refactoring
- Find which methods to move to new class
- Generate summary of API changes

**Parameters:**
```typescript
{
  tool: 'list_symbols',
  parameters: {
    path: 'src/DataAccess.cs',
    symbolTypes: ['class', 'method'],  // Which symbols to list
    includePrivate: false               // Include private members
  }
}
```

**Returns:**
```typescript
{
  success: true,
  data: {
    file: 'src/DataAccess.cs',
    symbols: [
      {
        name: 'DataAccess',
        type: 'class',
        line: 10,
        visibility: 'public',
        members: [
          { name: 'Connect', type: 'method', line: 15, visibility: 'public' },
          { name: 'Execute', type: 'method', line: 25, visibility: 'public' }
        ]
      }
    ]
  }
}
```

**Implementation Notes:**
- Language-specific parsing (C#, TypeScript, Python, etc.)
- Could use regex patterns or lightweight parsers
- Start with simple heuristics, improve over time

---

### 4. apply_template (Lower Priority)
**Purpose:** Generate code from a template (useful for creating boilerplate).

**Use Case:**
- Generate API controller from template
- Create standard class structure
- Generate unit test files

**Parameters:**
```typescript
{
  tool: 'apply_template',
  parameters: {
    template: 'api-controller',       // Template name
    outputPath: 'src/Controllers/UserController.cs',
    variables: {
      entityName: 'User',
      namespace: 'MyApp.Controllers'
    }
  }
}
```

**Returns:**
```typescript
{
  success: true,
  data: {
    path: 'src/Controllers/UserController.cs',
    generated: true,
    linesCreated: 45
  }
}
```

**Note:** This might be out of scope - agents can just use edit_file with full content.

---

### 5. validate_syntax (Lower Priority)
**Purpose:** Check if a file has valid syntax without running build.

**Use Case:**
- Verify edits didn't break syntax
- Quick feedback before build
- Useful for languages with linters

**Parameters:**
```typescript
{
  tool: 'validate_syntax',
  parameters: {
    path: 'src/DataAccess.cs',
    fixCommon: false  // Auto-fix common issues (trailing commas, etc.)
  }
}
```

**Returns:**
```typescript
{
  success: true,
  data: {
    valid: false,
    errors: [
      { line: 25, message: 'Missing semicolon', severity: 'error' },
      { line: 30, message: 'Unused variable', severity: 'warning' }
    ]
  }
}
```

**Note:** Might be better to rely on build/test commands instead.

---

### 6. create_file (Lower Priority)
**Purpose:** Create a new file with content (currently edit_file requires file to exist).

**Use Case:**
- Create new classes during refactoring
- Generate new API endpoints
- Create configuration files

**Parameters:**
```typescript
{
  tool: 'create_file',
  parameters: {
    path: 'src/Models/User.cs',
    content: 'namespace MyApp.Models { public class User { } }',
    overwrite: false  // Fail if file exists
  }
}
```

**Note:** Could extend edit_file to support creating new files instead.

---

### 7. move_file (Lower Priority)
**Purpose:** Move/rename a file (with optional content updates).

**Use Case:**
- Reorganize file structure during refactoring
- Rename files to match new naming conventions
- Move files between directories

**Parameters:**
```typescript
{
  tool: 'move_file',
  parameters: {
    from: 'src/OldName.cs',
    to: 'src/NewName.cs',
    updateReferences: true  // Update imports in other files
  }
}
```

**Returns:**
```typescript
{
  success: true,
  data: {
    from: 'src/OldName.cs',
    to: 'src/NewName.cs',
    filesUpdated: 5  // Number of files with updated references
  }
}
```

**Note:** Complex - requires updating references across codebase. Might be better to do manually with multiple edit_file calls.

---

## Recommendations

### Implement Immediately
1. **find_references** - Critical for understanding code dependencies
2. **get_file_info** - Lightweight, very useful for planning

### Implement in Phase 3
3. **list_symbols** - Helps understand code structure

### Consider Later
4. **apply_template** - Nice to have, but edit_file can do this
5. **validate_syntax** - Build system handles this
6. **create_file** - Can extend edit_file instead
7. **move_file** - Too complex, use git/manual process

---

## Implementation Strategy

### Option 1: Start with find_references
Most impactful for code refactoring. Implement as enhanced grep:

```typescript
class FindReferencesTool extends BaseTool {
  async execute(params) {
    // 1. Use grep to find all occurrences
    // 2. Parse context around each match
    // 3. Classify as field, method call, instantiation, etc.
    // 4. Return structured results
  }
}
```

### Option 2: Start with get_file_info
Easiest to implement, immediate value:

```typescript
class GetFileInfoTool extends BaseTool {
  async execute(params) {
    // 1. Get file stats (size, mtime)
    // 2. Read first N lines for imports
    // 3. Count lines
    // 4. Detect language from extension
    // 5. Return metadata
  }
}
```

---

## Language Support

Tools should support multiple languages:

| Language   | find_references | list_symbols | Import Detection |
|------------|----------------|--------------|------------------|
| C#         | ✅ High        | ✅ High      | using statements |
| TypeScript | ✅ High        | ✅ Medium    | import/require   |
| JavaScript | ✅ Medium      | ✅ Medium    | import/require   |
| Python     | ✅ Medium      | ✅ Low       | import/from      |
| Java       | ✅ Medium      | ✅ Medium    | import           |
| Go         | ✅ Low         | ✅ Low       | import           |

Start with C# since that's the primary use case (.NET Framework → .NET SDK migration).

---

## Security Considerations

New tools must respect sandbox:
- ✅ All file operations go through sandbox.validatePath()
- ✅ Respect forbidden patterns
- ✅ Limit result sizes (prevent DoS)
- ✅ No arbitrary code execution

---

## Questions for User

1. **Which tool would be most valuable for your .NET modernization use case?**
   - find_references?
   - get_file_info?
   - list_symbols?

2. **What other operations do you frequently do when refactoring code?**

3. **Would you prefer tools to be language-specific or language-agnostic?**
   - e.g., `find_references_csharp` vs universal `find_references`

4. **Should tools use regex patterns or attempt to parse code structure?**
   - Regex: faster, less accurate
   - Parsing: slower, more accurate
