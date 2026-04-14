export default function Spinner({ size = 24 }: { size?: number }) {
  return (
    <div
      className="inline-block rounded-full border-2 border-fg/10 border-t-violet-400 animate-spin"
      style={{ width: size, height: size }}
      role="status"
      aria-label="loading"
    />
  );
}
