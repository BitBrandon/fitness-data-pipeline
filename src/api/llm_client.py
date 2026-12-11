"""AI chat client — uses Groq (free tier, fast).

The model comes from GROQ_MODEL in .env: Groq retires models (llama-3.3-70b-versatile
disappeared in 2026), so it must be changeable without touching code.
"""
import os
from openai import OpenAI

_client: OpenAI | None = None

def _get_client() -> OpenAI:
    global _client
    if _client is None:
        key = os.getenv("GROQ_API_KEY", "")
        if not key:
            raise ValueError("GROQ_API_KEY not set in environment")
        _client = OpenAI(api_key=key, base_url="https://api.groq.com/openai/v1")
    return _client

DEFAULT_MODEL = "openai/gpt-oss-120b"


def chat(system: str, user: str, model: str | None = None, max_tokens: int = 2000) -> str:
    client = _get_client()
    response = client.chat.completions.create(
        model=model or os.getenv("GROQ_MODEL", DEFAULT_MODEL),
        messages=[
            {"role": "system", "content": system},
            {"role": "user",   "content": user},
        ],
        # gpt-oss reasons before answering: leave room for it, keep the reasoning short
        max_tokens=max_tokens,
        reasoning_effort="low",
    )
    return (response.choices[0].message.content or "").strip()
