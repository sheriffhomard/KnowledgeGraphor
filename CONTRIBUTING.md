# Contributing to KnowledgeGraphor

## Principles

1. **Progressive implementation**: Only build the currently authorized phase. Do not activate Redis, Neo4j, Qdrant, or AI pipelines prematurely.
2. **Honest status reporting**: Distinguish clearly between implemented, partially implemented, and planned features. Never add fake dashboards or hardcoded production data.
3. **Architecture boundaries**:
   - Keep frontend completely independent of Cypher.
   - Keep API routes, business logic services, repositories, and ORM models separated.
   - Centralize entity and relationship types in `shared/schema.ts` and mirror them in `backend/app/schemas/`.
4. **Demo isolation**: Any sample fixtures must carry `isDemo: true` / `is_demo=True`, remain opt-in, and stay removable without affecting user data.
5. **Security**: Never commit `.env` files, secrets, or user documents. Keep file uploads path-confined and validated.

## Workflow

1. Inspect the repository and preserve working functionality.
2. Make minimal, well-typed changes matching the assigned scope.
3. Add or update automated tests for every significant change.
4. Run linting, formatting checks, type checks, and tests before finishing:
   - `npm run lint`
   - `npm run lint:eslint`
   - `npm run format:check`
   - `npm test`
   - `npm run build`
5. Update `CHANGELOG.md` and relevant ADRs in `docs/adr/`.
