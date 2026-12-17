from datetime import datetime, timedelta
from sqlalchemy.orm import Session

from ..models import Campaign, ContentItem


def _format_display_date(dt: datetime) -> str:
    return dt.strftime("%b %-d, %Y") if hasattr(dt, "strftime") else ""


def _format_display_datetime(dt: datetime) -> str:
    return dt.strftime("%b %-d, %Y at %-I:%M %p")


def seed_initial_data(db: Session) -> None:
    """Seeds sample campaigns and content items across all workflow statuses if DB is empty."""
    has_campaigns = db.query(Campaign.campaign_id).first() is not None
    if has_campaigns:
        return

    now = datetime.now()
    slot1_dt = (now + timedelta(days=2)).replace(hour=10, minute=0, second=0, microsecond=0)
    slot2_dt = (now + timedelta(days=4)).replace(hour=14, minute=30, second=0, microsecond=0)
    slot1 = slot1_dt.strftime("%Y-%m-%dT%H:%M")
    slot2 = slot2_dt.strftime("%Y-%m-%dT%H:%M")

    campaigns = [
        Campaign(
            campaign_id="cmp-seed-01",
            campaign_name="Q1 Platform Release",
            product_name="MarketFlow Studio 2.0",
            product_description=(
                "Unified campaign planning, multi-channel drafting, and automated approval routing for lean marketing teams."
            ),
            target_audience="B2B SaaS marketing leads and content strategists",
            objective="Product Launch",
            key_messages="Cut campaign turnaround time in half\nKeep brand voice consistent across every channel",
            tone="Professional",
            channels=["LinkedIn", "Instagram", "Internal Announcement"],
            additional_instructions="Highlight faster team approvals.",
            sheet_synced=True,
            last_synced_at="2026-12-10T09:00:00+00:00",
        ),
        Campaign(
            campaign_id="cmp-seed-02",
            campaign_name="Winter Demand Gen",
            product_name="Workflow Playbooks",
            product_description=(
                "Ready-to-use templates that help growth teams ship high-converting social and newsletter campaigns."
            ),
            target_audience="Growth marketers and demand generation managers",
            objective="Lead Generation",
            key_messages="Proven campaign templates\nLaunch in minutes instead of days",
            tone="Persuasive",
            channels=["LinkedIn", "Instagram"],
            additional_instructions="",
            sheet_synced=True,
            last_synced_at="2026-12-12T14:30:00+00:00",
        ),
        Campaign(
            campaign_id="cmp-seed-03",
            campaign_name="Customer Summit 2026",
            product_name="MarketFlow Live Summit",
            product_description=(
                "Annual virtual gathering featuring live campaign tear-downs, benchmark reports, and product roadmap previews."
            ),
            target_audience="Existing customers and community members",
            objective="Event Promotion",
            key_messages="Live sessions with marketing leaders\nEarly-bird seat reservation open now",
            tone="Friendly",
            channels=["LinkedIn", "Internal Announcement"],
            additional_instructions="Include clear registration reminder.",
            sheet_synced=True,
            last_synced_at="2026-12-13T11:15:00+00:00",
        ),
        Campaign(
            campaign_id="cmp-seed-04",
            campaign_name="Brand Refresh 2026",
            product_name="MarketFlow Design System",
            product_description=(
                "Refreshed visual identity, accessible color tokens, and cohesive creative guidelines across all touchpoints."
            ),
            target_audience="Design-forward product and brand teams",
            objective="Brand Awareness",
            key_messages="Modern indigo-violet visual language\nBuilt for clarity and speed",
            tone="Creative",
            channels=["Instagram", "LinkedIn"],
            additional_instructions="",
            sheet_synced=True,
            last_synced_at="2026-12-14T16:45:00+00:00",
        ),
    ]

    contents = [
        ContentItem(
            content_id="cnt-seed-01",
            campaign_id="cmp-seed-01",
            title="Q1 Platform Release — LinkedIn",
            campaign_name="Q1 Platform Release",
            platform="LinkedIn",
            date="Dec 10, 2026",
            submitted_at="Dec 9, 2026",
            scheduled_at=None,
            status="Published",
            text=(
                "Introducing a smarter way forward: MarketFlow Studio 2.0.\n\n"
                "Built for B2B SaaS marketing leads who want unified campaign planning and faster team approvals across every channel.\n\n"
                "#MarketFlow #ProductLaunch"
            ),
            generated_text=(
                "Introducing a smarter way forward: MarketFlow Studio 2.0.\n\n"
                "Built for B2B SaaS marketing leads who want unified campaign planning and faster team approvals across every channel.\n\n"
                "#MarketFlow #ProductLaunch"
            ),
            variation_index=0,
            is_edited=False,
            reviewer_comments=[
                {
                    "id": "cmt-seed-1",
                    "author": "Alex Rivera",
                    "action": "Approved",
                    "text": "Strong opening hook and clear value prop.",
                    "createdAt": "Dec 9, 2026 at 4:15 PM",
                }
            ],
            activity_history=[
                {
                    "id": "act-seed-1",
                    "actor": "Maya Lin",
                    "action": "Submitted for approval",
                    "note": "",
                    "createdAt": "Dec 9, 2026 at 2:00 PM",
                },
                {
                    "id": "act-seed-2",
                    "actor": "Alex Rivera",
                    "action": "Approved",
                    "note": "Strong opening hook and clear value prop.",
                    "createdAt": "Dec 9, 2026 at 4:15 PM",
                },
                {
                    "id": "act-seed-3",
                    "actor": "Maya Lin",
                    "action": "Published",
                    "note": "Live on LinkedIn",
                    "createdAt": "Dec 10, 2026 at 9:00 AM",
                },
            ],
        ),
        ContentItem(
            content_id="cnt-seed-02",
            campaign_id="cmp-seed-02",
            title="Winter Demand Gen — LinkedIn",
            campaign_name="Winter Demand Gen",
            platform="LinkedIn",
            date=_format_display_date(slot1_dt),
            submitted_at="Dec 11, 2026",
            scheduled_at=slot1,
            status="Scheduled",
            text=(
                "Still losing hours to manual workflows? Workflow Playbooks gives growth marketers ready-to-use templates to launch campaigns in minutes.\n\n"
                "#GrowthMarketing #DemandGen"
            ),
            generated_text=(
                "Still losing hours to manual workflows? Workflow Playbooks gives growth marketers ready-to-use templates to launch campaigns in minutes.\n\n"
                "#GrowthMarketing #DemandGen"
            ),
            variation_index=0,
            is_edited=False,
            reviewer_comments=[
                {
                    "id": "cmt-seed-2",
                    "author": "Alex Rivera",
                    "action": "Approved",
                    "text": "Ready for LinkedIn scheduling.",
                    "createdAt": "Dec 12, 2026 at 11:00 AM",
                }
            ],
            activity_history=[
                {
                    "id": "act-seed-4",
                    "actor": "Maya Lin",
                    "action": "Submitted for approval",
                    "note": "",
                    "createdAt": "Dec 11, 2026 at 3:10 PM",
                },
                {
                    "id": "act-seed-5",
                    "actor": "Alex Rivera",
                    "action": "Approved",
                    "note": "Ready for LinkedIn scheduling.",
                    "createdAt": "Dec 12, 2026 at 11:00 AM",
                },
                {
                    "id": "act-seed-6",
                    "actor": "Maya Lin",
                    "action": "Scheduled",
                    "note": f"Scheduled for {_format_display_datetime(slot1_dt)}",
                    "createdAt": "Dec 12, 2026 at 2:30 PM",
                },
            ],
        ),
        ContentItem(
            content_id="cnt-seed-03",
            campaign_id="cmp-seed-03",
            title="Customer Summit 2026 — Internal Announcement",
            campaign_name="Customer Summit 2026",
            platform="Internal Announcement",
            date="Dec 13, 2026",
            submitted_at="Dec 13, 2026",
            scheduled_at=None,
            status="Approved",
            text=(
                "Announcement: Customer Summit 2026 — MarketFlow Live Summit\n\n"
                "Hey team! Early-bird registration opens this week. Please share the invite link with key customer accounts."
            ),
            generated_text=(
                "Announcement: Customer Summit 2026 — MarketFlow Live Summit\n\n"
                "Hey team! Early-bird registration opens this week. Please share the invite link with key customer accounts."
            ),
            variation_index=0,
            is_edited=False,
            reviewer_comments=[
                {
                    "id": "cmt-seed-3",
                    "author": "Jordan Lee",
                    "action": "Approved",
                    "text": "Approved — please pick a launch morning slot on the calendar.",
                    "createdAt": "Dec 13, 2026 at 11:15 AM",
                }
            ],
            activity_history=[
                {
                    "id": "act-seed-7",
                    "actor": "Maya Lin",
                    "action": "Submitted for approval",
                    "note": "",
                    "createdAt": "Dec 13, 2026 at 9:40 AM",
                },
                {
                    "id": "act-seed-8",
                    "actor": "Jordan Lee",
                    "action": "Approved",
                    "note": "Approved — please pick a launch morning slot on the calendar.",
                    "createdAt": "Dec 13, 2026 at 11:15 AM",
                },
            ],
        ),
        ContentItem(
            content_id="cnt-seed-04",
            campaign_id="cmp-seed-04",
            title="Brand Refresh 2026 — Instagram",
            campaign_name="Brand Refresh 2026",
            platform="Instagram",
            date="Dec 14, 2026",
            submitted_at="Dec 14, 2026",
            scheduled_at=None,
            status="Rejected",
            text=(
                "Less friction. More flow. Meet the newest chapter of our MarketFlow Design System ✨\n\n"
                "#BrandRefresh #DesignSystems"
            ),
            generated_text=(
                "Less friction. More flow. Meet the newest chapter of our MarketFlow Design System ✨\n\n"
                "#BrandRefresh #DesignSystems"
            ),
            variation_index=0,
            is_edited=False,
            reviewer_comments=[
                {
                    "id": "cmt-seed-4",
                    "author": "Alex Rivera",
                    "action": "Rejected",
                    "text": "Hold off until final visual carousel assets are signed off by Brand.",
                    "createdAt": "Dec 14, 2026 at 4:45 PM",
                }
            ],
            activity_history=[
                {
                    "id": "act-seed-9",
                    "actor": "Maya Lin",
                    "action": "Submitted for approval",
                    "note": "",
                    "createdAt": "Dec 14, 2026 at 1:15 PM",
                },
                {
                    "id": "act-seed-10",
                    "actor": "Alex Rivera",
                    "action": "Rejected",
                    "note": "Hold off until final visual carousel assets are signed off by Brand.",
                    "createdAt": "Dec 14, 2026 at 4:45 PM",
                },
            ],
        ),
        ContentItem(
            content_id="cnt-seed-05",
            campaign_id="cmp-seed-02",
            title="Winter Demand Gen — Instagram",
            campaign_name="Winter Demand Gen",
            platform="Instagram",
            date="Dec 15, 2026",
            submitted_at=None,
            scheduled_at=None,
            status="Draft",
            text=(
                "Ready to level up your daily workflow? 🚀 Workflow Playbooks helps growth teams launch high-converting campaigns in minutes.\n\n"
                "#MarketingFlow #ContentStrategy"
            ),
            generated_text=(
                "Ready to level up your daily workflow? 🚀 Workflow Playbooks helps growth teams launch high-converting campaigns in minutes.\n\n"
                "#MarketingFlow #ContentStrategy"
            ),
            variation_index=0,
            is_edited=False,
            reviewer_comments=[],
            activity_history=[
                {
                    "id": "act-seed-11",
                    "actor": "Maya Lin",
                    "action": "Created draft",
                    "note": "",
                    "createdAt": "Dec 15, 2026 at 10:20 AM",
                }
            ],
        ),
        ContentItem(
            content_id="cnt-seed-06",
            campaign_id="cmp-seed-01",
            title="Q1 Platform Release — Instagram",
            campaign_name="Q1 Platform Release",
            platform="Instagram",
            date="Dec 15, 2026",
            submitted_at="Dec 15, 2026",
            scheduled_at=None,
            status="Pending Approval",
            text=(
                "Say hello to MarketFlow Studio 2.0 ✨\n\n"
                "Unified campaign planning, multi-channel drafting, and faster approvals — built for lean marketing teams.\n\n"
                "• Cut turnaround time in half\n• Keep brand voice consistent\n\n"
                "#MarketFlow #ProductLaunch #MarketingOps"
            ),
            generated_text=(
                "Say hello to MarketFlow Studio 2.0 ✨\n\n"
                "Unified campaign planning, multi-channel drafting, and faster approvals — built for lean marketing teams.\n\n"
                "• Cut turnaround time in half\n• Keep brand voice consistent\n\n"
                "#MarketFlow #ProductLaunch #MarketingOps"
            ),
            variation_index=0,
            is_edited=False,
            reviewer_comments=[],
            activity_history=[
                {
                    "id": "act-seed-12",
                    "actor": "Maya Lin",
                    "action": "Submitted for approval",
                    "note": "Ready for Q1 social review",
                    "createdAt": "Dec 15, 2026 at 3:45 PM",
                }
            ],
        ),
        ContentItem(
            content_id="cnt-seed-07",
            campaign_id="cmp-seed-03",
            title="Customer Summit 2026 — LinkedIn",
            campaign_name="Customer Summit 2026",
            platform="LinkedIn",
            date="Dec 15, 2026",
            submitted_at="Dec 15, 2026",
            scheduled_at=None,
            status="Changes Requested",
            text=(
                "Quick story we are thrilled to share with you!\n\n"
                "MarketFlow Live Summit brings together marketing leaders for live campaign tear-downs and roadmap previews.\n\n"
                "Save your spot early and join us live!\n\n"
                "#MarketFlow #CustomerSummit"
            ),
            generated_text=(
                "Quick story we are thrilled to share with you!\n\n"
                "MarketFlow Live Summit brings together marketing leaders for live campaign tear-downs and roadmap previews.\n\n"
                "Save your spot early and join us live!\n\n"
                "#MarketFlow #CustomerSummit"
            ),
            variation_index=0,
            is_edited=False,
            reviewer_comments=[
                {
                    "id": "cmt-seed-5",
                    "author": "Jordan Lee",
                    "action": "Changes Requested",
                    "text": "Please mention the early-bird registration deadline and add 2 bullet highlights on the speaker sessions.",
                    "createdAt": "Dec 15, 2026 at 5:10 PM",
                }
            ],
            activity_history=[
                {
                    "id": "act-seed-13",
                    "actor": "Maya Lin",
                    "action": "Submitted for approval",
                    "note": "",
                    "createdAt": "Dec 15, 2026 at 1:30 PM",
                },
                {
                    "id": "act-seed-14",
                    "actor": "Jordan Lee",
                    "action": "Requested changes",
                    "note": "Please mention the early-bird registration deadline and add 2 bullet highlights on the speaker sessions.",
                    "createdAt": "Dec 15, 2026 at 5:10 PM",
                },
            ],
        ),
        ContentItem(
            content_id="cnt-seed-08",
            campaign_id="cmp-seed-01",
            title="Q1 Platform Release — Internal Announcement",
            campaign_name="Q1 Platform Release",
            platform="Internal Announcement",
            date=_format_display_date(slot2_dt),
            submitted_at="Dec 14, 2026",
            scheduled_at=slot2,
            status="Scheduled",
            text=(
                "Announcement: Q1 Platform Release — MarketFlow Studio 2.0\n\n"
                "Team update: Our Q1 rollout goes live this week. Review the customer FAQ in the launch doc before external announcements."
            ),
            generated_text=(
                "Announcement: Q1 Platform Release — MarketFlow Studio 2.0\n\n"
                "Team update: Our Q1 rollout goes live this week. Review the customer FAQ in the launch doc before external announcements."
            ),
            variation_index=0,
            is_edited=False,
            reviewer_comments=[
                {
                    "id": "cmt-seed-6",
                    "author": "Alex Rivera",
                    "action": "Approved",
                    "text": "Clear and concise for GTM teams.",
                    "createdAt": "Dec 14, 2026 at 3:00 PM",
                }
            ],
            activity_history=[
                {
                    "id": "act-seed-15",
                    "actor": "Maya Lin",
                    "action": "Submitted for approval",
                    "note": "",
                    "createdAt": "Dec 14, 2026 at 11:00 AM",
                },
                {
                    "id": "act-seed-16",
                    "actor": "Alex Rivera",
                    "action": "Approved",
                    "note": "Clear and concise for GTM teams.",
                    "createdAt": "Dec 14, 2026 at 3:00 PM",
                },
                {
                    "id": "act-seed-17",
                    "actor": "Maya Lin",
                    "action": "Scheduled",
                    "note": f"Scheduled for {_format_display_datetime(slot2_dt)}",
                    "createdAt": "Dec 14, 2026 at 4:00 PM",
                },
            ],
        ),
    ]

    db.add_all(campaigns)
    db.flush()
    db.add_all(contents)
    db.commit()
