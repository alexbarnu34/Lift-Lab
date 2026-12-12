import type {
  CampaignDashboard,
  CampaignGeoLiftView,
  CampaignListItem,
  CatalogSongItem,
  ChatRequest,
  ChatResponse,
  CreateCampaignRequest,
  CreateCampaignResponse,
  VerdictKind,
  VerdictView,
} from "@/lib/contracts";

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  if (!response.ok) throw new Error(`${init?.method ?? "GET"} ${url} failed: ${response.status}`);
  return (await response.json()) as T;
}

function postJson<T>(url: string, body: unknown): Promise<T> {
  return requestJson<T>(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export const getCampaigns = () => requestJson<CampaignListItem[]>("/api/campaigns");
export const getDashboard = (id: string) => requestJson<CampaignDashboard>(`/api/campaigns/${id}/dashboard`);
export const getVerdict = (id: string, kind: VerdictKind) =>
  requestJson<VerdictView>(`/api/campaigns/${id}/verdict?kind=${kind}`);
export const getGeoLift = (id: string) =>
  requestJson<CampaignGeoLiftView>(`/api/campaigns/${id}/geolift`);
export const getCatalogSongs = (q?: string) =>
  requestJson<CatalogSongItem[]>(q ? `/api/songs?q=${encodeURIComponent(q)}` : "/api/songs");
export const createCampaign = (body: CreateCampaignRequest) =>
  postJson<CreateCampaignResponse>("/api/campaigns", body);
export const sendChat = (body: ChatRequest) => postJson<ChatResponse>("/api/chat", body);
