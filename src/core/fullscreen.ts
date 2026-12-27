/**
 * Fullscreen with a landscape lock where the browser allows one (Android Chrome).
 * iOS Safari and desktop browsers ignore the lock; nothing throws.
 */
export async function toggleFullscreen(): Promise<boolean> {
  try {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
      return false;
    }
    await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
    try {
      await (screen.orientation as ScreenOrientation & { lock?: (orientation: string) => Promise<void> }).lock?.('landscape');
    } catch {
      // Orientation lock is optional.
    }
    return true;
  } catch {
    return false;
  }
}
