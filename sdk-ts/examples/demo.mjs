import { EvalForge } from '../dist/index.js';

const ef = new EvalForge({
  apiKey: process.env.EVALFORGE_API_KEY,
  baseUrl: 'http://localhost:3000',
  onError: (e) => console.error('[evalforge]', e.message),
});

// A fake LLM, so you don't need a real provider key.
async function fakeLLM(prompt) {
  await new Promise((r) => setTimeout(r, 200 + Math.random() * 600));
  if (Math.random() < 0.15) throw new Error('rate limit');
  return { text: `Echo: ${prompt}`, usage: { prompt: prompt.length, completion: 20 } };
}

for (let i = 0; i < 10; i++) {
  try {
    await ef.trace('chat', () => fakeLLM(`question ${i}`), {
      model: 'demo-model',
      provider: 'fake',
      input: `question ${i}`,
      extract: (r) => ({
        output: r.text,
        promptTokens: r.usage.prompt,
        completionTokens: r.usage.completion,
        costUsd: 0.0002,
      }),
    });
  } catch {
    // the app handles its own errors; the SDK already recorded this one
  }
}

await ef.shutdown(); // flush the last events before exiting
console.log('done');