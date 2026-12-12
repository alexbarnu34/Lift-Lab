import Link from "next/link";

// TODO(Job1): static showcase page.
export default function ShowcasePage() {
  return (
    <main>
      <h1>Lift Lab</h1>
      <p>See how much of your TikTok campaign spend turned into real streams, and where to put the next euro.</p>
      <Link href="/login">Label login</Link>
    </main>
  );
}
