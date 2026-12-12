// The sidebar reloads its list when a screen creates a campaign (they don't share state otherwise).
const CAMPAIGNS_CHANGED = "liftlab:campaigns-changed";

export function announceCampaignsChanged(): void {
  window.dispatchEvent(new Event(CAMPAIGNS_CHANGED));
}

export function onCampaignsChanged(listener: () => void): () => void {
  window.addEventListener(CAMPAIGNS_CHANGED, listener);
  return () => window.removeEventListener(CAMPAIGNS_CHANGED, listener);
}
