/** Hosted dashboard polling: ~5 minutes, paused while the tab is hidden. */

export const HOSTED_POLL_MS = 5 * 60 * 1000;

export function startVisiblePoll(
  fn: () => void,
  intervalMs = HOSTED_POLL_MS,
): () => void {
  const tick = () => {
    if (typeof document !== 'undefined' && document.hidden) return;
    fn();
  };

  const intervalId = setInterval(tick, intervalMs);
  const onVisibility = () => {
    if (typeof document !== 'undefined' && !document.hidden) fn();
  };

  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', onVisibility);
  }

  return () => {
    clearInterval(intervalId);
    if (typeof document !== 'undefined') {
      document.removeEventListener('visibilitychange', onVisibility);
    }
  };
}
