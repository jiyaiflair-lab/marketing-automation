import { normalizeTones } from '../data/briefOptions.js'

const TONE_OPENERS = {
  Professional: {
    LinkedIn: 'Introducing a smarter way forward:',
    Instagram: 'Elevating how modern teams work.',
    'Internal Announcement': 'Team update — exciting milestone ahead:',
  },
  Friendly: {
    LinkedIn: 'Quick story we are thrilled to share with you!',
    Instagram: 'Say hello to something we built just for you ✨',
    'Internal Announcement': 'Hey team! Great news to share today:',
  },
  Persuasive: {
    LinkedIn: 'Still losing hours to manual workflows? It is time to switch.',
    Instagram: 'Ready to level up your daily workflow? 🚀',
    'Internal Announcement': 'Important rollout: here is why this release changes the game.',
  },
  Informative: {
    LinkedIn: 'Here is a closer look at what is new and why it matters:',
    Instagram: 'Swipe-worthy breakdown of what just landed 👇',
    'Internal Announcement': 'Key details and rollout summary for your teams:',
  },
  Creative: {
    LinkedIn: 'What if your workflow felt less like busywork and more like momentum?',
    Instagram: 'Less friction. More flow. Meet the newest chapter ✨',
    'Internal Announcement': 'Fresh off the launchpad — let us bring this to life together!',
  },
  Conversational: {
    LinkedIn: 'Let us talk honestly about what slows teams down every week.',
    Instagram: 'Real talk: nobody has time for clunky tools anymore.',
    'Internal Announcement': 'Quick heads-up for everyone across the company:',
  },
}

const OBJECTIVE_CTAS = {
  'Brand Awareness': 'Follow along as we continue shaping a simpler, faster way to work.',
  'Lead Generation': 'Comment "DEMO" or reach out to explore how this fits your team.',
  'Product Promotion': 'Explore the full feature set and see what is possible today.',
  'Customer Engagement': 'We would love to hear how your team tackles this — share below!',
  'Event Promotion': 'Save your spot early and join us live for the full walkthrough.',
  'Product Launch': 'Available starting now — take a first look and tell us what you think.',
}

function parseKeyMessages(raw) {
  if (!raw || !raw.trim()) return []
  return raw
    .split(/\n|;|•/)
    .map((line) => line.replace(/^[-*\s]+/, '').trim())
    .filter(Boolean)
}

