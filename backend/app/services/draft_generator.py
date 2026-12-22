import re

from .ai_router import (
    build_user_prompt,
    generate_with_routing,
    has_configured_ai_provider,
)

TONE_OPENERS = {
    "Professional": {
        "LinkedIn": "Introducing a smarter way forward:",
        "Instagram": "Elevating how modern teams work.",
        "Internal Announcement": "Team update — exciting milestone ahead:",
        "Email": "Hi {{name}},",
    },
    "Friendly": {
        "LinkedIn": "Quick story we are thrilled to share with you!",
        "Instagram": "Say hello to something we built just for you ✨",
        "Internal Announcement": "Hey team! Great news to share today:",
        "Email": "Hi {{name}} — quick note we think you'll love!",
    },
    "Persuasive": {
        "LinkedIn": "Still losing hours to manual workflows? It is time to switch.",
        "Instagram": "Ready to level up your daily workflow? 🚀",
        "Internal Announcement": "Important rollout: here is why this release changes the game.",
        "Email": "Hi {{name}}, ready to save hours every week?",
    },
    "Informative": {
        "LinkedIn": "Here is a closer look at what is new and why it matters:",
        "Instagram": "Swipe-worthy breakdown of what just landed 👇",
        "Internal Announcement": "Key details and rollout summary for your teams:",
        "Email": "Hi {{name}}, here's a quick look at what's new:",
    },
    "Creative": {
        "LinkedIn": "What if your workflow felt less like busywork and more like momentum?",
        "Instagram": "Less friction. More flow. Meet the newest chapter ✨",
        "Internal Announcement": "Fresh off the launchpad — let us bring this to life together!",
        "Email": "Hi {{name}}, imagine a smoother way to get things done:",
    },
    "Conversational": {
        "LinkedIn": "Let us talk honestly about what slows teams down every week.",
        "Instagram": "Real talk: nobody has time for clunky tools anymore.",
        "Internal Announcement": "Quick heads-up for everyone across the company:",
        "Email": "Hey {{name}},",
    },
}

OBJECTIVE_CTAS = {
    "Brand Awareness": "Follow along as we continue shaping a simpler, faster way to work.",
    "Lead Generation": 'Comment "DEMO" or reach out to explore how this fits your team.',
    "Product Promotion": "Explore the full feature set and see what is possible today.",
    "Customer Engagement": "We would love to hear how your team tackles this — share below!",
    "Event Promotion": "Save your spot early and join us live for the full walkthrough.",
    "Product Launch": "Available starting now — take a first look and tell us what you think.",
}


def _parse_key_messages(raw: str) -> list[str]:
    if not raw or not raw.strip():
        return []
    lines = re.split(r"\n|;|•", raw)
    return [re.sub(r"^[-*\s]+", "", line).strip() for line in lines if line.strip()]


def _build_hashtag(text: str) -> str:
    cleaned = re.sub(r"[^a-zA-Z0-9\s]", "", text or "").strip()
    words = [w[0].upper() + w[1:] for w in cleaned.split()[:2] if w]
    return f"#{''.join(words)}" if words else "#Marketing"


def build_content_title(campaign_name: str, product_name: str, channel: str) -> str:
    base = (campaign_name or "").strip() or (product_name or "").strip() or "Untitled Campaign"
    return f"{base} — {channel}"


def _normalize_tones(raw: str | list[str] | None) -> list[str]:
    if isinstance(raw, list):
        return [str(t).strip() for t in raw if str(t).strip()]
    if isinstance(raw, str):
        return [t.strip() for t in raw.split(",") if t.strip()]
    return []


