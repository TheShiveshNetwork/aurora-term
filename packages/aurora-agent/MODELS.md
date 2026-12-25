# Models

`src/agents/models.ts` decides which model an agent uses. In this order:

1. the model that was chosen for the session,
2. `ACTIVE_AI_MODEL_FAST`, `ACTIVE_AI_MODEL_BALANCED` or `ACTIVE_AI_MODEL_POWERFUL` for the tier of the agent,
3. the default of the provider in `ACTIVE_AI_PROVIDER` for that tier.

The app sets these from Settings → AI. When the agent is started by hand, they come from `.env` (see `.env.example`).

## Working memory

Mastra puts the working memory into the prompt between XML tags. Some models, such as the Llama models at Groq, take those tags for the syntax of tool calls, and then write `<function=...>` instead of calling a tool. `src/agents/working-memory-policy.ts` switches the working memory off for them. When another model shows this behavior, add it there.

## Try a model by hand

The tests use a fake model, so they do not show how a real one behaves:

```powershell
pnpm --dir packages/aurora-agent dev
Invoke-RestMethod http://localhost:4096/api/step -Method Post -ContentType application/json -Body '{"session_id":"test","goal":"list the files in this directory","agent_type":"terminal","mode":"build"}'
```

The answer should have the status `requires_approval` and a `shell_terminal` call.
