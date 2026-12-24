import { one } from '@/lib/db';
import { currentMember } from '@/lib/auth/session';
import { isUuid } from '@/lib/data/queries';
import { downloadUrl } from '@/lib/storage';

export async function GET(_req: Request, ctx: { params: Promise<{ songId: string }> }) {
  if (!(await currentMember())) return new Response('Sign in first', { status: 401 });
  const { songId } = await ctx.params;
  const s = isUuid(songId)
    ? await one<{ chord_chart_key: string | null; chord_chart_name: string | null }>('select chord_chart_key, chord_chart_name from songs where id = $1', [songId])
    : null;
  if (!s?.chord_chart_key) return new Response('Not found', { status: 404 });
  return new Response(null, {
    status: 302,
    headers: { location: await downloadUrl(s.chord_chart_key, s.chord_chart_name ?? 'chord-chart.pdf'), 'cache-control': 'private, no-store' },
  });
}
