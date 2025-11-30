# find_references Tool - Design Document

## Overview

A regex-based tool to find references to symbols (classes, methods, variables) across the codebase. Designed to be "good enough" for code refactoring tasks without the complexity of LSP integration.

## Design Decision: Regex vs LSP

**Chosen Approach: Smart Regex**

### Why Not LSP?

LSP (Language Server Protocol) would provide perfect accuracy but comes with significant costs:

| Aspect | LSP | Regex |
|--------|-----|-------|
| Accuracy | Perfect | ~90-95% |
| Setup | Complex (requires language servers) | None |
| Speed | Slow (indexing required) | Fast |
| Dependencies | Heavy (OmniSharp, tsserver, etc.) | Lightweight |
| Maintenance | High (per-language servers) | Low |
| Resource Usage | High (memory, CPU) | Minimal |

For AI agents doing code modernization:
- **Speed > Perfect Accuracy** (agents can verify by reading code)
- **Simplicity > Complexity** (fewer failure modes)
- **"Good enough" is enough** (LLMs are smart enough to filter false positives)

### When LSP Makes Sense

LSP would be valuable for:
- IDE features (autocomplete, go-to-definition)
- Critical refactoring (safe rename across large codebases)
- Type checking and inference

For our use case (agents modernizing code with human oversight), regex suffices.

## Tool Specification

### Parameters

```typescript
interface FindReferencesParams {
  symbol: string;              // Symbol to search for (e.g., "SqlConnection")
  symbolType?: string;         // 'class' | 'method' | 'variable' | 'interface' | 'any'
  filePattern?: string;        // Glob pattern to filter files (e.g., "*.cs")
  includeComments?: boolean;   // Whether to include matches in comments
  contextLines?: number;       // Lines of context around each match (default: 0)
}
```

### Response

```typescript
interface FindReferencesResult {
  success: true;
  data: {
    symbol: string;
    totalReferences: number;
    files: Array<{
      file: string;              // Relative path
      references: Array<{
        line: number;
        column: number;
        context: string;         // The actual line
        type: ReferenceType;     // Classified reference type
        surrounding?: string[];  // Context lines if requested
      }>;
    }>;
  };
}

type ReferenceType =
  | 'definition'      // class SqlConnection { }
  | 'instantiation'   // new SqlConnection()
  | 'method_call'     // connection.Open()
  | 'type_reference'  // private SqlConnection _conn;
  | 'import'          // using System.Data.SqlClient;
  | 'parameter'       // void DoWork(SqlConnection conn)
  | 'unknown';        // Couldn't classify
```

## Implementation Strategy

### Phase 1: Basic Search

Use existing `grep` tool to find all occurrences:

```typescript
class FindReferencesTool extends BaseTool {
  async execute(params, context) {
    // 1. Build regex pattern
    const pattern = this.buildPattern(params);

    // 2. Use grep to find matches
    const grepResults = await this.grep.execute({
      pattern,
      filePattern: params.filePattern,
    }, context);

    // 3. For each match, read surrounding context
    const enriched = await this.enrichMatches(grepResults);

    // 4. Classify reference types
    const classified = this.classifyReferences(enriched);

    return this.formatResults(classified);
  }
}
```

### Phase 2: Language-Aware Patterns

Different patterns for different languages:

#### C# Patterns

