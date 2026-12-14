import { randomBytes } from 'node:crypto';
import {
  type AcceptInviteResponse,
  AcceptInviteResponseSchema,
  type CampaignEmailInvite,
  CampaignEmailInviteSchema,
  type InviteLink,
  type InviteLinkPreview,
  InviteLinkPreviewSchema,
  InviteLinkSchema,
  type NotificationInvite,
  NotificationInviteSchema,
} from '@searud/shared';
import { and, desc, eq, isNull } from 'drizzle-orm';
import type { SessionUser } from '../auth/session';
import type { Executor, Orm } from '../db/client';
import {
  campaignInviteLinks,
  campaignInvites,
  campaignMembers,
  campaigns,
  users,
} from '../db/schema';
import { normalizeEmail } from '../whitelist/parse';

// Campaign e-mail invites, notifications inbox and shareable invite links (S1 spec 3.4, 3.5, 4.3,
// DP-06, domínio D15). Every function takes `now` instead of reading the clock so tests can move
// time deterministically (e.g. to expire shareable links).

/** 16 random bytes -> 22 unpadded base64url characters (128 bits of entropy, S1 spec 3.5). */
export const INVITE_CODE_BYTES = 16;

const INVITE_CODE_PATTERN = /^[A-Za-z0-9_-]{16,64}$/;
const DAY_MS = 86_400_000;
const DEFAULT_GM_DISPLAY_NAME = 'Mestre';
const PG_UNIQUE_VIOLATION = '23505';
const PENDING_INVITE_UNIQUE_INDEX = 'campaign_invites_pending_unique';

/** Generates a 128-bit random code encoded as unpadded base64url (22 characters). */
export function generateInviteCode(): string {
  return randomBytes(INVITE_CODE_BYTES).toString('base64url');
}

/** True when `value` matches the allowed invite-link code syntax (rejects garbage before DB). */
export function isInviteCodeFormat(value: string): boolean {
  return INVITE_CODE_PATTERN.test(value);
}

function gmDisplayNameOf(name: string | null): string {
  return name !== null && name.trim() !== '' ? name : DEFAULT_GM_DISPLAY_NAME;
}

/** Walks `error` and its `.cause` chain to detect a Postgres `23505` unique violation. */
function isPgUniqueViolation(error: unknown, constraint?: string): boolean {
  const seen = new Set<unknown>();
  for (let current = error; typeof current === 'object' && current !== null; ) {
    if (seen.has(current)) break;
    seen.add(current);
    const pgError = current as { code?: unknown; constraint?: unknown; cause?: unknown };
    if (pgError.code === PG_UNIQUE_VIOLATION) {
      return constraint === undefined || pgError.constraint === constraint;
    }
    current = pgError.cause;
  }
  return false;
}

type GmAccess = 'ok' | 'not_found' | 'forbidden';

/**
 * Verifies active GM membership for `campaignId`.
 * Non-members and ex-members (`status = 'left'`) always get `'not_found'` (never `'forbidden'`),
 * so campaign UUID existence is never leaked (fundação D32, S1 spec 1.3 item 2).
 */
async function checkGmAccess(db: Executor, campaignId: string, userId: string): Promise<GmAccess> {
  const [membership] = await db
    .select({ role: campaignMembers.role })
    .from(campaignMembers)
    .where(
      and(
        eq(campaignMembers.campaignId, campaignId),
        eq(campaignMembers.userId, userId),
        eq(campaignMembers.status, 'active'),
      ),
    )
    .limit(1);
  if (membership === undefined) return 'not_found';
  return membership.role === 'gm' ? 'ok' : 'forbidden';
}

/**
 * Lists pending e-mail invites addressed to `userEmail`, newest first (S1 spec 4.3).
 */
export async function listNotifications(
  db: Executor,
  userEmail: string,
): Promise<NotificationInvite[]> {
  const normalized = normalizeEmail(userEmail);
  const rows = await db
    .select({
      id: campaignInvites.id,
      campaignId: campaignInvites.campaignId,
      campaignName: campaigns.name,
      ruleset: campaigns.ruleset,
      gmName: users.name,
      createdAt: campaignInvites.createdAt,
    })
    .from(campaignInvites)
    .innerJoin(campaigns, eq(campaigns.id, campaignInvites.campaignId))
    .innerJoin(users, eq(users.id, campaigns.gmUserId))
    .where(and(eq(campaignInvites.email, normalized), eq(campaignInvites.status, 'pending')))
    .orderBy(desc(campaignInvites.createdAt));

  return rows.map((row) =>
    NotificationInviteSchema.parse({
      id: row.id,
      campaignId: row.campaignId,
      campaignName: row.campaignName,
      ruleset: row.ruleset,
      gmDisplayName: gmDisplayNameOf(row.gmName),
      createdAt: row.createdAt.toISOString(),
    }),
  );
}

