const { Pool } = require('pg');
const { assertDisposableDatabase } = require('../support/test-database');
const { createTestSession } = require('../support/sessions');

assertDisposableDatabase();
const pool = new Pool({ connectionString: process.env.POSTGRES_URL });
const session = require('../../api/_lib/session');
const authHandler = require('../../api/auth');
const meHandler = require('../../api/me');
const invitesHandler = require('../../api/invites');
const staffHandler = require('../../api/staff');

const ownerId = 'a0000000-0000-4000-8000-000000000001';
const partnerId = 'a0000000-0000-4000-8000-000000000002';
const inviteeId = 'a0000000-0000-4000-8000-000000000003';
const outsiderId = 'a0000000-0000-4000-8000-000000000004';
const businessId = 'b0000000-0000-4000-8000-000000000001';
const otherBusinessId = 'b0000000-0000-4000-8000-000000000002';
const userIds = [ownerId, partnerId, inviteeId, outsiderId];

function fakeRes() {
  return {
    statusCode: 200,
    headers: {},
    setHeader(name, value) { this.headers[name] = value; },
    status(code) { this.statusCode = code; return this; },
    json(value) { this.body = value; return this; }
  };
}

async function call(endpoint, { cookie, method = 'GET', query = {}, body } = {}) {
  const req = { method, query, body, headers: { cookie: cookie || '', host: 'sessions.example.test' } };
  const res = fakeRes();
  await endpoint(req, res);
  return res;
}

const cookieOf = res => [].concat(res.headers['Set-Cookie'] || []).find(c => c.startsWith(`${session.COOKIE_NAME}=`));
const signedInUser = async cookie => (await call(meHandler, { cookie })).body.user;
const tick = () => new Promise(resolve => setTimeout(resolve, 50));

async function cleanFixture() {
  await pool.query('delete from business_invites where business_id = any($1::uuid[])', [[businessId, otherBusinessId]]);
  await pool.query('delete from staff where business_id = any($1::uuid[])', [[businessId, otherBusinessId]]);
  await pool.query('delete from business_members where business_id = any($1::uuid[])', [[businessId, otherBusinessId]]);
  await pool.query('delete from sessions where user_id = any($1::uuid[])', [userIds]);
  await pool.query('delete from businesses where id = any($1::uuid[])', [[businessId, otherBusinessId]]);
  await pool.query('delete from users where id = any($1::uuid[])', [userIds]);
}

beforeAll(async () => {
  await cleanFixture();
  await pool.query(
    `insert into users (id, google_sub, email, name) values
      ($1, 'sessions-owner', 'sessions-owner@example.test', 'Owner'),
      ($2, 'sessions-partner', 'sessions-partner@example.test', 'Partner'),
      ($3, 'sessions-invitee', 'sessions-invitee@example.test', 'Invitee'),
      ($4, 'sessions-outsider', 'sessions-outsider@example.test', 'Outsider')`,
    userIds
  );
  await pool.query(
    `insert into businesses (id, owner_user_id, name) values ($1, $2, 'Sessions Business'), ($3, $4, 'Other Business')`,
    [businessId, ownerId, otherBusinessId, outsiderId]
  );
  await pool.query(
    `insert into business_members (business_id, user_id, role) values
      ($1, $2, 'owner'), ($1, $3, 'partner'), ($4, $5, 'owner')`,
    [businessId, ownerId, partnerId, otherBusinessId, outsiderId]
  );
});

afterAll(async () => {
  await cleanFixture();
  await pool.end();
});

