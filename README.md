# Galanki

Galanki is an experimental learning app that turns material you are studying into a connected knowledge base and engaging practice. Its aim is to make it easier to bring in notes, explore a topic through short questions, revisit what you have learned, and see where to focus next.

The first version is planned as a polished, phone-friendly app that can be installed from the web. It will start with a simple learning loop: import Markdown, practice, get lightweight feedback, schedule a future review, and track progress. Galanki is an early product experiment; its learning experience and outcomes still need to be evaluated.

## Proposed stack

- **App:** Next.js and TypeScript, with shared Zod schemas.
- **Hosting:** Vercel for the app; Cloudflare for DNS for `galanki.xyz`.
- **Database:** Supabase-managed PostgreSQL.
- **Model providers:** A configurable hosted-model gateway, with Anthropic, OpenAI, and Perplexity credentials available for development.
- **Review scheduling:** FSRS, a spaced-repetition scheduler.

These are the current project choices and plan; implementation is just getting started.
