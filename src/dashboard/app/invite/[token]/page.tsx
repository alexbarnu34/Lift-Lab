import { TIKTOK_FIELDS_WE_READ } from "@/lib/contracts";

// TODO(Job1): style. TODO(Job2): load InviteInfo from /api/invite/[token] (campaign, song, label name).
export default async function InvitePage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  return (
    <main>
      <h1>You are invited to a campaign</h1>
      <p>Log in with TikTok to join. We read only these fields (scope video.list):</p>
      <ul>
        {TIKTOK_FIELDS_WE_READ.map((field) => <li key={field}>{field}</li>)}
      </ul>
      <a href={`/api/tiktok/login?token=${encodeURIComponent(token)}`}>Login with TikTok</a>
    </main>
  );
}
