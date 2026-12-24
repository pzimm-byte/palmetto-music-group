import { notFound, redirect } from 'next/navigation';
import { requireMember } from '@/lib/auth/session';
import { songDetail } from '@/lib/data/queries';
import { EditSongForm } from '@/components/song/EditSongForm';

export const metadata = { title: 'Edit song' };

export default async function EditSongPage({ params }: { params: Promise<{ id: string }> }) {
  const me = await requireMember();
  const song = await songDetail((await params).id);
  if (!song) notFound();
  if (song.writer_id !== me.id && me.role !== 'admin') redirect(`/songs/${song.id}`);
  return (
    <EditSongForm
      song={{
        id: song.id, title: song.title, key: song.key ?? '', tempo: song.tempo, lyrics: song.lyrics, focus: song.feedback_focus, status: song.status,
        chart: song.chord_chart_name, writer: song.writer_id === me.id ? null : `${song.writer_first} ${song.writer_last}`,
      }}
    />
  );
}
