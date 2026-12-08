# Google connectors: what we checked

Checked on 2026-12-08 from Anthropic's and Google's own pages, plus one live test of the tools. Items marked "not confirmed" are not confirmed. Anthropic changes these pages often: recheck before a launch.

## Which connectors the book needs

| Job | Connector | Checked live 2026-12-08 |
|---|---|---|
| Find, read, create "My Finances" | Google Drive | create (text/plain makes a Google Doc), search, read: work |
| Append lines to the book | Google Docs (separate connector, beta) | batch update `insertText` at `endOfSegmentLocation`: works, Latin and Cyrillic |

The Drive connector cannot change a file it did not create, so Claude creates the book itself.

## How a person turns them on

Web (claude.ai), and the Claude desktop app:

1. Open Customize > Connectors (direct link: https://claude.ai/customize/connectors). In the desktop app the sidebar may say Plugins instead of Connectors.
2. Open Google Drive, press Connect (or Add), sign in with Google, accept.
3. Do the same for Google Docs. Docs, Sheets and Slides are separate connectors next to Drive, Gmail and Calendar.
4. In a chat: press + at the lower left of the message box, find Connectors (or Plugins), and switch Drive and Docs on. The toggle is per chat.

In the desktop app the Google sign-in page opens in the browser. Source: https://support.claude.com/en/articles/10166901-use-google-workspace-connectors and https://claude.com/docs/connectors/getting-started.md and https://claude.com/docs/connectors/google/drive

Phone app: Anthropic says a connected connector "is available in your conversations on the web, desktop, and mobile" and that the mobile app supports remote connectors (https://claude.com/docs/connectors/getting-started.md). Adding a new connector from the phone app itself: not confirmed. Advice for the person: connect once on a computer, then use the + menu in the phone app. The Docs connector's live-editing side pane is documented for web (Chrome) and desktop only. Whether Claude can append to a Doc from the phone app: not confirmed (it uses the same tool call, not the pane, but we did not test on a phone).

Team and Enterprise: an Owner must add the connector in Organization settings > Connectors first. Then each member signs in with their own Google account. If Google blocks the sign-in, a Google Workspace admin must mark Claude as a trusted app.

## Which plans

- Anthropic's support page says the Google Workspace connectors are "available for all users on Claude and Claude Desktop" and gives no plan table. Free plan: not confirmed in writing, and not tested. Treat Free as "maybe".
- Google's page for its own Drive MCP server (a custom connector, not the one we use) says Claude Enterprise, Pro, Max or Team: https://developers.google.com/workspace/drive/api/guides/configure-mcp-server
- If the person has no connector, START.md offers path 3 (copy and paste, no connector).

## Claude Code

Anthropic says: connectors added in claude.ai are available in Claude Code, in the terminal and in cloud sessions, when the person signs in with their Claude account (https://claude.com/docs/connectors/getting-started.md, which points to https://code.claude.com/docs/en/mcp#use-mcp-servers-from-claude-ai). One April 2026 blog post says the Drive tools appear after a restart and show in `/mcp` (https://dev.classmethod.jp/articles/claude-google-drive-update-io/). Whether the separate Docs connector also appears in Claude Code: not confirmed. If it does not, the person can use path 3, or add Google Docs as a custom MCP server.

## Can claude.ai's code execution tool reach the internet?

Sometimes. There is a toggle "Allow network egress" in Settings > Capabilities (the page also calls the area "Create and edit files"): https://support.claude.com/en/articles/12111783-create-and-edit-files-with-claude. The page says that on Free, Pro and Max network access is on, limited to approved package sources, and it also describes the toggle as the way to reach external data. Another help page says it is off by default. Team and Enterprise default to package managers only. The two pages disagree, so the answer is: do not rely on it. Consequences for us:

- The calculation snippet (prompts/calc.md) needs no internet. Claude pastes the book text into it.
- Claude reads START.md, RULES.md and the tax files with its web or fetch tool, not with the code tool.
- If Claude cannot fetch the web at all, the person uses the "Copy full prompt" button on the site, which copies the whole START.md.