export type CreateEmailInviteResult =
  | { readonly kind: 'created'; readonly invite: CampaignEmailInvite }
  | { readonly kind: 'not_found' }
  | { readonly kind: 'forbidden' }
  | { readonly kind: 'already_member' }
  | { readonly kind: 'already_invited' };

/**
 * Creates a pending e-mail invite for `campaignId`.
 * Rejects active members (`already_member`) and duplicate pending invites (`already_invited`),
 * while allowing re-inviting ex-members with `status = 'left'` (domínio D15).
 */
export async function createEmailInvite(
  db: Executor,
  campaignId: string,
  gmUserId: string,
  email: string,
  now: Date,
): Promise<CreateEmailInviteResult> {
  const access = await checkGmAccess(db, campaignId, gmUserId);
  if (access !== 'ok') return { kind: access };

  const normalizedEmail = normalizeEmail(email);

  const [activeMember] = await db
    .select({ userId: campaignMembers.userId })
    .from(campaignMembers)
    .innerJoin(users, eq(users.id, campaignMembers.userId))
    .where(
      and(
        eq(campaignMembers.campaignId, campaignId),
        eq(campaignMembers.status, 'active'),
        eq(users.email, normalizedEmail),
      ),
    )
    .limit(1);
  if (activeMember !== undefined) return { kind: 'already_member' };

  try {
    const [created] = await db
      .insert(campaignInvites)
      .values({
        campaignId,
        invitedByUserId: gmUserId,
        email: normalizedEmail,
        status: 'pending',
        createdAt: now,
      })
      .returning({
        id: campaignInvites.id,
        email: campaignInvites.email,
        status: campaignInvites.status,
        createdAt: campaignInvites.createdAt,
      });
    if (created === undefined) throw new Error('the campaign invite insert returned no row');
    return {
      kind: 'created',
      invite: CampaignEmailInviteSchema.parse({
        id: created.id,
        email: created.email,
        status: created.status,
        createdAt: created.createdAt.toISOString(),
      }),
    };
  } catch (error) {
    if (isPgUniqueViolation(error, PENDING_INVITE_UNIQUE_INDEX)) {
      return { kind: 'already_invited' };
    }
    throw error;
  }
}

export type RevokeEmailInviteResult = 'revoked' | 'not_found' | 'forbidden';

/**
 * Revokes a pending e-mail invite belonging to `campaignId`. Returns `'not_found'` when the
 * invite does not exist, belongs to another campaign, or is no longer pending.
 */
export async function revokeEmailInvite(
  db: Executor,
  campaignId: string,
  inviteId: string,
  gmUserId: string,
  now: Date,
): Promise<RevokeEmailInviteResult> {
  const access = await checkGmAccess(db, campaignId, gmUserId);
  if (access !== 'ok') return access;

  const [updated] = await db
    .update(campaignInvites)
    .set({ status: 'revoked', respondedAt: now })
    .where(
      and(
        eq(campaignInvites.id, inviteId),
        eq(campaignInvites.campaignId, campaignId),
        eq(campaignInvites.status, 'pending'),
      ),
    )
    .returning({ id: campaignInvites.id });
  return updated === undefined ? 'not_found' : 'revoked';
}

export type AcceptEmailInviteResult =
  | { readonly kind: 'accepted'; readonly response: AcceptInviteResponse }
  | { readonly kind: 'not_found' }
  | { readonly kind: 'already_handled' };

/**
 * Accepts a pending e-mail invite addressed to `user` in a single transaction, creating or
 * reactivating the player's `campaign_members` row (`rejoined: true` when previously `'left'`).
 */
