export function NexShelfLogo({ className = 'h-8 w-8' }: { className?: string }) {
  return (
    <img
      src="/nexshelf-mark.webp"
      alt=""
      aria-hidden="true"
      draggable={false}
      className={`pointer-events-none object-contain ${className}`}
    />
  );
}
