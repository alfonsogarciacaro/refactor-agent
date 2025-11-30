# CodeMod Agent

A TypeScript/Node.js CLI tool for AI-powered code modernization with strict security controls, designed for financial institutions and enterprises with compliance requirements.

## 🎯 Purpose

Built specifically for modernizing legacy applications (e.g., .NET Framework → .NET SDK, 2-tier → 3-tier architectures) using LLM-powered agents with human oversight.

## ✨ Key Features

### 🔐 Security First
- **Triple-layer file security**: Allowed paths, denied paths, and forbidden glob patterns
- **Automatic .gitignore respect**: Won't touch ignored files
- **No arbitrary code execution**: Declarative JSON tools only
- **Comprehensive audit logging**: Full trail of all agent actions
- **Sandboxed file access**: Path validation, symlink protection, extension whitelisting

### 🛠️ Core Tools
- **list_dir**: Browse directory structure (respects .gitignore)
- **grep**: Search files with regex (respects .gitignore)
- **read_file**: Read file contents safely
- **edit_file**: Apply search/replace edits with atomic writes

### 🤖 Agent Orchestration
- **Parallel batch processing**: Process multiple files simultaneously
- **Build/test integration**: Automatic validation after changes
- **Error feedback loops**: Agents fix issues based on build errors
- **State persistence**: Resume from checkpoints after failures

### 📊 Audit & Compliance
- **JSONL audit logs**: Minimal, standard, or detailed logging levels
- **Secret redaction**: Automatic sanitization of credentials
- **No backups needed**: Users manage version control with git
- **Local-only operation**: No external dependencies except approved API

## 🚀 Quick Start

### Installation

```bash
npm install
npm run build
```

### Initialize Configuration

```bash
npm run dev -- init
```

This creates `.codemod-agent.yml`:

```yaml
# LLM Configuration
llm:
  endpoint: "https://api.company.com/v1/chat/completions"
  model: "gpt-4"
  apiKey: "${CODEMOD_AGENT_API_KEY}"

# Project Settings
project:
  root: "."
  include:
    - "**/*.cs"
  exclude:
    - "**/bin/**"
    - "**/obj/**"

# Security
security:
  sandbox:
    enabled: true
    allowedPaths:
      - "${PROJECT_ROOT}"
    deniedPaths:
      - "${PROJECT_ROOT}/.git"
    forbiddenPatterns:
      - "**/*.dll"
      - "**/*.exe"
      - "**/secrets.json"
  auditLog:
    enabled: true
    path: ".codemod-agent/audit.jsonl"
    logLevel: "minimal"

# Build & Test
buildTest:
  build:
    command: "dotnet build"
    workingDir: "${PROJECT_ROOT}"
  test:
    command: "dotnet test"
    workingDir: "${PROJECT_ROOT}"

# Orchestration
orchestration:
  batchSize: 5
  maxConcurrentAgents: 5
  maxRetriesPerFile: 3
```

### Set Environment Variables

Create `.env`:

```bash
CODEMOD_AGENT_API_KEY=your-api-key-here
```

### Run Interactive Planning

```bash
npm run dev -- plan
```

### Execute Conversion

```bash
npm run dev -- execute
```

## 📖 Documentation

- **[Sandbox Security](docs/SANDBOX-SECURITY.md)** - Complete security guide (3 layers)
- **[.gitignore Support](docs/GITIGNORE-SUPPORT.md)** - How gitignore filtering works
- **[Additional Tools](docs/ADDITIONAL-TOOLS.md)** - Proposed future tools
- **[Find References Design](docs/FIND-REFERENCES-DESIGN.md)** - Regex vs LSP analysis
- **[Progress](PROGRESS.md)** - Implementation roadmap and status
- **[Changelog](CHANGELOG.md)** - Version history

## 🏗️ Architecture

```
my-agent1/
├── src/
│   ├── cli/              # CLI commands
│   ├── core/
│   │   ├── config/       # Configuration system (Zod validation)
│   │   ├── agent/        # Agent framework
│   │   ├── llm/          # LLM client and prompt builder
│   │   ├── tools/        # Tool implementations
│   │   ├── orchestration/# Batch manager, build runner
│   │   └── audit/        # Audit logger with sanitizer
│   ├── utils/            # Utilities (gitignore parser)
│   └── types/            # TypeScript types
├── templates/
│   └── system-prompts/   # Handlebars templates
└── tests/
    ├── unit/             # Unit tests
    └── fixtures/         # Test data
```

## 🔧 Technology Stack

