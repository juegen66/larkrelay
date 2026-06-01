# Repository Guidelines

## Project Structure & Module Organization

This is a Next.js 16 TypeScript app using the App Router. UI routes and layouts live in `src/app`, including Clerk auth pages under `src/app/sign-in` and `src/app/sign-up`. The catch-all API route at `src/app/api/[[...route]]/route.ts` delegates to Hono in `src/server/app.ts`.

Server code is organized by domain: Drizzle database code in `src/server/db`, Feishu webhook/client code in `src/server/feishu`, and Mastra agent code in `src/mastra`. Static assets belong in `public`. Root config files include `next.config.ts`, `drizzle.config.ts`, `eslint.config.mjs`, and `tsconfig.json`.

## Build, Test, and Development Commands

Use pnpm, as declared by `packageManager`.

- `pnpm dev`: start the local dev server, usually at `http://localhost:3000`.
- `pnpm build`: create a production build and run framework checks.
- `pnpm start`: run the built production server.
- `pnpm lint`: run ESLint with Next.js core web vitals and TypeScript rules.
- `pnpm db:generate`: generate Drizzle migrations from schema changes.
- `pnpm db:migrate`: apply migrations.
- `pnpm db:push`: push schema changes directly for local iteration.
- `pnpm db:studio`: open Drizzle Studio.

## Coding Style & Naming Conventions

Write TypeScript for `strict` mode. Prefer path aliases such as `@/server/db` over long relative imports. Keep server-only concerns in `src/server` and React UI concerns in `src/app`.

Follow the existing style: two-space indentation, double quotes, semicolons, named exports for reusable utilities, and default exports for Next.js route/page components where required. Use kebab-case for route folders and files such as `message-receive.ts`; use PascalCase for React components.

## Testing Guidelines

There is currently no dedicated test script or framework. For now, verify changes with `pnpm lint` and `pnpm build`. When adding tests, colocate them as `*.test.ts` or `*.test.tsx`, and add a `pnpm test` script in `package.json`. Prioritize Feishu event parsing, database behavior, and Mastra agent logic.

## Commit & Pull Request Guidelines

The Git history uses concise, imperative summaries, for example: `Add initial project structure with Next.js, Clerk authentication, and Drizzle ORM setup`. Keep subjects direct.

Pull requests should include a short description, verification steps (`pnpm lint`, `pnpm build`, migrations), linked issues if applicable, and screenshots for visible UI changes. Call out database migrations, environment variable changes, and Feishu webhook behavior changes.

## Security & Configuration Tips

Copy `env.example` when setting up local variables. Do not commit secrets, Clerk keys, database URLs, Feishu credentials, or OpenAI API keys. Treat webhook handlers and agent prompts as externally reachable surfaces: validate payloads and avoid logging sensitive data.

可以使用shadcn ui组件需要使用shadcn