describe('server-side sessions', () => {
  it('starts a session whose cookie holds a random token, stored only as a hash', async () => {
    const req = { headers: {} };
    const res = fakeRes();
    await session.startSession(req, res, ownerId);
    const cookies = res.headers['Set-Cookie'];
    const cookie = cookieOf(res);
    expect(cookie).toMatch(/^sid=[A-Za-z0-9_-]{43}; Path=\/; HttpOnly; Secure; SameSite=Lax; Max-Age=7776000$/);
    // The pre-server-session JWT cookie is cleared at sign-in.
    expect(cookies).toContain('session=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0');

    const token = cookie.split(';')[0].split('=')[1];
    const { rows } = await pool.query('select token_hash from sessions where user_id = $1', [ownerId]);
    expect(rows.map(r => r.token_hash)).toContain(session.hashToken(token));
    expect(rows.map(r => r.token_hash)).not.toContain(token);

    expect((await signedInUser(cookie.split(';')[0])).id).toBe(ownerId);
  });

  it('treats missing, malformed, unknown and old JWT cookies as signed out', async () => {
    expect(await signedInUser('')).toBeNull();
    expect(await signedInUser('sid=not-a-real-token')).toBeNull();
    expect(await signedInUser(`sid=${'A'.repeat(43)}`)).toBeNull();
    expect(await signedInUser('session=eyJhbGciOiJIUzI1NiJ9.eyJ1c2VySWQiOiJ4In0.sig')).toBeNull();
  });

  it('logging out ends only this device; "everywhere" ends every session of the user', async () => {
    const phone = await createTestSession(pool, partnerId);
    const laptop = await createTestSession(pool, partnerId);
    const tablet = await createTestSession(pool, partnerId);
    const owner = await createTestSession(pool, ownerId);

    const logout = await call(authHandler, { cookie: phone.cookie, method: 'POST', query: { action: 'logout' }, body: {} });
    expect(logout.statusCode).toBe(200);
    expect(logout.body.revoked).toBe(1);
    expect(logout.headers['Set-Cookie']).toContain('sid=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
    expect(await signedInUser(phone.cookie)).toBeNull();
    expect((await signedInUser(laptop.cookie)).id).toBe(partnerId);

    const everywhere = await call(authHandler, {
      cookie: laptop.cookie, method: 'POST', query: { action: 'logout' }, body: { everywhere: true }
    });
    expect(everywhere.body.revoked).toBe(2);
    expect(await signedInUser(laptop.cookie)).toBeNull();
    expect(await signedInUser(tablet.cookie)).toBeNull();
    // Another user's session is untouched.
    expect((await signedInUser(owner.cookie)).id).toBe(ownerId);
  });

  it('signing in again revokes the session the browser was carrying, and no other', async () => {
    const old = await createTestSession(pool, ownerId);
    const otherDevice = await createTestSession(pool, ownerId);
    const res = fakeRes();
    await session.startSession({ headers: { cookie: old.cookie } }, res, ownerId);
    const fresh = cookieOf(res).split(';')[0];
    // A stolen copy of the superseded cookie no longer works.
    expect(await signedInUser(old.cookie)).toBeNull();
    expect((await signedInUser(fresh)).id).toBe(ownerId);
    expect((await signedInUser(otherDevice.cookie)).id).toBe(ownerId);
  });

  it('refuses "sign out everywhere" from a browser whose own session already ended', async () => {
    const stale = await createTestSession(pool, partnerId);
    const phone = await createTestSession(pool, partnerId);
    await pool.query('update sessions set revoked_at = now() where token_hash = $1', [session.hashToken(stale.token)]);
    const result = await call(authHandler, {
      cookie: stale.cookie, method: 'POST', query: { action: 'logout' }, body: { everywhere: true }
    });
    expect(result.statusCode).toBe(401);
    expect(result.body.reason).toBe('no_session');
    expect(result.headers['Set-Cookie']).toContain('sid=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0');
    // Nothing was falsely reported as signed out: the phone is still signed in.
    expect((await signedInUser(phone.cookie)).id).toBe(partnerId);
    // A plain logout with an ended session still just clears the cookie.
    const plain = await call(authHandler, { cookie: stale.cookie, method: 'POST', query: { action: 'logout' }, body: {} });
    expect(plain.statusCode).toBe(200);
  });

  it('ends a session after the idle limit and after the absolute limit', async () => {
    const idle = await createTestSession(pool, ownerId);
    await pool.query(`update sessions set expires_at = now() - interval '1 minute' where token_hash = $1`, [session.hashToken(idle.token)]);
    expect(await signedInUser(idle.cookie)).toBeNull();

    const old = await createTestSession(pool, ownerId);
    await pool.query(
      `update sessions set created_at = now() - make_interval(days => $2), expires_at = now() + interval '1 day'
       where token_hash = $1`,
      [session.hashToken(old.token), session.ABSOLUTE_DAYS + 1]
    );
    expect(await signedInUser(old.cookie)).toBeNull();
  });

  it('slides the idle expiry forward on use, capped by the absolute limit', async () => {
    const active = await createTestSession(pool, ownerId);
    const hash = session.hashToken(active.token);
    await pool.query(
      `update sessions set last_seen_at = now() - interval '2 hours', expires_at = now() + interval '1 day',
         created_at = now() - interval '10 days' where token_hash = $1`,
      [hash]
    );
    expect((await signedInUser(active.cookie)).id).toBe(ownerId);
    await tick();
    const { rows: [slid] } = await pool.query(
      `select expires_at > now() + make_interval(days => $2) - interval '1 minute' as full_window from sessions where token_hash = $1`,
      [hash, session.IDLE_DAYS]
    );
    expect(slid.full_window).toBe(true);

    await pool.query(
      `update sessions set last_seen_at = now() - interval '2 hours', created_at = now() - make_interval(days => $2)
       where token_hash = $1`,
      [hash, session.ABSOLUTE_DAYS - 2]
    );
    await signedInUser(active.cookie);
    await tick();
    const { rows: [capped] } = await pool.query(
      `select expires_at <= created_at + make_interval(days => $2) as within_absolute from sessions where token_hash = $1`,
      [hash, session.ABSOLUTE_DAYS]
    );
    expect(capped.within_absolute).toBe(true);
  });

  it('keeps the active business on the session, and only for businesses the user belongs to', async () => {
    const owner = await createTestSession(pool, ownerId);
    const hash = session.hashToken(owner.token);
    const ownBusiness = await call(require('../../api/business'), {
      cookie: owner.cookie, method: 'POST', query: { action: 'switch' }, body: { businessId }
    });
    expect(ownBusiness.statusCode).toBe(200);
    expect((await pool.query('select business_id from sessions where token_hash = $1', [hash])).rows[0].business_id).toBe(businessId);

    const notMine = await call(require('../../api/business'), {
      cookie: owner.cookie, method: 'POST', query: { action: 'switch' }, body: { businessId: otherBusinessId }
    });
    expect(notMine.statusCode).toBe(403);
    expect((await pool.query('select business_id from sessions where token_hash = $1', [hash])).rows[0].business_id).toBe(businessId);
  });

  it('deletes only sessions too old for any browser to still hold', async () => {
    const stale = await createTestSession(pool, ownerId);
    const fresh = await createTestSession(pool, ownerId);
    await pool.query(
      `update sessions set created_at = now() - make_interval(days => $2) where token_hash = $1`,
      [session.hashToken(stale.token), session.ABSOLUTE_DAYS + 2]
    );
    expect(await session.deleteEndedSessions()).toBeGreaterThanOrEqual(1);
    const left = await pool.query('select token_hash from sessions where token_hash = any($1::text[])', [
      [session.hashToken(stale.token), session.hashToken(fresh.token)]
    ]);
    expect(left.rows.map(r => r.token_hash)).toEqual([session.hashToken(fresh.token)]);
  });
});

describe('invite expiry and revocation', () => {
  const asOwner = async options => call(invitesHandler, { ...options, cookie: (await createTestSession(pool, ownerId)).cookie });
  const redeem = async (userId, token) => call(invitesHandler, {
    cookie: (await createTestSession(pool, userId)).cookie,
    method: 'POST',
    query: { action: 'redeem' },
    body: { token }
  });

  it('creates invites that expire after 7 days', async () => {
    const invite = await asOwner({ method: 'POST', body: { role: 'worker' } });
    expect(invite.statusCode).toBe(200);
    const days = (new Date(invite.body.expiresAt) - Date.now()) / 86400000;
    expect(days).toBeGreaterThan(6.99);
    expect(days).toBeLessThan(7.01);
  });

  it('rejects an expired invite with 410 and does not add the member', async () => {
    const invite = await asOwner({ method: 'POST', body: { role: 'worker' } });
    await pool.query(`update business_invites set expires_at = now() - interval '1 minute' where id = $1`, [invite.body.id]);
    const result = await redeem(inviteeId, invite.body.token);
    expect(result.statusCode).toBe(410);
    expect(result.body.reason).toBe('expired');
    const member = await pool.query('select 1 from business_members where business_id = $1 and user_id = $2', [businessId, inviteeId]);
    expect(member.rowCount).toBe(0);
  });

  it('lets an owner cancel an unused invite, which then cannot be redeemed', async () => {
    const invite = await asOwner({ method: 'POST', body: { role: 'worker' } });
    const revoke = await asOwner({ method: 'POST', query: { action: 'revoke' }, body: { id: invite.body.id } });
    expect(revoke.statusCode).toBe(200);
    const result = await redeem(inviteeId, invite.body.token);
    expect(result.statusCode).toBe(410);
    expect(result.body.reason).toBe('revoked');
    // Cancelling twice finds nothing to cancel.
    const again = await asOwner({ method: 'POST', query: { action: 'revoke' }, body: { id: invite.body.id } });
    expect(again.statusCode).toBe(404);
  });

  it('does not let another business, or a non-admin member, cancel an invite', async () => {
    const invite = await asOwner({ method: 'POST', body: { role: 'worker' } });
    const outsider = await call(invitesHandler, {
      cookie: (await createTestSession(pool, outsiderId)).cookie,
      method: 'POST', query: { action: 'revoke' }, body: { id: invite.body.id }
    });
    expect(outsider.statusCode).toBe(404);

    const workerInvite = await asOwner({ method: 'POST', body: { role: 'worker' } });
    expect((await redeem(inviteeId, workerInvite.body.token)).statusCode).toBe(200);
    const worker = await call(invitesHandler, {
      cookie: (await createTestSession(pool, inviteeId)).cookie,
      method: 'POST', query: { action: 'revoke' }, body: { id: invite.body.id }
    });
    expect(worker.statusCode).toBe(403);
    const stillLive = await pool.query('select revoked_at from business_invites where id = $1', [invite.body.id]);
    expect(stillLive.rows[0].revoked_at).toBeNull();
  });

  it('leaves exactly one live link when two are created for the same staff member at once', async () => {
    const staff = await call(staffHandler, {
      cookie: (await createTestSession(pool, ownerId)).cookie, method: 'POST', body: { name: 'Double Tap' }
    });
    const staffId = staff.body.staff.id;
    for (let round = 0; round < 5; round += 1) {
      const results = await Promise.all([1, 2, 3].map(() => asOwner({ method: 'POST', body: { role: 'worker', staffId } })));
      expect(results.map(r => r.statusCode)).toEqual([200, 200, 200]);
      const live = await pool.query(
        'select count(*)::int as n from business_invites where staff_id = $1 and revoked_at is null and used_by is null',
        [staffId]
      );
      expect(live.rows[0].n).toBe(1);
    }
  });

  it('replaces an earlier unused link when a new one is made for the same staff member', async () => {
    const staff = await call(staffHandler, {
      cookie: (await createTestSession(pool, ownerId)).cookie, method: 'POST', body: { name: 'Link Holder' }
    });
    const staffId = staff.body.staff.id;
    const first = await asOwner({ method: 'POST', body: { role: 'worker', staffId } });
    const second = await asOwner({ method: 'POST', body: { role: 'worker', staffId } });
    const { rows } = await pool.query(
      'select id, revoked_at is not null as revoked from business_invites where id = any($1::uuid[])',
      [[first.body.id, second.body.id]]
    );
    const revoked = Object.fromEntries(rows.map(r => [r.id, r.revoked]));
    expect(revoked[first.body.id]).toBe(true);
    expect(revoked[second.body.id]).toBe(false);
  });

  it('privacy audit flags only invites that are still usable past their expiry', async () => {
    const { runPrivacyAudit } = require('../../api/_lib/privacy-audit');
    const title = 'Invite links still usable past their expiry';
    const openFinding = async () => (await pool.query(
      `select 1 from admin_audit_findings where title = $1 and resolved_at is null`, [title]
    )).rowCount;
    // Old links that expired, were cancelled or were used are harmless and must not be reported.
    await pool.query(`update business_invites set created_at = now() - interval '40 days',
      expires_at = least(expires_at, now() - interval '1 minute') where business_id = $1`, [businessId]);
    await runPrivacyAudit();
    expect(await openFinding()).toBe(0);

    // A link that is old and still redeemable means expiry isn't working.
    const invite = await asOwner({ method: 'POST', body: { role: 'worker' } });
    await pool.query(`update business_invites set created_at = now() - interval '40 days' where id = $1`, [invite.body.id]);
    expect((await runPrivacyAudit()).inviteFindings).toBe(1);
    expect(await openFinding()).toBe(1);

    await asOwner({ method: 'POST', query: { action: 'revoke' }, body: { id: invite.body.id } });
    await runPrivacyAudit();
    expect(await openFinding()).toBe(0);
  });

  it('rejects a malformed invite id with 404 instead of a database error', async () => {
    const result = await asOwner({ method: 'POST', query: { action: 'revoke' }, body: { id: 'not-a-uuid' } });
    expect(result.statusCode).toBe(404);
  });

  it('does not deadlock when a link is created while the same person is redeeming the previous one', async () => {
    const staff = await call(staffHandler, {
      cookie: (await createTestSession(pool, ownerId)).cookie, method: 'POST', body: { name: 'Redeeming Now' }
    });
    const staffId = staff.body.staff.id;
    const first = await asOwner({ method: 'POST', body: { role: 'worker', staffId } });

    // Replay redemption's steps on our own connection, so the interleaving is exact:
    // 1. redemption locks the invite row.
    const redeemer = await pool.connect();
    try {
      await redeemer.query('begin');
      await redeemer.query('select id from business_invites where id = $1 for update', [first.body.id]);
      // 2. a new link for the same person starts: it locks the staff row, then waits for the
      //    invite row that redemption holds.
      const creating = asOwner({ method: 'POST', body: { role: 'worker', staffId } });
      await new Promise(resolve => setTimeout(resolve, 300));
      // 3. redemption adds the member, whose staff_id foreign key needs the staff row. With
      //    FOR UPDATE on the staff row this deadlocks and Postgres aborts one side.
      await redeemer.query(
        `insert into business_members (business_id, user_id, role, staff_id) values ($1, $2, 'worker', $3)`,
        [businessId, outsiderId, staffId] // not a member of this business
      ).catch(async err => {
        await redeemer.query('rollback');
        throw err;
      });
      await redeemer.query('rollback'); // Keep the fixture unchanged; only the locking matters.
      const created = await creating;
      expect(created.statusCode).toBe(200);
    } finally {
      redeemer.release();
    }
  });
});
