# Adding an image provider

The Hub draws its [AI pictures](/guide/ai-images) through a small interface, so another service can be added without touching the rest, and a new provider can come as a separate pull request. Gemini, OpenAI and other OpenAI-compatible services share one implementation (`openaiLike`), and ComfyUI has its own.

A provider is an object (`ImageProvider`, in `apps/server/src/lib/ai/providers.ts`) with:

| Field | Meaning |
| --- | --- |
| `id`, `label`, `labelKey` | A stable name that is saved in the settings, and the name shown in Settings: `label` as it is (a brand name), or `labelKey` to translate it. |
| `fields` | The settings it needs (`url`, `apiKey`, `username`, `model`, `size` or `workflow`), each with a type (`text`, `password` or `textarea`), a label, a hint and a placeholder. `advanced: true` puts a field under *Advanced options*. Settings draws exactly these fields. |
| `defaultModel` | Optional. Put in the model field when the service is chosen, and used when it is left empty. |
| `listsModels` | Optional. Set it when `test` returns the models, so Settings offers them as a list. |
| `configured(cfg)` | Whether enough is filled in to try a generation. |
| `generate(cfg, prompt, opts, timeout)` | Draw one picture and return its bytes. Throw an `AiError` with a readable message on failure. |
| `test(cfg)` | Check the address and key without generating anything. Return `{ server }`, a short description of what answered, and `models`, the image models, when the service can list them. |

A hosted service that speaks the OpenAI images API only needs a few lines with `openaiLike`: its id and name, its fixed address, a default model and a test that tells its image models apart.

To add one:

1. Write the provider in `providers.ts` and add it to the `imageProviders` list. Settings, the connection test and the generation pick it up from there.
2. Add the labels and hints of any new field to every language in `apps/web/src/i18n`.
3. Add tests with a stubbed `fetch` (see `apps/server/test/ai.test.ts`); the tests must not call the real service.
4. **Test it against the real service** with a real key before you open the pull request, and say in the description that you did. Only add a service that was tried for real.
