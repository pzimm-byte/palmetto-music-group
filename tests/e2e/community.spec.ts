import { expect, test } from '@playwright/test';
import { USERS, db, expectNoHorizontalScroll, signIn, songId } from './helpers';

const LONG = 'A very long message about the second verse and how it might sit with the whole congregation on a Sunday morning. '.repeat(12) + 'x'.repeat(180);

test.describe('Announcements', () => {
  test('members read upcoming and past, like and reply, but cannot post', async ({ page }) => {
    await signIn(page, USERS.marcus);
    await page.getByRole('link', { name: /See all announcements/ }).click();
    await expect(page.getByRole('heading', { name: 'Announcements', level: 1 })).toBeVisible();
    const cards = page.getByTestId('announcement');
    await expect(cards.first()).toContainText('Writing night');
    await expect(cards.first()).toContainText('Pinned');
    await expect(page.getByRole('button', { name: 'New' })).toHaveCount(0);
    await expect(page.getByRole('button', { name: 'Edit' })).toHaveCount(0);
    await expect(page.getByRole('navigation', { name: 'Show' })).toContainText('Upcoming · 3');

    await cards.first().getByRole('button', { name: 'Thumbs up, 0' }).click();
    await expect(cards.first().getByRole('button', { name: 'Thumbs up, 1' })).toHaveAttribute('aria-pressed', 'true');
    await cards.first().getByRole('button', { name: 'Thumbs up, 1' }).click();
    await expect(cards.first().getByRole('button', { name: 'Thumbs up, 0' })).toBeVisible();

    await cards.first().getByRole('button', { name: 'Reply' }).click();
    await page.getByRole('button', { name: 'Send reply' }).click();
    await expect(page.locator('.error-box')).toContainText('Write a reply first');
    await page.getByLabel('Reply to Writing night').fill('I will be there');
    await page.getByRole('button', { name: 'Send reply' }).click();
    const reply = cards.first().getByTestId('reply').filter({ hasText: 'I will be there' });
    await expect(reply).toContainText('Marcus Bell');
    await reply.getByRole('button', { name: 'Delete reply' }).click();
    await reply.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(reply).toHaveCount(0);

    await cards.filter({ hasText: 'ready for the band' }).getByRole('link', { name: /Open song/ }).click();
    await expect(page.getByRole('heading', { name: 'Bread for the Journey' })).toBeVisible();
    await page.goto('/announcements');
    await page.getByRole('link', { name: 'Past · 1' }).click();
    await expect(cards).toHaveCount(1);
    await expect(cards).toContainText('songs from the Psalms');
  });

  test('an admin posts, pins, edits and deletes; Greenville time is kept', async ({ page }) => {
    await signIn(page, USERS.paul);
    await page.goto('/announcements');
    await page.getByRole('button', { name: 'New' }).click();
    const form = page.getByRole('form', { name: 'New announcement' });
    await form.getByRole('button', { name: 'Post announcement' }).click();
    await expect(form.locator('.error-box')).toContainText('title');
    const y = new Date().getFullYear() + 1;
    await form.getByLabel('Title').fill('Hymn sing');
    await form.getByLabel('Date and time (optional)').fill(`${y}-07-04T18:30`);
    await form.getByLabel('Message (optional)').fill('Bring a friend. Details: https://example.com/hymns.');
    await form.getByLabel('Link to a song (optional)').selectOption({ label: 'Grace Upon Grace' });
    await form.getByText('Pin to Home').click();
    await form.getByRole('button', { name: 'Post announcement' }).click();
    const card = page.getByTestId('announcement').filter({ hasText: 'Hymn sing' });
    await expect(card).toContainText(/July 4 at 6:30 PM/);
    await expect(card.getByRole('link', { name: 'https://example.com/hymns' })).toHaveAttribute('rel', /noopener/);
    const [row] = await db<{ at: Date }>("select event_at as at from announcements where title = 'Hymn sing'");
    expect(row.at.toISOString()).toBe(`${y}-07-04T22:30:00.000Z`);

    await card.getByRole('button', { name: 'Edit' }).click();
    const edit = page.getByRole('form', { name: 'Edit announcement' });
    await expect(edit.getByLabel('Date and time (optional)')).toHaveValue(`${y}-07-04T18:30`);
    await edit.getByLabel('Title').fill('Summer hymn sing');
    await edit.getByRole('button', { name: 'Save changes' }).click();
    const edited = page.getByTestId('announcement').filter({ hasText: 'Summer hymn sing' });
    await expect(edited).toContainText('6:30 PM');
    await edited.getByRole('button', { name: 'Delete', exact: true }).click();
    await edited.getByRole('button', { name: 'Keep' }).click();
    await expect(edited).toHaveCount(1);
    await edited.getByRole('button', { name: 'Delete', exact: true }).click();
    await edited.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(edited).toHaveCount(0);
  });
});

