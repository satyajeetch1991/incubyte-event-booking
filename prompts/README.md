# AI conversation inventory

**Incomplete.** The assessment requires every relevant session in its original user-facing format or via a public share link. Where a tool cannot export or store its history, the PDF permits a complete verbatim copy identifying the tool. This inventory describes the evidence and cannot replace it.

| Tool and record | Dates (UTC) | Purpose and collection method | Status |
| --- | --- | --- | --- |
| OpenAI Codex in VS Code · [assessment-dialogue.jsonl](assessment-dialogue.jsonl) | Dec 10–12, 2026 through 04:49:36 UTC | Earlier 46-record snapshot of the brief, planning, implementation and initial delivery work | Preserved as originally found. Partial, overlaps the text copy. |
| OpenAI Codex in VS Code · [codex-visible-2026-12-12.txt](codex-visible-2026-12-12.txt) | Dec 10, 19:24:18 to Dec 12, 11:24:13 UTC, 2026 | Same project thread. 71 visible messages copied verbatim with speaker and time labels and local folder redactions. Covers requirements, architecture, phase instructions, TDD, debugging, CI, deployment, owner-reported admin provisioning, production verification, security, reflection and audit | Interim dialogue copy. Excludes tool execution records. The session was open at capture. Original user-facing export still preferred. |
| Codex attachment · [codex-request-2026-12-12.txt](codex-request-2026-12-12.txt) | Dec 12, 2026 | Exact file copy of the pasted final compliance request | Attachment only |
| ChatGPT outside Codex · owner to provide one entry per conversation | Dates and count unknown | Assessment interpretation, master prompt, planning, architecture, deployment, troubleshooting, Git, submission and compliance review | Missing original exports or public links |

One primary VS Code thread was identified. Nested runtime records do not establish additional user-facing chats. Confirm other sessions across accounts and devices. The earlier JSONL may contain local paths. Review permitted redactions before publishing.

## Owner steps

1. Open each relevant ChatGPT conversation, including any separate planning, deployment and troubleshooting threads. Review the entire conversation for sensitive content. Use the conversation-level Share control and copy the full conversation link. Verify it signed out and confirm that the first and last messages are present. Anyone with a public link can read it. Refresh the link after any further exchanges. [ChatGPT sharing instructions](https://help.openai.com/en/articles/7925741-chatgpt-shared-links-faq)
2. Alternatively request an export under Settings → Data Controls → Export Data. Download and inspect it privately. Supply original project-only conversation files if available. Keep unrelated account data out of the repository. When only an account-wide export is available, prefer individual permitted share links. [Export instructions](https://help.openai.com/en/articles/7260999-how-do-i-export-my-chatgpt-history-and-data)
3. Supply the links here or place original files under prompts/ using separate folders for each tool and session. Retain original filenames, contents and formats. Record each title, tool, dates, purpose, filename or link and whether it includes the final message.
4. After the last Codex exchange, obtain the complete user-facing export or share link if available. Otherwise follow the PDF fallback where applicable and copy the entire visible conversation verbatim, including the final response and relevant attachments. Check for any other chats. Keep internal logs private.
5. Limit redactions to credentials, personal information and local paths. Check for passwords, tokens and database connection strings. Review each file before staging. Verify every link and message boundary in the final submission copy.
