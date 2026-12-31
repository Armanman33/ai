import { Router } from 'express';
import { CONFIG } from '../config.js';
import { logger } from '../utils/logger.js';

export const trackingRouter = Router();

function safeOrigin(urlStr: string): string {
  try {
    return new URL(urlStr).origin;
  } catch {
    return '';
  }
}

/**
 * GET /api/tracking/config
 * Checks whether the independent Rahbar 2 tracking service is reachable and returns
 * the public hosted embed URL. Never fails Chikoja when Rahbar 2 is offline.
 */
trackingRouter.get('/config', async (_req, res) => {
  const publicBase = CONFIG.RAHBAR_PUBLIC_URL;
  const internalBase = CONFIG.RAHBAR_INTERNAL_URL;
  const embedUrl = `${publicBase}/embed/public`;
  const origin = safeOrigin(publicBase);

  let available = false;
  try {
    const response = await fetch(`${internalBase}/api/health`, {
      method: 'GET',
      signal: AbortSignal.timeout(2500),
      headers: { Accept: 'application/json' },
    });
    available = response.ok;
  } catch (err) {
    logger.warn('rahbar_health_unreachable', {
      reason: err instanceof Error ? err.message : 'network error',
    });
    available = false;
  }

  res.setHeader('Cache-Control', 'no-store');
  res.json({
    ok: true,
    available,
    embedUrl,
    origin,
  });
});
