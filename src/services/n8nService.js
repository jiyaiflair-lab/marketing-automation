import { normalizeTones } from '../data/briefOptions.js'

const DEFAULT_SUBMIT_WEBHOOK_URL = '/api/n8n/webhook-test/campaign-submit'
const REQUEST_TIMEOUT_MS = 20000

function getSubmitWebhookUrl() {
  const configured = import.meta.env.VITE_N8N_SUBMIT_CAMPAIGN_URL
  return (configured && configured.trim()) || DEFAULT_SUBMIT_WEBHOOK_URL
}

/**
 * Builds the webhook JSON payload from a Campaign Brief.
 */
export function buildCampaignWebhookPayload(brief) {
  return {
    campaign_id: brief.campaign_id || undefined,
    campaign_name: (brief.campaignName || '').trim(),
    product: (brief.productName || '').trim(),
    product_description: (brief.productDescription || '').trim(),
    target_audience: (brief.targetAudience || '').trim(),
    objective: brief.objective || '',
    key_messages: (brief.keyMessages || '').trim(),
    tone: normalizeTones(brief.tone),
    channels: Array.isArray(brief.channels) ? [...brief.channels] : [],
    additional_instructions: (brief.additionalInstructions || '').trim(),
    submitted_at: new Date().toISOString(),
  }
}

/**
 * Sends campaign brief details to the configured n8n webhook to store in Google Sheets.
 */
export async function submitCampaignToN8n(brief) {
  const url = getSubmitWebhookUrl()
  const payload = buildCampaignWebhookPayload(brief)
  const controller = new AbortController()
  const timeoutId = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS)

  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    })

    const rawText = await response.text()
    let parsedBody = null
    if (rawText) {
      try {
        parsedBody = JSON.parse(rawText)
      } catch {
        parsedBody = { message: rawText }
      }
    }

    if (!response.ok) {
      const detail =
        parsedBody?.message ||
        parsedBody?.error ||
        `Webhook returned HTTP ${response.status}`
      throw new Error(detail)
    }

    return parsedBody || { ok: true }
  } catch (error) {
    if (error?.name === 'AbortError') {
      throw new Error('Request to n8n webhook timed out. Verify n8n is running.')
    }
    if (error instanceof TypeError) {
      throw new Error('Could not reach n8n webhook. Make sure n8n is running on localhost:5678.')
    }
    throw error
  } finally {
    window.clearTimeout(timeoutId)
  }
}