- **Language**: TypeScript with strict mode
- **Runtime**: Node.js 18+
- **Config**: YAML + Zod validation
- **Templating**: Handlebars
- **CLI**: Commander + Inquirer
- **Testing**: Vitest (61 tests, 100% passing)
- **Bundling**: pkg (standalone) + ncc (with Node.js)

## 🧪 Testing

```bash
# Run all tests
npm test

# Watch mode
npm run test:watch

# With coverage
npm test -- --coverage
```

**Current Status:**
- ✅ 61 tests passing
- ✅ 3 test suites
- ✅ Clean TypeScript compilation

## 🛡️ Security Features

### Three-Layer File Protection

1. **Allowed Paths** (directory whitelist)
   ```yaml
   allowedPaths:
     - "${PROJECT_ROOT}"
   ```

2. **Denied Paths** (directory blacklist - higher priority)
   ```yaml
   deniedPaths:
     - "${PROJECT_ROOT}/.git"
   ```

3. **Forbidden Patterns** (file-level glob patterns)
   ```yaml
   forbiddenPatterns:
     - "**/*.dll"          # Block binaries
     - "**/*.exe"          # Block executables
     - "**/secrets.json"   # Protect credentials
     - "build/**"          # Block build directory
   ```

### Automatic .gitignore Respect

Tools automatically skip files in `.gitignore`:
- `node_modules/`
- `bin/`, `obj/`
- `*.log`
- `.env*`
- etc.

## 📝 Usage Example

### Example Workflow

1. **Planning Phase** (Interactive)
   - Agent explores codebase
   - User and agent collaborate on strategy
   - Agent creates conversion plan with examples

2. **Execution Phase** (Automated)
   - Process files in batches (e.g., 5 at a time)
   - Run build/test after each batch
   - Fix errors automatically
   - Continue until all batches pass

3. **Resume After Failure**
   - Load checkpoint
   - Continue from last incomplete batch

### Tool Usage Examples

**List directory (respects .gitignore):**
```json
{
  "tool": "list_dir",
  "parameters": {
    "path": "src",
    "recursive": true
  }
}
```

**Search for pattern:**
```json
{
  "tool": "grep",
  "parameters": {
    "pattern": "SqlConnection",
    "filePattern": "*.cs"
  }
}
```

**Read file:**
```json
{
  "tool": "read_file",
  "parameters": {
    "path": "src/DataAccess.cs"
  }
}
```

**Edit file (search/replace):**
```json
{
  "tool": "edit_file",
  "parameters": {
    "path": "src/DataAccess.cs",
    "edits": [
      {
        "search": "using System.Data.SqlClient;",
        "replace": "using Microsoft.Data.SqlClient;",
        "occurrence": 1
      }
    ]
  }
}
```

## 🎯 Use Cases

### .NET Framework → .NET SDK Migration

Modernize 2-tier desktop apps to 3-tier web apps:
- Move database code to Web API
- Update using statements
- Convert WinForms to web UI
- Update project files

### Batch Refactoring

- Rename classes/methods across codebase
- Update deprecated API calls
- Modernize code patterns
- Fix security vulnerabilities

### Compliance & Audit

- Full audit trail of all changes
- No arbitrary code execution
- Sandboxed file access
- Secret redaction in logs

## 📊 Current Status

**Phase 1: Foundation** ✅ Complete
- Configuration system
- Type definitions
- Sandbox security
- Audit logging

**Phase 2: Tools** ✅ Complete
- 5 tools implemented (list, grep, read, edit, file info)
- .gitignore support
- Forbidden file patterns
- 61 tests passing

**Phase 3: LLM Integration** ✅ Complete
- HTTP client with retry logic
- Prompt builder with Handlebars
- Tool call parser
- System prompt templates

**Phase 4: Agent Framework** ✅ Complete
- Base agent with conversation loop
- State manager with checkpoints
- Main agent (planning)
- File agent (conversion)

**Phase 5: Orchestration** ✅ Complete
- Batch manager
- Build runner
- Error parser

**Phase 6: CLI** ✅ Complete
- Commands (init, plan, execute, resume, audit)
- Interactive prompts with inquirer
- Progress indicators with ora
- Colored output with chalk

**Phase 7-8: Final Steps**
- Testing & hardening
- Distribution (pkg + ncc bundling)

## 🤝 Contributing

This is an internal tool for financial institutions. See implementation plan in `PROGRESS.md`.

## 📄 License

MIT

## 🙏 Acknowledgments

Built with security and compliance in mind for enterprise code modernization.

---

**Status**: Phase 5 Complete | 61 Tests Passing | 5 Tools | Full Orchestration | CLI Next