test.describe('Discuss', () => {
  test('unread counts, reading a channel, posting and deleting', async ({ page }, info) => {
    await db(`delete from channel_reads`);
    await signIn(page, USERS.rachel);
    await expect(page.getByTestId('discuss-unread')).toBeVisible();
    await page.getByRole('navigation', { name: 'Main' }).getByRole('link', { name: 'Discuss' }).click();
    const nav = page.getByRole('navigation', { name: 'Channels' });
    await expect(nav.getByRole('link')).toHaveCount(3);
    await expect(nav.getByRole('link', { name: /General/ }).getByTestId('unread')).toContainText('5');
    await nav.getByRole('link', { name: /General/ }).click();
    await expect(page.getByRole('heading', { name: 'General' })).toBeVisible();
    await expect(page.getByText('I can do Wednesday after small group.')).toBeVisible();

    await page.getByRole('button', { name: 'Send message' }).click();
    await expect(page.locator('.error-box')).toContainText('Write a message first');
    const text = `Hello from ${info.project.name}\nsecond line`;
    await page.getByLabel('Message', { exact: true }).fill(text);
    await page.getByRole('button', { name: 'Send message' }).click();
    const mine = page.getByTestId('message').filter({ hasText: `Hello from ${info.project.name}` });
    await expect(mine).toBeInViewport();
    await expect(page.getByLabel('Message', { exact: true })).toHaveValue('');
    // only my own messages can be deleted
    await expect(page.getByRole('button', { name: 'Delete message' })).toHaveCount(1);
    await mine.getByRole('button', { name: 'Delete message' }).click();
    await mine.getByRole('button', { name: 'Delete', exact: true }).click();
    await expect(mine).toHaveCount(0);

    await page.goto('/discuss');
    await expect(nav.getByRole('link', { name: /General/ }).getByTestId('unread')).toHaveCount(0);
    await expect(nav.getByRole('link', { name: /Lyrics/ }).getByTestId('unread')).toBeVisible();
  });

  test('a message from someone else shows up without reloading', async ({ page }) => {
    await signIn(page, USERS.marcus);
    await page.goto('/discuss/arranging');
    await expect(page.getByRole('heading', { name: 'Arranging' })).toBeVisible();
    await db(`insert into messages (channel_id, author_id, body) select c.id, m.id, 'Live message' from channels c, members m where c.slug = 'arranging' and m.email = $1`, [USERS.sarah]);
    await expect(page.getByTestId('message').filter({ hasText: 'Live message' })).toBeVisible({ timeout: 15_000 });
    await db(`delete from messages where body = 'Live message'`);
  });

  test('long messages wrap, long channels page, unknown channels are Not found', async ({ page }) => {
    await db(`insert into messages (channel_id, author_id, body, created_at) select c.id, m.id, 'Bulk ' || g, now() - (100 - g) * interval '1 minute' from channels c, members m, generate_series(1, 80) g where c.slug = 'arranging' and m.email = $1`, [USERS.jonathan]);
    await db(`insert into messages (channel_id, author_id, body) select c.id, m.id, $2 from channels c, members m where c.slug = 'arranging' and m.email = $1`, [USERS.jonathan, LONG]);
    await signIn(page, USERS.marcus);
    await page.goto('/discuss/arranging');
    await expect(page.getByTestId('message')).toHaveCount(50);
    await expect(page.getByTestId('message').last()).toBeInViewport();
    await expectNoHorizontalScroll(page);
    await page.getByRole('link', { name: 'Show earlier messages' }).click();
    await expect(page.getByTestId('message')).toHaveCount(82);
    await db(`delete from messages where body like 'Bulk %' or length(body) > 1000`);
    await page.goto('/discuss/nope');
    await expect(page.getByRole('heading', { name: 'Not found' })).toBeVisible();
  });
});

test.describe('Notifications', () => {
  test('a writer sees feedback on their song, unread until opened; anonymous stays anonymous', async ({ page }) => {
    await db(`update members set notifications_seen_at = now() - interval '1 minute' where email = $1`, [USERS.sarah]);
    const id = await songId('Grace Upon Grace');
    await db(`insert into comments (version_id, author_id, body) select id, null, 'Quiet encouragement' from song_versions where song_id = $1 order by version_number desc limit 1`, [id]);
    await signIn(page, USERS.sarah);
    const bell = page.getByRole('button', { name: /^Notifications/ });
    await expect(bell.locator('.unread-dot')).toBeVisible();
    await bell.click();
    const notice = page.locator('.notice-new').first();
    await expect(notice).toContainText(/Someone|Anonymous/);
    await expect(notice).toContainText('Grace Upon Grace');
    await notice.click();
    await expect(page.getByText('Quiet encouragement')).toBeVisible();
    await page.goto('/');
    await expect(bell.locator('.unread-dot')).toHaveCount(0);
    await db(`delete from comments where body = 'Quiet encouragement'`);
  });
});
