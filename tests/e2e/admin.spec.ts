import { expect, test } from '@playwright/test';
import { PASSWORD, USERS, db, signIn, songId } from './helpers';

test('only admins reach Admin, and members only edit their own songs', async ({ page }) => {
  await signIn(page, USERS.marcus);
  await page.goto('/profile');
  await expect(page.getByRole('link', { name: /Admin/ })).toHaveCount(0);
  await page.goto('/admin');
  await expect(page).toHaveURL(/\/$/);
  const id = await songId('Grace Upon Grace');
  await page.goto(`/songs/${id}/edit`);
  await expect(page).toHaveURL(new RegExp(`/songs/${id}$`));
  await expect(page.getByRole('link', { name: /Edit/ })).toHaveCount(0);
});

test('add a member → they sign in with the temporary password, must choose their own, then get in', async ({ page, browser }, info) => {
  const email = `new.${info.project.name}@example.test`;
  await signIn(page, USERS.paul);
  await page.goto('/profile');
  await page.getByRole('link', { name: /Admin/ }).click();
  await page.getByRole('button', { name: 'Add member' }).click();
  const form = page.getByRole('form', { name: 'Add member' });
  await form.getByRole('button', { name: 'Create account' }).click();
  await expect(form.locator('.error-box')).toContainText('first and last name');
  await form.getByLabel('First name').fill('Nia');
  await form.getByLabel('Last name').fill('Newcomer');
  await form.getByLabel('Email').fill(USERS.marcus.toUpperCase());
  await form.getByRole('button', { name: 'Create account' }).click();
  await expect(form.locator('.error-box')).toContainText('already has an account');
  await form.getByLabel('Email').fill(email);
  await form.getByRole('button', { name: 'Create account' }).click();
  const temp = (await page.getByTestId('temp-password').locator('code').textContent())!;
  const row = page.getByTestId('member').filter({ hasText: email });
  await expect(row).toContainText("Hasn't set a password yet");
  await page.reload();
  await expect(page.getByTestId('temp-password')).toHaveCount(0);

  const theirs = await browser.newContext({ ...info.project.use });
  const p2 = await theirs.newPage();
  await p2.goto('/sign-in');
  await p2.getByLabel('Email').fill(email);
  await p2.getByLabel('Password').fill(temp);
  await p2.getByRole('button', { name: 'Sign in' }).click();
  await expect(p2).toHaveURL(/\/welcome/);
  await p2.goto('/songs'); // can't skip it
  await expect(p2).toHaveURL(/\/welcome/);
  await p2.getByLabel('Temporary password').fill('wrong-one-123');
  await p2.getByLabel('New password', { exact: true }).fill('my-own-password');
  await p2.getByLabel('Confirm new password').fill('my-own-password');
  await p2.getByRole('button', { name: 'Save and continue' }).click();
  await expect(p2.locator('.error-box')).toBeVisible();
  await p2.getByLabel('Temporary password').fill(temp);
  await p2.getByLabel('New password', { exact: true }).fill('my-own-password');
  await p2.getByLabel('Confirm new password').fill('my-own-password');
  await p2.getByRole('button', { name: 'Save and continue' }).click();
  await expect(p2.getByText(/Good (morning|afternoon|evening), Nia/)).toBeVisible();
  await p2.goto('/profile');
  await expect(p2.getByText("You haven't shared a song yet.")).toBeVisible();

  // turning the account off ends their access at once, even mid-session
  await page.reload();
  await row.getByRole('button', { name: 'Turn off Nia Newcomer' }).click();
  await row.getByRole('button', { name: 'Turn off', exact: true }).click();
  await expect(row).toContainText('Off');
  await p2.goto('/songs');
  await expect(p2).toHaveURL(/\/sign-in/);
  await row.getByRole('button', { name: 'Turn on Nia Newcomer' }).click();
  await expect(row.getByRole('button', { name: 'Turn off Nia Newcomer' })).toBeVisible();
  await p2.goto('/songs');
  await expect(p2.getByRole('heading', { name: 'Songs' })).toBeVisible();

  // reset gives a new one-time password and the old one stops working
  await row.getByRole('button', { name: 'Reset password for Nia Newcomer' }).click();
  await row.getByRole('button', { name: 'Reset', exact: true }).click();
  await expect(page.getByTestId('temp-password')).toBeVisible();
  await p2.context().clearCookies();
  await p2.goto('/sign-in');
  await p2.getByLabel('Email').fill(email);
  await p2.getByLabel('Password').fill('my-own-password');
  await p2.getByRole('button', { name: 'Sign in' }).click();
  await expect(p2.locator('.error-box')).toContainText("don't match");
  await theirs.close();
  await db('delete from members where email = $1', [email]);
  await db('delete from neon_auth."user" where email = $1', [email]);
});

