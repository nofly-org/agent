# Installing the NoFly MCP server

These steps are for an AI agent, such as Cline, that is setting up NoFly's MCP server for a user.

NoFly's MCP server lets you check AI agent files for security problems before you write or use them: MCP configs,
skills, slash commands, hooks, rules files and memory. It runs on the user's machine, needs no account and no API key,
and has no dependencies beyond Node.js.

## Requirements

- Node.js 18 or newer. Check with `node --version`. If it is missing or older, ask the user to install a current
  Node.js LTS first.

## Install

1. Look up the current version, so the config pins it:

   ```bash
   npm view @nofly/agent version
   ```

2. Add NoFly to the MCP settings file (for Cline, `cline_mcp_settings.json`), with `<version>` replaced by the number
   from step 1:

   ```json
   {
     "mcpServers": {
       "nofly": {
         "command": "npx",
         "args": ["-y", "@nofly/agent@<version>", "mcp", "serve"],
         "disabled": false,
         "autoApprove": []
       }
     }
   }
   ```

   Keep any servers already in the file. On Windows, if the server does not start because `npx` is not found, use
   `"command": "cmd"` and put `"/c", "npx"` in front of the other arguments.

   Pinning the version means the server only changes when the user chooses to update it. To update later, repeat
   step 1 and change the version in `args`.

3. Leave `autoApprove` empty unless the user asks otherwise. `nofly_fix` with `apply: true` writes to files.

## Check that it works

Call `nofly_check` with `path` set to the absolute path of the user's project. A working server returns JSON with
`scanned`, `blocked` and `flagged` counts and a `results` list. A project with no AI agent files returns
`"scanned": 0`, which is a normal result.

## Tools

| Tool | What it does |
| --- | --- |
| `nofly_review_change` | Review the content of an AI agent file before you write it. Pass `content` and the `path` it will be written to; returns ALLOW, FLAG or BLOCK with findings. Nothing is written. |
| `nofly_check` | Check the AI agent files under a path. Returns each file's verdict and findings with line numbers. |
| `nofly_rules` | List what NoFly's firewall refuses in this workspace. Read it before writing commands or agent files. |
| `nofly_explain` | Explain the findings in one file and whether each is likely a false positive. |
| `nofly_fix` | Suggest a minimal fix for one file. `apply: true` saves it over the file. |
| `nofly_scan_models` | Find the AI models the code loads and look each one up. |
| `nofly_review_plan` | Threat-model a plan before building it. Runs locally. |

Always pass absolute paths. The server resolves relative paths from the folder it was started in, which is usually
not the user's project.

## What leaves the machine

On a machine that is not enrolled in a NoFly org (`nofly init`), every tool runs on the machine and nothing is sent
to NoFly. The one lookup that goes out is the name of each MCP server package (and its version when pinned), checked
against [osv.dev](https://osv.dev) and the npm or PyPI registry. To keep even that on the machine, add
`"env": { "NOFLY_OFFLINE": "1" }` to the server entry. On an enrolled machine, the files and model names the tools
look at are also sent to the org's NoFly server, with secrets masked.

## Optional: screen every tool call

The MCP server only checks what you ask it to. NoFly can also screen every Cline tool call and tool result through
Cline's hooks, blocking commands such as `curl | sh`, reverse shells and key exfiltration before they run. This adds
hook scripts to the project, so ask the user first. Then, from the project folder:

```bash
npx -y @nofly/agent@<version> install-hook --agent cline
```

This writes `PreToolUse` and `PostToolUse` scripts to `.clinerules/hooks/`. Cline runs one script per event, so if
the project already has its own script there, the command changes nothing and says so. Restart Cline afterwards.
`npx -y @nofly/agent@<version> install-hook --agent cline --uninstall` removes them again.

More: [README](./README.md) · [SECURITY.md](./SECURITY.md) · [nofly.ai](https://www.nofly.ai)
