import os
import random
import time

from evalforge import EvalForge

ef = EvalForge(
    api_key=os.environ["EVALFORGE_API_KEY"],
    base_url="http://localhost:3000",
    on_error=lambda e: print("[evalforge]", e),
)


# A fake LLM, so you don't need a real provider key.
def fake_llm(prompt: str) -> dict:
    time.sleep(0.2 + random.random() * 0.6)
    if random.random() < 0.15:
        raise RuntimeError("rate limit")
    return {"text": f"Echo: {prompt}", "usage": {"prompt": len(prompt), "completion": 20}}


for i in range(10):
    try:
        ef.trace(
            "chat",
            lambda: fake_llm(f"question {i}"),
            model="demo-model-py",
            provider="fake",
            input=f"question {i}",
            extract=lambda r: {
                "output": r["text"],
                "prompt_tokens": r["usage"]["prompt"],
                "completion_tokens": r["usage"]["completion"],
                "cost_usd": 0.0002,
            },
        )
    except RuntimeError:
        pass  # the app handles its own errors; the SDK already recorded this one

ef.shutdown()  # flush the last events before exiting
print("done")