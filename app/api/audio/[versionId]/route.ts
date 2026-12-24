import { one } from '@/lib/db';
import { currentMember } from '@/lib/auth/session';
import { isUuid } from '@/lib/data/queries';
import { downloadUrl } from '@/lib/storage';

/** Members only: hands the player a fresh short-lived link to the recording. */
export async function GET(_req: Request, ctx: { params: Promise<{ versionId: string }> }) {
  if (!(await currentMember())) return new Response('Sign in first', { status: 401 });
  const { versionId } = await ctx.params;
  const v = isUuid(versionId) ? await one<{ audio_key: string | null }>('select audio_key from song_versions where id = $1', [versionId]) : null;
  if (!v?.audio_key) return new Response('Not found', { status: 404 });
  return new Response(null, { status: 302, headers: { location: await downloadUrl(v.audio_key), 'cache-control': 'private, no-store' } });
}