```typescript
const csharpPatterns = {
  class: [
    `\\bclass\\s+${symbol}\\b`,           // class SqlConnection
    `\\b${symbol}\\s*:\\s*`,              // SqlConnection : IDisposable
    `\\b${symbol}\\s*<`,                  // SqlConnection<T>
  ],

  instantiation: [
    `\\bnew\\s+${symbol}\\b`,             // new SqlConnection()
    `\\bnew\\s+${symbol}\\s*\\(`,         // new SqlConnection("...")
  ],

  type_reference: [
    `:\\s*${symbol}\\b`,                  // private SqlConnection conn
    `<${symbol}>`,                        // List<SqlConnection>
    `\\(${symbol}\\s+`,                   // (SqlConnection conn)
  ],

  import: [
    `using\\s+.*\\.${symbol}`,            // using System.Data.SqlClient
  ],
};
```

#### TypeScript/JavaScript Patterns

```typescript
const tsPatterns = {
  class: [
    `\\bclass\\s+${symbol}\\b`,           // class User
    `\\binterface\\s+${symbol}\\b`,       // interface User
    `\\btype\\s+${symbol}\\b`,            // type User = ...
  ],

  instantiation: [
    `\\bnew\\s+${symbol}\\b`,             // new User()
  ],

  import: [
    `import\\s+.*${symbol}`,              // import { User } from ...
    `from\\s+.*${symbol}`,                // import User from ...
  ],
};
```

### Phase 3: Context Analysis

Read lines around each match to better classify:

```typescript
private async classifyReference(
  match: GrepMatch,
  contextLines: string[]
): Promise<ReferenceType> {
  const line = match.content.trim();

  // Check for definition keywords
  if (/\b(class|interface|enum)\s+/.test(line)) {
    return 'definition';
  }

  // Check for instantiation
  if (/\bnew\s+/.test(line)) {
    return 'instantiation';
  }

  // Check for import/using
  if (/\b(import|using|from)\b/.test(line)) {
    return 'import';
  }

  // Check for method call (symbol followed by parentheses)
  if (new RegExp(`${symbol}\\s*\\(`).test(line)) {
    return 'method_call';
  }

  // Check for type annotation (colon or angle brackets)
  if (new RegExp(`[:<]\\s*${symbol}\\b`).test(line)) {
    return 'type_reference';
  }

  // Look at surrounding lines for more context
  const fullContext = contextLines.join('\n');

  // Check if inside a method signature
  if (/\b(void|public|private|protected)\s+/.test(fullContext)) {
    return 'parameter';
  }

  return 'unknown';
}
```

### Phase 4: Comment Filtering

Optionally exclude matches in comments:

```typescript
private isInComment(line: string, language: string): boolean {
  const trimmed = line.trim();

  switch (language) {
    case 'csharp':
    case 'typescript':
    case 'javascript':
      return trimmed.startsWith('//') ||
             trimmed.startsWith('/*') ||
             trimmed.startsWith('*');

    case 'python':
      return trimmed.startsWith('#');

    default:
      return false;
  }
}
```

## Example Usage

### Example 1: Find all SqlConnection usages

**Input:**
```json
{
  "tool": "find_references",
  "parameters": {
    "symbol": "SqlConnection",
    "filePattern": "*.cs",
    "includeComments": false
  }
}
```

**Output:**
```json
{
  "success": true,
  "data": {
    "symbol": "SqlConnection",
    "totalReferences": 15,
    "files": [
      {
        "file": "src/DataAccess.cs",
        "references": [
          {
            "line": 5,
            "column": 12,
            "context": "using System.Data.SqlClient;",
            "type": "import"
          },
          {
            "line": 12,
            "column": 20,
            "context": "    private SqlConnection _connection;",
            "type": "type_reference"
          },
          {
            "line": 25,
            "column": 24,
            "context": "        _connection = new SqlConnection(connectionString);",
            "type": "instantiation"
          },
          {
            "line": 45,
            "column": 16,
            "context": "    public void Execute(SqlConnection conn) {",
            "type": "parameter"
          }
        ]
      }
    ]
  }
}
```

### Example 2: Find method references

**Input:**
```json
{
  "tool": "find_references",
  "parameters": {
    "symbol": "GetUserById",
    "symbolType": "method",
    "contextLines": 2
  }
}
```

**Output:**
```json
{
  "success": true,
  "data": {
    "symbol": "GetUserById",
    "totalReferences": 8,
    "files": [
      {
        "file": "src/UserService.cs",
        "references": [
          {
            "line": 25,
            "column": 12,
            "context": "    public User GetUserById(int id) {",
            "type": "definition",
            "surrounding": [
              "    /// Get user by ID",
              "    public User GetUserById(int id) {",
              "        return _repository.FindById(id);"
            ]
          }
        ]
      },
      {
        "file": "src/Controllers/UserController.cs",
        "references": [
          {
            "line": 42,
            "column": 28,
            "context": "        var user = _service.GetUserById(id);",
            "type": "method_call",
            "surrounding": [
              "    public IActionResult Get(int id) {",
              "        var user = _service.GetUserById(id);",
              "        return Ok(user);"
            ]
          }
        ]
      }
    ]
  }
}
```

## Accuracy Expectations

### What It Handles Well

✅ Class references
✅ Method calls with parentheses
✅ Type annotations
✅ Imports/using statements
✅ Instantiations (new Keyword)
✅ Simple variable names

### Edge Cases / Limitations

⚠️ **String literals**: `"SqlConnection"` in strings will match
⚠️ **Partial matches**: `SqlConnectionFactory` will match if searching for `SqlConnection`
⚠️ **Comments**: Optionally excluded, but simple heuristic
⚠️ **Overloaded names**: Can't distinguish `User` class from `User` variable
⚠️ **Scope**: Doesn't understand local vs global scope

### Mitigation Strategies

1. **Use word boundaries**: `\b${symbol}\b` to avoid partial matches
2. **Provide context**: Return surrounding lines for agent to verify
3. **Classify confidently**: Mark uncertain matches as 'unknown'
4. **Let LLM filter**: Agent can read actual code and decide
5. **Pattern specificity**: Use symbol type to narrow patterns

## Performance Considerations

- **Fast**: Uses existing grep infrastructure
- **Scalable**: Parallelizable across files
- **Memory-efficient**: Streams results
- **No indexing**: Works immediately on any codebase

Benchmarks (estimated):
- Small project (100 files): < 1 second
- Medium project (1000 files): < 5 seconds
- Large project (10000 files): < 30 seconds

## Future Enhancements

### Optional LSP Mode

Add LSP as an optional enhancement:

```yaml
# Config
tools:
  find_references:
    mode: "regex"  # or "lsp" if available
    lsp:
      enabled: false
      servers:
        csharp: "omnisharp"
        typescript: "typescript-language-server"
```

Benefits:
- Users can opt-in if they need perfect accuracy
- Most users get fast regex by default
- Advanced users can configure LSP

### Language-Specific Parsers

For critical languages, use lightweight parsers:
- C#: Roslyn (heavy, but very accurate)
- TypeScript: typescript compiler API
- Python: ast module

Trade-off: More accurate but slower and more complex.

## Comparison with Alternatives

| Approach | Accuracy | Speed | Complexity | Dependencies |
|----------|----------|-------|------------|--------------|
| **Regex (proposed)** | 90% | Fast | Low | None |
| LSP | 99% | Slow | Very High | Many |
| Language Parsers | 95% | Medium | High | Per-language |
| AST Analysis | 98% | Slow | Very High | Per-language |

## Conclusion

**Recommendation: Implement regex-based approach**

Reasons:
1. ✅ Fast and simple
2. ✅ Good enough for agent workflows
3. ✅ No external dependencies
4. ✅ Works across all languages
5. ✅ Easy to maintain and extend
6. 🔄 Can add LSP later as optional enhancement

The regex approach provides the best balance of:
- **Speed** for agent iteration
- **Simplicity** for reliability
- **Accuracy** for practical use cases
- **Maintainability** for long-term support
