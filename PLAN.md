Listen to me, I want to write a cli tool for code agents. That's silly, you'll said. There are plenty open source ones available already. Yeah, I know, but I work at a Financial institution and we have strict security and compliance requirements. So I need to build my own. I'm at home now, so I can take advantage of existing agents (like you!) to build the agent cli tool meeting my company's requirements and use it there.

The thing is, I do have access to chat-gpt models via ONE endpoint. I stress one endpoint because it's not the classic OpenAI API. The most important consequence: I cannot pass tools via the API, only via prompts. So I need to have a template for that (probably a jinja template).

For now, the main use case for this code agent will be to modernize old applications. For example, convert a 2-tier .NET Framework desktop app to a 3-tier dotnet sdk app, moving code calling the database to a web api, etc.

The workflow will be like this:
1. First, have a dialog with the LLM to inspect the code base and identify what to do.
2. Likely convert one file to have some samples to provide other agents.
3. Then generate the instructions to spawn single-file agents and the list of files to convert.
4. Spawn parallel agents that convert files in batches (e.g. 5 agents working in parallel)
5. When the agent batch finishes job, run a build and/or testing to verify everything is ok (this is run by the tool not the LLM)
6. If the build/test fails, extract the errors corresponding to each file and send it back to the corresponding agent to fix the issues (I haven't decided yet what to do with errors from other files).
7. Repeat steps 4-6 until the build/test passes (agents are not respawned, just resumed, agents with no errors are done)
8. When one batch finishes ok, spawn a new batch (step 4) until all files are converted.

So the tool needs to:
- Be controlled via CLI, not IDE dependent.
- Have a configuration file to specify the LLM endpoint, model, build/test command, batch size, etc.
- Provide a jinja template for tools definitions and prompts for code refactoring tasks
- Provide some tools for the LLM via prompt, at a minimum (list directories, do grep searches, read file, edit file). Some advocate for using code for tool calling, but this has security implications, so stick with JSON tool calling for now.
- Start with a dialog to plan the tasks and generate the instructions for the sub-agents.
- Spawn several agents and wait for them to finish, run the build/test (command must be configurable), extract errors from the output, send them back to the corresponding agents, repeat and move to next batch when build/test passes.

Looks good? Am I missing something? What's the best language for this: Python or Typescript? One advantage of NodeJS/Typescript is that I can bundle all dependencies so users don't need to create virtual environments, install packages, etc. I also haven't decided if passing just my own tool definitions or make the tool compatible with MCP servers, what do you think? Let's start planning (don't write code yet)!
