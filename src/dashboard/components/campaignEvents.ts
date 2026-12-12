// The sidebar reloads its list when a screen creates a campaign (they don't share state otherwise).
const CAMPAIGNS_CHANGED = "liftlab:campaigns-changed";

export function announceCampaignsChanged(): void {
  window.dispatchEvent(new Event(CAMPAIGNS_CHANGED));
}

export function onCampaignsChanged(listener: () => void): () => void {
  window.addEventListener(CAMPAIGNS_CHANGED, listener);
  return () => window.removeEventListener(CAMPAIGNS_CHANGED, listener);
}

// The sidebar's chat list reloads when the chat panel saves a question (a new chat or a new turn).
const CHATS_CHANGED = "liftlab:chats-changed";

export function announceChatsChanged(): void {
  window.dispatchEvent(new Event(CHATS_CHANGED));
}

export function onChatsChanged(listener: () => void): () => void {
  window.addEventListener(CHATS_CHANGED, listener);
  return () => window.removeEventListener(CHATS_CHANGED, listener);
}
