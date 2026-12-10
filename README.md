# Event Ticket Booking System

A full-stack ticket booking kata for the Incubyte Software Craftsperson Apprentice assessment. The initial milestone establishes the TypeScript workspaces and their build tooling. Booking behavior and user-facing pages are scheduled for later TDD slices.

## Local setup

Use Node.js 22.13.1 and npm 10.9.2. From the repository root, run:

```sh
npm ci
npm run check
```

The check runs TypeScript in both workspaces, ESLint, Prettier, the backend compiler, and the Vite production build. Use `npm run dev -w @booking/frontend` to serve the frontend scaffold. Both application entry modules are empty at this milestone. Database setup, the API server, and behavioral test commands will follow with their implementation.

## Structure

- `apps/backend` houses the Node.js API workspace.
- `apps/frontend` houses the browser workspace.
- `.env.example` lists proposed local configuration with placeholders. Supply backend secrets only to the API environment.
- `prompts/` holds the assessment conversation archive and its collection status.

## My AI Usage

The owner supplied the project brief, required genuine Red–Green–Refactor, and approved the Phase 0 architecture. OpenAI Codex in VS Code read the assessment, proposed the schema and concurrency strategy, and prepared the initial workspace tooling. Setup verification is separate from application tests. Future entries will identify decisions, corrections, validation, and the owner's own reflection as they occur.