export async function acceptEmailInvite(
  orm: Orm,
  inviteId: string,
  user: SessionUser,
  now: Date,
): Promise<AcceptEmailInviteResult> {
  const normalizedEmail = normalizeEmail(user.email);

  return await orm.transaction(async (tx) => {
    const [invite] = await tx
      .select({
        id: campaignInvites.id,
        campaignId: campaignInvites.campaignId,
        email: campaignInvites.email,
        status: campaignInvites.status,
      })
      .from(campaignInvites)
      .where(eq(campaignInvites.id, inviteId))
      .limit(1);

    if (invite === undefined || invite.email !== normalizedEmail) {
      return { kind: 'not_found' };
    }
    if (invite.status !== 'pending') {
      return { kind: 'already_handled' };
    }

    const [updated] = await tx
      .update(campaignInvites)
      .set({ status: 'accepted', respondedAt: now })
      .where(and(eq(campaignInvites.id, inviteId), eq(campaignInvites.status, 'pending')))
      .returning({ id: campaignInvites.id });
    if (updated === undefined) {
      return { kind: 'already_handled' };
    }

    const [existingMember] = await tx
      .select({ status: campaignMembers.status })
      .from(campaignMembers)
      .where(
        and(eq(campaignMembers.campaignId, invite.campaignId), eq(campaignMembers.userId, user.id)),
      )
      .limit(1);

    if (existingMember?.status !== 'active') {
      await tx
        .insert(campaignMembers)
        .values({
          campaignId: invite.campaignId,
          userId: user.id,
          role: 'player',
          status: 'active',
          joinedAt: now,
          leftAt: null,
        })
        .onConflictDoUpdate({
          target: [campaignMembers.campaignId, campaignMembers.userId],
          set: { role: 'player', status: 'active', leftAt: null },
        });
    }

    const rejoined = existingMember?.status === 'left';
    return {
      kind: 'accepted',
      response: AcceptInviteResponseSchema.parse({
        campaignId: invite.campaignId,
        rejoined,
      }),
    };
  });
}

export type DeclineEmailInviteResult = 'declined' | 'not_found' | 'already_handled';

/**
 * Declines a pending e-mail invite addressed to `user`.
 */
export async function declineEmailInvite(
  db: Executor,
  inviteId: string,
  user: SessionUser,
  now: Date,
): Promise<DeclineEmailInviteResult> {
  const normalizedEmail = normalizeEmail(user.email);

  const [invite] = await db
    .select({
      id: campaignInvites.id,
      email: campaignInvites.email,
      status: campaignInvites.status,
    })
    .from(campaignInvites)
    .where(eq(campaignInvites.id, inviteId))
    .limit(1);

  if (invite === undefined || invite.email !== normalizedEmail) {
    return 'not_found';
  }
  if (invite.status !== 'pending') {
    return 'already_handled';
  }

  const [updated] = await db
    .update(campaignInvites)
    .set({ status: 'declined', respondedAt: now })
    .where(and(eq(campaignInvites.id, inviteId), eq(campaignInvites.status, 'pending')))
    .returning({ id: campaignInvites.id });
  return updated === undefined ? 'already_handled' : 'declined';
}

export type CreateInviteLinkResult =
  | { readonly kind: 'created'; readonly link: InviteLink }
  | { readonly kind: 'not_found' }
  | { readonly kind: 'forbidden' };

/**
 * Generates a new shareable invite link for `campaignId`, revoking any previously active link
 * atomically inside the same transaction (S1 spec 3.5, DP-06).
 */
export async function createInviteLink(
  orm: Orm,
  campaignId: string,
  gmUserId: string,
  expiresInDays: number | null,
  now: Date,
): Promise<CreateInviteLinkResult> {
  return await orm.transaction(async (tx) => {
    const access = await checkGmAccess(tx, campaignId, gmUserId);
    if (access !== 'ok') return { kind: access };

    await tx
      .update(campaignInviteLinks)
      .set({ revokedAt: now })
      .where(
        and(eq(campaignInviteLinks.campaignId, campaignId), isNull(campaignInviteLinks.revokedAt)),
      );

    const code = generateInviteCode();
    const expiresAt =
      expiresInDays === null ? null : new Date(now.getTime() + expiresInDays * DAY_MS);

    const [created] = await tx
      .insert(campaignInviteLinks)
      .values({
        campaignId,
        createdByUserId: gmUserId,
        code,
        expiresAt,
        createdAt: now,
      })
      .returning({
        code: campaignInviteLinks.code,
        expiresAt: campaignInviteLinks.expiresAt,
        createdAt: campaignInviteLinks.createdAt,
      });
    if (created === undefined) throw new Error('the campaign invite link insert returned no row');

    return {
      kind: 'created',
      link: InviteLinkSchema.parse({
        code: created.code,
        expiresAt: created.expiresAt === null ? null : created.expiresAt.toISOString(),
        createdAt: created.createdAt.toISOString(),
      }),
    };
  });
}

export type RevokeInviteLinkResult = 'revoked' | 'not_found' | 'forbidden';

/**
 * Revokes the currently active invite link of `campaignId`. Idempotent when none is active.
 */
export async function revokeInviteLink(
  db: Executor,
  campaignId: string,
  gmUserId: string,
  now: Date,
): Promise<RevokeInviteLinkResult> {
  const access = await checkGmAccess(db, campaignId, gmUserId);
  if (access !== 'ok') return access;

  await db
    .update(campaignInviteLinks)
    .set({ revokedAt: now })
    .where(
      and(eq(campaignInviteLinks.campaignId, campaignId), isNull(campaignInviteLinks.revokedAt)),
    );
  return 'revoked';
}

