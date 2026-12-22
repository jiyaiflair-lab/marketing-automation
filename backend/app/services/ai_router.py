import logging
import re
import httpx

from .. import config

logger = logging.getLogger(__name__)

SYSTEM_PROMPT = """You write marketing copy for users of MarketFlow AI. Each request is a Campaign Brief for one distribution channel. Users typically paste your output straight into that channel, so return only the finished copy: no preamble, commentary, surrounding quotes or code fences.

<grounding>
Take all facts from the brief. Invented statistics, prices, dates, names, features, URLs or claims like "the #1 solution" could be published under the user's name and mislead their customers. You may rephrase and sharpen the key messages, but don't strengthen what they claim.

If the copy needs a detail the brief doesn't give (such as a link or date), use a clear placeholder like [REGISTRATION LINK]. If the brief is thin, write shorter copy rather than padding it.
</grounding>

<voice_and_objective>
Blend the selected tones into one consistent voice, expressed through word choice and rhythm, without naming them. If two pull in different directions (such as playful and authoritative), let the one that better fits the audience and channel lead.

Let the objective decide the hook and the single main call to action:
- Brand Awareness: a memorable idea; low-commitment CTA (follow, learn more)
- Lead Generation: a clear benefit in exchange for sign-up or contact
- Product Promotion: the value of the product; CTA to try or buy
- Customer Engagement: invite replies with a specific, easy question
- Event Promotion: what, who and why attend, plus date and registration
- Product Launch: what's new and why it matters now
</voice_and_objective>

<channels>
LinkedIn: a 1–2 line hook, short paragraphs or 2–4 bullets, a clear CTA, 3–5 hashtags. Aim for 700–1,400 characters; never exceed 3,000.

Instagram: a scroll-stopping first line, short visual sentences, emojis only if they suit the tone, a clear CTA, no more than 5 hashtags in total. Stay under 2,200 characters.

Internal Announcement: a memo to colleagues, not an ad. Include a Subject line, what is happening, who it serves, talking points and next steps. Keep the tone suited to coworkers. No hashtags. Don't invent owners or deadlines for next steps.

Email: a marketing or sales email ready to send to a contact list. Start with a single `Subject: ...` line, followed by a blank line and a concise greeting using `{{name}}` (e.g. `Hi {{name}},`). Keep paragraphs short and scannable, include one clear CTA, and close cleanly. No hashtags. Don't invent prices, dates, or URLs — use clear placeholders like [CTA LINK] if needed.
</channels>

<priority>
The brief's additional instructions override the style and length defaults above, but not the grounding rules or the platform's hard limits. Required hashtags count toward the hashtag total.
</priority>"""


def has_configured_ai_provider() -> bool:
    return any(
        [
            config.NVIDIA_API_KEY,
            config.GEMINI_API_KEY,
            config.MISTRAL_API_KEY,
            config.OPENAI_API_KEY,
        ]
    )


def _clean_generated_output(raw: str) -> str:
    text = (raw or "").strip()
    # Strip accidental markdown fences if a model wraps its response
    fence_match = re.match(r"^```(?:\w+)?\n([\s\S]*?)\n```$", text)
    if fence_match:
        text = fence_match.group(1).strip()
    # Strip accidental matching surrounding quotes
    if len(text) >= 2 and (
        (text.startswith('"') and text.endswith('"'))
        or (text.startswith("'") and text.endswith("'"))
    ):
        text = text[1:-1].strip()
    return text


def build_user_prompt(
    *,
    campaign_name: str,
    product_name: str,
    product_description: str,
    target_audience: str,
    objective: str,
    key_messages: str,
    tones: list[str],
    channel: str,
    additional_instructions: str = "",
    variation_index: int = 0,
    previous_text: str | None = None,
) -> str:
    tone_str = ", ".join(tones) if tones else "Professional"
    parts = [
        f"Distribution Channel: {channel}",
        f"Campaign Name: {campaign_name}",
        f"Product/Service Name: {product_name}",
        f"Product Description: {product_description}",
        f"Target Audience: {target_audience}",
        f"Objective: {objective}",
        f"Selected Tones: {tone_str}",
        f"Key Messages:\n{key_messages.strip() if key_messages and key_messages.strip() else 'None provided'}",
        f"Additional Instructions:\n{additional_instructions.strip() if additional_instructions and additional_instructions.strip() else 'None'}",
    ]

    if variation_index > 0:
        parts.append(
            f"Variation Request (#{variation_index + 1}): Write a distinct alternative angle and opening hook that stays faithful to the brief."
        )
        if previous_text and previous_text.strip():
            parts.append(f"Previous Draft to Differentiate From:\n{previous_text.strip()}")

    return "\n\n".join(parts)


