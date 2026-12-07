# Adding an image provider

The Hub draws its [AI pictures](/guide/ai-images) through a small interface, so another service can be added without touching the rest, and a new provider can come as a separate pull request. Gemini, OpenAI and other OpenAI-compatible services share one implementation (`openaiLike`), and ComfyUI has its own.

## What a provider does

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

## Write it

1. Write the provider in `providers.ts` and add it to the `imageProviders` list. Settings, the connection test and the generation pick it up from there.
2. Add the labels and hints of any new field to every language in `apps/web/src/i18n` (see [Code style and translations](/development/#code-style-and-translations)).

Keep the API key out of logs and error messages.

## Develop and test

Set up the Hub as in [Run it locally](/development/#run-it-locally).

**Automated tests.** Add tests with a stubbed `fetch` that check the request your provider sends (address, headers, prompt, size), how it reads the picture from the answer, what `test` returns, and that a refused key or an error from the service becomes a readable `AiError` (see `apps/server/test/ai.test.ts`). The tests must not call the real service. Run them with:

```bash
npm test -w apps/server -- ai.test
```

**Against the real service.** This is required: only a service that was tried for real is added. Start the Hub with `npm run dev:server` and `npm run dev:web`, open `http://localhost:5173`, and with a real key:

1. Under **Settings > Photo sources**, in the **AI images** block, choose your service, fill in its fields and press **Test connection**. It should say what answered and, if your provider lists models, offer them.
2. Save, create an AI collection in **Collections** (**New collection > AI images**), and use **Generate now**. Check that the picture has the shape of the collection's screen type and orientation; try a portrait and a landscape one.
3. Try a wrong key and an unreachable address, and check that the error on the collection says what went wrong.

## Send it

Open a pull request as described in [Send a pull request](/development/#send-a-pull-request), with a `feat(ai): …` commit. In the description, link the service's API documentation, say which models you tried and confirm you tested it against the real service with a real key. A generated picture in the description helps the review.