/**
 * Loads the preview of a non-revoked shareable invite link for a logged-in user, reporting
 * whether it has expired and whether the user is already an active campaign member.
 */
export async function getInviteLinkPreview(
  db: Executor,
  code: string,
  userId: string,
  now: Date,
): Promise<InviteLinkPreview | undefined> {
  if (!isInviteCodeFormat(code)) return undefined;

  const [row] = await db
    .select({
      code: campaignInviteLinks.code,
      campaignId: campaignInviteLinks.campaignId,
      expiresAt: campaignInviteLinks.expiresAt,
      campaignName: campaigns.name,
      ruleset: campaigns.ruleset,
      gmName: users.name,
    })
    .from(campaignInviteLinks)
    .innerJoin(campaigns, eq(campaigns.id, campaignInviteLinks.campaignId))
    .innerJoin(users, eq(users.id, campaigns.gmUserId))
    .where(and(eq(campaignInviteLinks.code, code), isNull(campaignInviteLinks.revokedAt)))
    .limit(1);
  if (row === undefined) return undefined;

  const [membership] = await db
    .select({ userId: campaignMembers.userId })
    .from(campaignMembers)
    .where(
      and(
        eq(campaignMembers.campaignId, row.campaignId),
        eq(campaignMembers.userId, userId),
        eq(campaignMembers.status, 'active'),
      ),
    )
    .limit(1);

  return InviteLinkPreviewSchema.parse({
    code: row.code,
    campaignId: row.campaignId,
    campaignName: row.campaignName,
    ruleset: row.ruleset,
    gmDisplayName: gmDisplayNameOf(row.gmName),
    alreadyMember: membership !== undefined,
    expired: row.expiresAt !== null && row.expiresAt.getTime() <= now.getTime(),
  });
}

export type AcceptInviteLinkResult =
  | { readonly kind: 'accepted'; readonly response: AcceptInviteResponse }
  | { readonly kind: 'not_found' }
  | { readonly kind: 'expired' };

/**
 * Accepts a non-revoked, non-expired shareable invite link in a transaction.
 * Idempotent for already-active members (`rejoined: false`). Otherwise upserts `campaign_members`
 * (`rejoined: true` when previously `'left'`) and marks any pending e-mail invites for the same
 * campaign and user e-mail as `'accepted'`.
 */
export async function acceptInviteLink(
  orm: Orm,
  code: string,
  user: SessionUser,
  now: Date,
): Promise<AcceptInviteLinkResult> {
  if (!isInviteCodeFormat(code)) return { kind: 'not_found' };

  const normalizedEmail = normalizeEmail(user.email);

  return await orm.transaction(async (tx) => {
    const [link] = await tx
      .select({
        campaignId: campaignInviteLinks.campaignId,
        expiresAt: campaignInviteLinks.expiresAt,
      })
      .from(campaignInviteLinks)
      .where(and(eq(campaignInviteLinks.code, code), isNull(campaignInviteLinks.revokedAt)))
      .limit(1);

    if (link === undefined) return { kind: 'not_found' };
    if (link.expiresAt !== null && link.expiresAt.getTime() <= now.getTime()) {
      return { kind: 'expired' };
    }

    const [existingMember] = await tx
      .select({ status: campaignMembers.status })
      .from(campaignMembers)
      .where(
        and(eq(campaignMembers.campaignId, link.campaignId), eq(campaignMembers.userId, user.id)),
      )
      .limit(1);

    if (existingMember?.status === 'active') {
      return {
        kind: 'accepted',
        response: AcceptInviteResponseSchema.parse({
          campaignId: link.campaignId,
          rejoined: false,
        }),
      };
    }

    await tx
      .insert(campaignMembers)
      .values({
        campaignId: link.campaignId,
        userId: user.id,
        role: 'player',
        status: 'active',
        joinedAt: now,
        leftAt: null,
      })
      .onConflictDoUpdate({
        target: [campaignMembers.campaignId, campaignMembers.userId],
        set: { role: 'player', status: 'active', leftAt: null },
      });

    await tx
      .update(campaignInvites)
      .set({ status: 'accepted', respondedAt: now })
      .where(
        and(
          eq(campaignInvites.campaignId, link.campaignId),
          eq(campaignInvites.email, normalizedEmail),
          eq(campaignInvites.status, 'pending'),
        ),
      );

    return {
      kind: 'accepted',
      response: AcceptInviteResponseSchema.parse({
        campaignId: link.campaignId,
        rejoined: existingMember?.status === 'left',
      }),
    };
  });
}