test('edit a member; an admin cannot demote or turn off themselves', async ({ page }) => {
  await signIn(page, USERS.paul);
  await page.goto('/admin');
  await page.getByRole('button', { name: 'Edit Hannah Okafor' }).click();
  const form = page.getByRole('form', { name: 'Edit Hannah Okafor' });
  await form.getByLabel('First name').fill('Hana');
  await form.getByText('Can manage members', { exact: false }).click();
  await form.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByTestId('member').filter({ hasText: 'Hana Okafor' })).toContainText('Admin');
  await db(`update members set first_name = 'Hannah', role = 'member' where first_name = 'Hana'`);
  const me = page.getByTestId('member').filter({ hasText: '· you' });
  await expect(me.getByRole('button', { name: /Turn off|Reset/ })).toHaveCount(0);
  await me.getByRole('button', { name: 'Edit Paul Zimmerman' }).click();
  await expect(page.getByRole('form', { name: 'Edit Paul Zimmerman' }).getByRole('checkbox')).toHaveCount(0);
});

test('moderation: an admin deletes an anonymous comment; members delete only their own', async ({ page }) => {
  const id = await songId('Morning Mercies');
  await db(`insert into comments (version_id, author_id, body) select id, null, 'Please remove me' from song_versions where song_id = $1`, [id]);
  await signIn(page, USERS.marcus);
  await page.goto(`/songs/${id}`);
  await expect(page.getByTestId('comment').filter({ hasText: 'Please remove me' }).getByRole('button', { name: /Delete/ })).toHaveCount(0);
  await page.getByPlaceholder('Write your feedback').fill('My passing thought');
  await page.getByRole('button', { name: 'Post feedback' }).click();
  const mine = page.getByTestId('comment').filter({ hasText: 'My passing thought' });
  await mine.getByRole('button', { name: /Delete/ }).click();
  await mine.getByRole('button', { name: 'Delete', exact: true }).last().click();
  await expect(mine).toHaveCount(0);

  await page.context().clearCookies();
  await signIn(page, USERS.paul);
  await page.goto('/admin');
  await expect(page.getByRole('progressbar', { name: 'Storage used' })).toBeVisible();
  const c = page.getByTestId('admin-comment').filter({ hasText: 'Please remove me' });
  await expect(c).toContainText('Anonymous');
  await c.getByRole('button', { name: 'Delete comment' }).click();
  await c.getByRole('button', { name: 'Delete', exact: true }).click();
  await expect(c).toHaveCount(0);
  expect(await db(`select 1 from comments where body = 'Please remove me'`)).toEqual([]);
});

test('a member changes their own password from Profile', async ({ page }) => {
  await signIn(page, USERS.rachel);
  await page.goto('/profile');
  await expect(page.getByTestId('song-row').first()).toBeVisible();
  const fill = async (cur: string, next: string, again = next) => {
    await page.getByLabel('Current password').fill(cur);
    await page.getByLabel('New password', { exact: true }).fill(next);
    await page.getByLabel('Confirm new password').fill(again);
    await page.getByRole('button', { name: 'Change password' }).click();
  };
  await fill('wrong', 'a-better-password');
  await expect(page.locator('.error-box')).toBeVisible();
  await fill(PASSWORD, 'a-better-password', 'different-password');
  await expect(page.locator('.error-box')).toContainText(/match/);
  await fill(PASSWORD, 'a-better-password');
  await expect(page.locator('.ok-box')).toBeVisible();
  await page.context().clearCookies();
  await signIn(page, USERS.rachel, 'a-better-password');
  const { hashPassword } = await import('better-auth/crypto');
  await db(`update neon_auth.account a set password = $1 from neon_auth."user" u where a."userId" = u.id and u.email = $2`, [await hashPassword(PASSWORD), USERS.rachel]);
});