def _generate_template_draft(
    *,
    campaign_name: str,
    product_name: str,
    product_description: str,
    target_audience: str,
    objective: str,
    key_messages: str,
    tone: str | list[str],
    channel: str,
    additional_instructions: str = "",
    variation_index: int = 0,
) -> str:
    """Fallback deterministic template copy when no AI provider keys are configured."""
    product = (product_name or "").strip()
    campaign = (campaign_name or "").strip()
    description = (product_description or "").strip()
    audience = (target_audience or "").strip()
    instructions = (additional_instructions or "").strip()
    messages = _parse_key_messages(key_messages)

    tones = _normalize_tones(tone)
    primary_tone = tones[0] if tones else "Professional"
    tone_label = " & ".join(tones) if tones else "Professional"

    opener = TONE_OPENERS.get(primary_tone, TONE_OPENERS["Professional"]).get(
        channel, TONE_OPENERS["Professional"]["LinkedIn"]
    )
    tone = tone_label
    cta = OBJECTIVE_CTAS.get(objective, OBJECTIVE_CTAS["Brand Awareness"])
    tag = _build_hashtag(product)
    variant = variation_index % 3

    bullets = (
        "\n".join(f"• {msg}" for msg in messages)
        if messages
        else f"• Built specifically for {audience}\n• Focused on {objective.lower()} with measurable impact"
    )
    instruction_note = f"\n\nNote: {instructions}" if instructions else ""

    if channel == "LinkedIn":
        if variant == 1:
            return "\n".join(
                [
                    f"{opener} {product} ({campaign})",
                    "",
                    f"Designed for {audience}, {product} helps teams move from idea to execution without friction.",
                    "",
                    description,
                    "",
                    "What stands out:",
                    bullets,
                    "",
                    f"{cta}{instruction_note}",
                    "",
                    f"{tag} #B2BSaaS #MarketingStrategy",
                ]
            )
        if variant == 2:
            return "\n".join(
                [
                    f"For {audience} aiming to drive {objective.lower()}:",
                    "",
                    opener,
                    f"{product} brings a {tone.lower()} approach to {campaign} — {description}",
                    "",
                    "Core takeaways:",
                    bullets,
                    "",
                    f"{cta}{instruction_note}",
                    "",
                    f"{tag} #GrowthMarketing #ProductUpdate",
                ]
            )
        return "\n".join(
            [
                opener,
                "",
                f"Meet {product} — created for {audience} as part of our {campaign} initiative.",
                "",
                description,
                "",
                "Key highlights:",
                bullets,
                "",
                f"{cta}{instruction_note}",
                "",
                f"{tag} #Marketing #Innovation",
            ]
        )

    if channel == "Instagram":
        if variant == 1:
            arrows = (
                "\n".join(f"→ {msg}" for msg in messages)
                if messages
                else f"→ Made for {objective.lower()}"
            )
            return "\n".join(
                [
                    opener,
                    "",
                    f"{product} is here for {audience} 💡",
                    description,
                    "",
                    arrows,
                    "",
                    f"{cta}{instruction_note}",
                    "",
                    f"{tag} #CampaignLaunch #ModernMarketing #ContentStudio",
                ]
            )
        if variant == 2:
            return "\n".join(
                [
                    f"{campaign} spotlight ✨",
                    "",
                    f"Built for {audience}: {description}",
                    "",
                    f"Why {product}?",
                    bullets,
                    "",
                    f"{cta}{instruction_note}",
                    "",
                    f"{tag} #BrandStory #CreativeWorkflow",
                ]
            )
        return "\n".join(
            [
                opener,
                "",
                f"Introducing {product} — crafted for {audience}.",
                description,
                "",
                bullets,
                "",
                f"{cta}{instruction_note}",
                "",
                f"{tag} #MarketingFlow #DigitalGrowth",
            ]
        )

    if channel == "Email":
        return "\n".join(
            [
                f"Subject: {product} — {campaign}",
                "",
                opener,
                "",
                f"We wanted to share {product} with {audience}.",
                "",
                description,
                "",
                bullets,
                "",
                f"{cta}{instruction_note}",
                "",
                "Best,",
                "The Team",
            ]
        )

    # Internal Announcement
    if variant == 1:
        return "\n".join(
            [
                f"Subject: [{campaign}] {product} — Team Rollout & Talking Points",
                "",
                opener,
                "",
                "Overview:",
                f"We are activating {campaign} around {product} for {audience} with a focus on {objective}.",
                description,
                "",
                "Key Messages to Align On:",
                bullets,
                "",
                f"Tone Guidance: Keep external replies {tone.lower()}.{instruction_note}",
                "Next Step: Share feedback or customer questions in the campaign thread.",
            ]
        )
    if variant == 2:
        return "\n".join(
            [
                f"Internal Memo — {campaign} ({product})",
                "",
                "Hi everyone,",
                description,
                "",
                f"Who this serves: {audience}",
                f"Primary goal: {objective}",
                "",
                "Core talking points:",
                bullets,
                "",
                f"Please keep communications {tone.lower()} as we support this rollout.{instruction_note}",
            ]
        )
    return "\n".join(
        [
            f"Announcement: {campaign} — {product}",
            "",
            opener,
            "",
            "What is happening:",
            description,
            "",
            "Audience & Objective:",
            f"• Audience: {audience}",
            f"• Objective: {objective}",
            "",
            "Key Messages:",
            bullets,
            "",
            f"Recommended Tone: {tone}{instruction_note}",
        ]
    )


def generate_channel_draft_with_meta(
    *,
    campaign_name: str,
    product_name: str,
    product_description: str,
    target_audience: str,
    objective: str,
    key_messages: str,
    tone: str | list[str],
    channel: str,
    additional_instructions: str = "",
    variation_index: int = 0,
    previous_text: str | None = None,
) -> tuple[str, str, str]:
    """
    Generates channel copy using the AI routing chain (NVIDIA -> Gemini -> Mistral -> OpenAI)
    when provider keys are configured, or falls back to local templates if none exist.
    Returns (text, provider_name, model_name).
    """
    if has_configured_ai_provider():
        tones = _normalize_tones(tone)
        user_prompt = build_user_prompt(
            campaign_name=campaign_name,
            product_name=product_name,
            product_description=product_description,
            target_audience=target_audience,
            objective=objective,
            key_messages=key_messages,
            tones=tones,
            channel=channel,
            additional_instructions=additional_instructions,
            variation_index=variation_index,
            previous_text=previous_text,
        )
        return generate_with_routing(user_prompt)

    template_text = _generate_template_draft(
        campaign_name=campaign_name,
        product_name=product_name,
        product_description=product_description,
        target_audience=target_audience,
        objective=objective,
        key_messages=key_messages,
        tone=tone,
        channel=channel,
        additional_instructions=additional_instructions,
        variation_index=variation_index,
    )
    return template_text, "template", "local"


def generate_channel_draft(
    *,
    campaign_name: str,
    product_name: str,
    product_description: str,
    target_audience: str,
    objective: str,
    key_messages: str,
    tone: str | list[str],
    channel: str,
    additional_instructions: str = "",
    variation_index: int = 0,
    previous_text: str | None = None,
) -> str:
    text, _, _ = generate_channel_draft_with_meta(
        campaign_name=campaign_name,
        product_name=product_name,
        product_description=product_description,
        target_audience=target_audience,
        objective=objective,
        key_messages=key_messages,
        tone=tone,
        channel=channel,
        additional_instructions=additional_instructions,
        variation_index=variation_index,
        previous_text=previous_text,
    )
    return text
