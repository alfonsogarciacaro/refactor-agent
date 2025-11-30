// Default configuration template for initialization

export const DEFAULT_CONFIG_TEMPLATE = `# CodeMod Agent Configuration
# See documentation: https://github.com/yourusername/codemod-agent

# LLM Configuration
llm:
  endpoint: "https://api.company.com/v1/chat/completions"
  model: "gpt-4"
  apiKey: "\${CODEMOD_AGENT_API_KEY}"  # Set via environment variable
  timeout: 120000  # 2 minutes
  maxRetries: 3
  temperature: 0.1
  maxTokens: 4000

# Project Settings
project:
  root: "."  # Relative to this config file
  include:
    - "**/*.cs"
    - "**/*.csproj"
  exclude:
    - "**/bin/**"
    - "**/obj/**"
    - "**/node_modules/**"
    - "**/.git/**"

# Security & Sandboxing
security:
  sandbox:
    enabled: true
    allowedPaths:
      - "\${PROJECT_ROOT}"
    deniedPaths:
      - "\${PROJECT_ROOT}/.git"
    forbiddenPatterns:
      # Glob patterns for files to never modify (relative to allowed paths)
      # - "**/*.dll"
      # - "**/*.exe"
      # - "**/packages.lock.json"
      # - "**/.env*"
  auditLog:
    enabled: true
    path: ".codemod-agent/audit.jsonl"
    logLevel: "minimal"  # minimal | standard | detailed
    redactSecrets: true

# Build & Test Commands
buildTest:
  build:
    command: "dotnet build"
    workingDir: "\${PROJECT_ROOT}"
    timeout: 300000  # 5 minutes
  test:
    command: ""  # Leave empty to skip tests
    workingDir: "\${PROJECT_ROOT}"
    timeout: 600000  # 10 minutes
  errorPatterns:
    # MSBuild error pattern
    - pattern: '(?<file>[^\\(]+)\\((?<line>\\d+),(?<column>\\d+)\\): error (?<code>\\w+): (?<message>.+)'
      type: "msbuild"
    # Generic error pattern
    - pattern: 'Error:\\s+(?<message>.+)\\n\\s+at\\s+(?<file>[^:]+):(?<line>\\d+)'
      type: "generic"

# Orchestration Settings
orchestration:
  batchSize: 5
  maxConcurrentAgents: 5
  maxRetriesPerFile: 3
  checkpointInterval: 10  # Save state every 10 files
  stateDir: ".codemod-agent/state"

# Agent Configuration
agents:
  main:
    systemPromptTemplate: "templates/system-prompts/main-agent.hbs"
    maxTurns: 50
  file:
    systemPromptTemplate: "templates/system-prompts/file-agent.hbs"
    maxTurns: 10
    contextWindow: 8000

# Tool Configuration
tools:
  enabled:
    - "list_dir"
    - "grep"
    - "read_file"
    - "get_file_info"
    - "edit_file"
  limits:
    read_file:
      maxFileSize: 1048576  # 1MB
      allowedExtensions:
        - ".cs"
        - ".csproj"
        - ".json"
        - ".xml"
        - ".config"
    edit_file:
      backupEnabled: false  # User should use git for version control
      backupDir: ".codemod-agent/backups"
    grep:
      maxResults: 500
    list_dir:
      maxDepth: 10
`;

export const DEFAULT_ENV_TEMPLATE = `# CodeMod Agent Environment Variables
# Copy this file to .env and fill in your values

# LLM API Key
CODEMOD_AGENT_API_KEY=your-api-key-here
`;
