// TODO(Job1): style.
export function TimeBar({ ratio }: { ratio: number }) {
  const percent = Math.round(ratio * 100);
  return (
    <div>
      <progress value={percent} max={100} /> {percent}% of the campaign time has passed
    </div>
  );
}
