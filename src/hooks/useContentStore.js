import { useCallback, useEffect, useState } from 'react'
import { getCampaigns, getContents, STORE_UPDATED_EVENT } from '../services/contentStore'

/**
 * Subscribes to the shared localStorage content and campaign store.
 */
export function useContentStore() {
  const [contents, setContents] = useState(() => getContents())
  const [campaigns, setCampaigns] = useState(() => getCampaigns())

  const refresh = useCallback(() => {
    setContents(getContents())
    setCampaigns(getCampaigns())
  }, [])

  useEffect(() => {
    const handleUpdate = () => refresh()
    window.addEventListener(STORE_UPDATED_EVENT, handleUpdate)
    window.addEventListener('storage', handleUpdate)
    return () => {
      window.removeEventListener(STORE_UPDATED_EVENT, handleUpdate)
      window.removeEventListener('storage', handleUpdate)
    }
  }, [refresh])

  return { contents, campaigns, refresh }
}