function buildHashtag(text) {
  const cleaned = (text || '')
    .replace(/[^a-zA-Z0-9\s]/g, '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join('')
  return cleaned ? `#${cleaned}` : '#Marketing'
}

/**
 * Generates platform-appropriate mock content for a given channel and campaign brief.
 */
export function generateChannelDraft(brief, channel, variationIndex = 0) {
  const product = brief.productName.trim()
  const campaign = brief.campaignName.trim()
  const description = brief.productDescription.trim()
  const audience = brief.targetAudience.trim()
  const objective = brief.objective
  const tones = normalizeTones(brief.tone)
  const primaryTone = tones[0] || 'Professional'
  const tone = tones.length > 0 ? tones.join(' & ') : 'Professional'
  const instructions = brief.additionalInstructions?.trim()
  const messages = parseKeyMessages(brief.keyMessages)

  const opener = TONE_OPENERS[primaryTone]?.[channel] || TONE_OPENERS.Professional[channel]
  const cta = OBJECTIVE_CTAS[objective] || OBJECTIVE_CTAS['Brand Awareness']
  const tag = buildHashtag(product)
  const variant = variationIndex % 3

  const bullets =
    messages.length > 0
      ? messages.map((m) => `• ${m}`).join('\n')
      : `• Built specifically for ${audience}\n• Focused on ${objective.toLowerCase()} with measurable impact`

  const instructionNote = instructions ? `\n\nNote: ${instructions}` : ''

  if (channel === 'LinkedIn') {
    if (variant === 1) {
      return [
        `${opener} ${product} (${campaign})`,
        ``,
        `Designed for ${audience}, ${product} helps teams move from idea to execution without friction.`,
        ``,
        `${description}`,
        ``,
        `What stands out:`,
        bullets,
        ``,
        `${cta}${instructionNote}`,
        ``,
        `${tag} #B2BSaaS #MarketingStrategy`,
      ].join('\n')
    }
    if (variant === 2) {
      return [
        `For ${audience} aiming to drive ${objective.toLowerCase()}:`,
        ``,
        `${opener}`,
        `${product} brings a ${tone.toLowerCase()} approach to ${campaign} — ${description}`,
        ``,
        `Core takeaways:`,
        bullets,
        ``,
        `${cta}${instructionNote}`,
        ``,
        `${tag} #GrowthMarketing #ProductUpdate`,
      ].join('\n')
    }
    return [
      `${opener}`,
      ``,
      `Meet ${product} — created for ${audience} as part of our ${campaign} initiative.`,
      ``,
      `${description}`,
      ``,
      `Key highlights:`,
      bullets,
      ``,
      `${cta}${instructionNote}`,
      ``,
      `${tag} #Marketing #Innovation`,
    ].join('\n')
  }

  if (channel === 'Instagram') {
    if (variant === 1) {
      return [
        `${opener}`,
        ``,
        `${product} is here for ${audience} 💡`,
        `${description}`,
        ``,
        messages.length > 0 ? messages.map((m) => `→ ${m}`).join('\n') : `→ Made for ${objective.toLowerCase()}`,
        ``,
        `${cta}${instructionNote}`,
        ``,
        `${tag} #CampaignLaunch #ModernMarketing #ContentStudio`,
      ].join('\n')
    }
    if (variant === 2) {
      return [
        `${campaign} spotlight ✨`,
        ``,
        `Built for ${audience}: ${description}`,
        ``,
        `Why ${product}?`,
        bullets,
        ``,
        `${cta}${instructionNote}`,
        ``,
        `${tag} #BrandStory #CreativeWorkflow`,
      ].join('\n')
    }
    return [
      `${opener}`,
      ``,
      `Introducing ${product} — crafted for ${audience}.`,
      `${description}`,
      ``,
      bullets,
      ``,
      `${cta}${instructionNote}`,
      ``,
      `${tag} #MarketingFlow #DigitalGrowth`,
    ].join('\n')
  }

  // Internal Announcement
  if (variant === 1) {
    return [
      `Subject: [${campaign}] ${product} — Team Rollout & Talking Points`,
      ``,
      `${opener}`,
      ``,
      `Overview:`,
      `We are activating ${campaign} around ${product} for ${audience} with a focus on ${objective}.`,
      `${description}`,
      ``,
      `Key Messages to Align On:`,
      bullets,
      ``,
      `Tone Guidance: Keep external replies ${tone.toLowerCase()}.${instructionNote}`,
      `Next Step: Share feedback or customer questions in the campaign thread.`,
    ].join('\n')
  }
  if (variant === 2) {
    return [
      `Internal Memo — ${campaign} (${product})`,
      ``,
      `Hi everyone,`,
      `${description}`,
      ``,
      `Who this serves: ${audience}`,
      `Primary goal: ${objective}`,
      ``,
      `Core talking points:`,
      bullets,
      ``,
      `Please keep communications ${tone.toLowerCase()} as we support this rollout.${instructionNote}`,
    ].join('\n')
  }
  return [
    `Announcement: ${campaign} — ${product}`,
    ``,
    `${opener}`,
    ``,
    `What is happening:`,
    `${description}`,
    ``,
    `Audience & Objective:`,
    `• Audience: ${audience}`,
    `• Objective: ${objective}`,
    ``,
    `Key Messages:`,
    bullets,
    ``,
    `Recommended Tone: ${tone}${instructionNote}`,
  ].join('\n')
}

/**
 * Generates a concise content title for Content Library display.
 */
export function buildContentTitle(brief, channel) {
  const base = brief.campaignName?.trim() || brief.productName?.trim() || 'Untitled Campaign'
  return `${base} — ${channel}`
}