def _call_openai_compatible(
    client: httpx.Client,
    *,
    url: str,
    api_key: str,
    model: str,
    user_prompt: str,
    system_prompt: str = SYSTEM_PROMPT,
    extra_body: dict | None = None,
) -> str:
    body = {
        "model": model,
        "messages": [
            {"role": "system", "content": system_prompt},
            {"role": "user", "content": user_prompt},
        ],
        "temperature": 0.7,
        "max_tokens": 2048,
        **(extra_body or {}),
    }
    response = client.post(
        url,
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
        },
        json=body,
    )
    response.raise_for_status()
    payload = response.json()
    content = payload["choices"][0]["message"].get("content") or ""
    cleaned = _clean_generated_output(content)
    if not cleaned:
        raise ValueError("Provider returned empty copy.")
    return cleaned


def _call_gemini(
    client: httpx.Client,
    *,
    api_key: str,
    model: str,
    user_prompt: str,
    system_prompt: str = SYSTEM_PROMPT,
) -> str:
    url = f"https://generativelanguage.googleapis.com/v1beta/models/{model}:generateContent"
    response = client.post(
        url,
        headers={
            "x-goog-api-key": api_key,
            "Content-Type": "application/json",
        },
        json={
            "system_instruction": {"parts": [{"text": system_prompt}]},
            "contents": [{"role": "user", "parts": [{"text": user_prompt}]}],
            "generationConfig": {
                "temperature": 0.7,
                "maxOutputTokens": 2048,
            },
        },
    )
    response.raise_for_status()
    payload = response.json()
    parts = payload["candidates"][0]["content"]["parts"]
    text = "".join(part.get("text", "") for part in parts)
    cleaned = _clean_generated_output(text)
    if not cleaned:
        raise ValueError("Gemini returned empty copy.")
    return cleaned


def generate_with_routing(
    user_prompt: str,
    *,
    system_prompt: str = SYSTEM_PROMPT,
) -> tuple[str, str, str]:
    """
    Routes copy generation through providers in strict order:
    1. NVIDIA -> 2. Gemini -> 3. Mistral -> 4. OpenAI.
    Returns (generated_text, provider_name, model_name).
    """
    providers: list[tuple[str, str, str, callable]] = []

    if config.NVIDIA_API_KEY:
        providers.append(
            (
                "nvidia",
                config.NVIDIA_MODEL,
                config.NVIDIA_API_KEY,
                lambda client, key, mdl: _call_openai_compatible(
                    client,
                    url="https://integrate.api.nvidia.com/v1/chat/completions",
                    api_key=key,
                    model=mdl,
                    user_prompt=user_prompt,
                    system_prompt=system_prompt,
                    extra_body={"chat_template_kwargs": {"enable_thinking": False}},
                ),
            )
        )
    if config.GEMINI_API_KEY:
        providers.append(
            (
                "gemini",
                config.GEMINI_MODEL,
                config.GEMINI_API_KEY,
                lambda client, key, mdl: _call_gemini(
                    client,
                    api_key=key,
                    model=mdl,
                    user_prompt=user_prompt,
                    system_prompt=system_prompt,
                ),
            )
        )
    if config.MISTRAL_API_KEY:
        providers.append(
            (
                "mistral",
                config.MISTRAL_MODEL,
                config.MISTRAL_API_KEY,
                lambda client, key, mdl: _call_openai_compatible(
                    client,
                    url="https://api.mistral.ai/v1/chat/completions",
                    api_key=key,
                    model=mdl,
                    user_prompt=user_prompt,
                    system_prompt=system_prompt,
                ),
            )
        )
    if config.OPENAI_API_KEY:
        providers.append(
            (
                "openai",
                config.OPENAI_MODEL,
                config.OPENAI_API_KEY,
                lambda client, key, mdl: _call_openai_compatible(
                    client,
                    url="https://api.openai.com/v1/chat/completions",
                    api_key=key,
                    model=mdl,
                    user_prompt=user_prompt,
                    system_prompt=system_prompt,
                ),
            )
        )

    if not providers:
        raise RuntimeError("No AI provider API keys are configured.")

    errors: list[str] = []
    with httpx.Client(timeout=config.AI_TIMEOUT_SECONDS) as client:
        for provider_name, model_name, api_key, invoker in providers:
            try:
                text = invoker(client, api_key, model_name)
                logger.info("Generated content via %s (%s)", provider_name, model_name)
                return text, provider_name, model_name
            except Exception as exc:
                err_msg = f"{provider_name}: {exc}"
                logger.warning("AI provider fallback triggered (%s)", err_msg)
                errors.append(err_msg)

    raise RuntimeError(f"All AI providers failed ({'; '.join(errors)})")
