import {
  type CampaignDetail,
  CampaignDetailSchema,
  type CampaignEmailInvite,
  CampaignEmailInviteSchema,
  type CampaignMember,
  CampaignMemberSchema,
  type CampaignRole,
  CampaignRoleSchema,
  type CampaignSummary,
  CampaignSummarySchema,
  type CreateCampaignRequest,
  FreeSettingsSchema,
  type GameSessionSummary,
  GameSessionSummarySchema,
  type InviteLink,
  InviteLinkSchema,
  type Ruleset,
  RulesetSchema,
  type ScheduleSessionRequest,
  SotdlSettingsSchema,
  type UpdateCampaignRequest,
  type UpdateSessionRequest,
} from '@searud/shared';
import { and, asc, desc, eq, gt, inArray, isNull, or, sql } from 'drizzle-orm';
import type { Executor } from '../db/client';
import {
  campaignInviteLinks,
  campaignInvites,
  campaignMembers,
  campaigns,
  gameSessions,
  users,
} from '../db/schema';

// Campaign lifecycle, membership authorization and session scheduling persistence (S1 spec 4.2).
// Every read/write enforces active membership; callers never see whether a campaign exists unless
// they are currently `active` in `campaign_members` (foundation D32).

const GAME_SESSION_COLUMNS = {
  id: gameSessions.id,
  number: gameSessions.number,
  title: gameSessions.title,
  status: gameSessions.status,
  scheduledFor: gameSessions.scheduledFor,
  entryOpenedAt: gameSessions.entryOpenedAt,
};

const UNIQUE_VIOLATION_CODE = '23505';
const ONE_PREPARED_INDEX = 'game_sessions_one_prepared_idx';
const ONE_OPEN_INDEX = 'game_sessions_one_open_idx';
const OPEN_SESSION_STATUSES = ['prepared', 'live', 'paused'] as const;
const EDITABLE_SESSION_STATUSES = ['prepared', 'paused'] as const;

function isOpenSessionStatus(status: string): boolean {
  return status === 'prepared' || status === 'live' || status === 'paused';
}

function isEditableSessionStatus(status: string): boolean {
  return status === 'prepared' || status === 'paused';
}

function displayNameOf(name: string | null): string {
  const trimmed = name?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : 'Jogador';
}

function toGameSessionSummary(row: {
  readonly id: string;
  readonly number: number;
  readonly title: string;
  readonly status: string;
  readonly scheduledFor: Date | null;
  readonly entryOpenedAt: Date | null;
}): GameSessionSummary {
  return GameSessionSummarySchema.parse({
    id: row.id,
    number: row.number,
    title: row.title,
    status: row.status,
    scheduledFor: row.scheduledFor ? row.scheduledFor.toISOString() : null,
    entryOpenedAt: row.entryOpenedAt ? row.entryOpenedAt.toISOString() : null,
  });
}

function isUniqueViolation(error: unknown, constraint: string): boolean {
  let current: unknown = error;
  for (let depth = 0; depth < 3 && typeof current === 'object' && current !== null; depth += 1) {
    const record = current as { code?: unknown; constraint?: unknown; cause?: unknown };
    if (record.code === UNIQUE_VIOLATION_CODE && record.constraint === constraint) {
      return true;
    }
    current = record.cause;
  }
  return false;
}

/**
 * Sorts campaign summaries by nearest upcoming `scheduledFor` (nulls last), then `createdAt DESC`,
 * with `id` as a deterministic tie-breaker (S1 spec 4.2).
 */
export function compareCampaignSummaries(a: CampaignSummary, b: CampaignSummary): number {
  const aScheduled = a.nextSession?.scheduledFor ?? null;
  const bScheduled = b.nextSession?.scheduledFor ?? null;
  if (aScheduled !== null && bScheduled !== null) {
    const diff = Date.parse(aScheduled) - Date.parse(bScheduled);
    if (diff !== 0) return diff;
  } else if (aScheduled !== null) {
    return -1;
  } else if (bScheduled !== null) {
    return 1;
  }
  const createdDiff = Date.parse(b.createdAt) - Date.parse(a.createdAt);
  if (createdDiff !== 0) return createdDiff;
  return a.id.localeCompare(b.id);
}

/**
 * Validates `settings` strictly against `ruleset` (`sotdl` or `free`).
 * Returns the parsed settings object on success, or `undefined` on mismatch.
 */
export function validateRulesetSettings(
  ruleset: Ruleset,
  settings: unknown,
): Record<string, unknown> | undefined {
  const result =
    ruleset === 'sotdl'
      ? SotdlSettingsSchema.safeParse(settings)
      : FreeSettingsSchema.safeParse(settings);
  return result.success ? result.data : undefined;
}

async function findActiveMembership(
  db: Executor,
  campaignId: string,
  userId: string,
): Promise<{ readonly role: CampaignRole; readonly ruleset: Ruleset } | undefined> {
  const [row] = await db
    .select({
      role: campaignMembers.role,
      ruleset: campaigns.ruleset,
    })
    .from(campaignMembers)
    .innerJoin(campaigns, eq(campaigns.id, campaignMembers.campaignId))
    .where(
      and(
        eq(campaignMembers.campaignId, campaignId),
        eq(campaignMembers.userId, userId),
        eq(campaignMembers.status, 'active'),
      ),
    )
    .limit(1);
  if (row === undefined) return undefined;
  return {
    role: CampaignRoleSchema.parse(row.role),
    ruleset: RulesetSchema.parse(row.ruleset),
  };
}

/**
 * Lists all campaigns where `userId` is currently an `active` member, sorted by nearest upcoming
 * `scheduledFor` (nulls last), then `createdAt DESC`.
 */
export async function listUserCampaigns(db: Executor, userId: string): Promise<CampaignSummary[]> {
  const memberships = await db
    .select({
      id: campaigns.id,
      name: campaigns.name,
      description: campaigns.description,
      ruleset: campaigns.ruleset,
      role: campaignMembers.role,
      createdAt: campaigns.createdAt,
    })
    .from(campaignMembers)
    .innerJoin(campaigns, eq(campaigns.id, campaignMembers.campaignId))
    .where(and(eq(campaignMembers.userId, userId), eq(campaignMembers.status, 'active')));

  if (memberships.length === 0) return [];

  const campaignIds = memberships.map((item) => item.id);

  const countRows = await db
    .select({
      campaignId: campaignMembers.campaignId,
      count: sql<number>`(count(*))::int`,
    })
    .from(campaignMembers)
    .where(
      and(inArray(campaignMembers.campaignId, campaignIds), eq(campaignMembers.status, 'active')),
    )
    .groupBy(campaignMembers.campaignId);

  const memberCountByCampaign = new Map<string, number>();
  for (const row of countRows) {
    memberCountByCampaign.set(row.campaignId, row.count);
  }

  const openRows = await db
    .select({
      campaignId: gameSessions.campaignId,
      ...GAME_SESSION_COLUMNS,
    })
    .from(gameSessions)
    .where(
      and(
        inArray(gameSessions.campaignId, campaignIds),
        inArray(gameSessions.status, OPEN_SESSION_STATUSES),
      ),
    );

  const nextSessionByCampaign = new Map<string, GameSessionSummary>();
  for (const row of openRows) {
    nextSessionByCampaign.set(row.campaignId, toGameSessionSummary(row));
  }

  const summaries = memberships.map((row) =>
    CampaignSummarySchema.parse({
      id: row.id,
      name: row.name,
      description: row.description,
      ruleset: row.ruleset,
      role: row.role,
      memberCount: memberCountByCampaign.get(row.id) ?? 1,
      nextSession: nextSessionByCampaign.get(row.id) ?? null,
      createdAt: row.createdAt.toISOString(),
    }),
  );

  return summaries.sort(compareCampaignSummaries);
}

/**
 * Creates a campaign and adds its creator as an active `gm` in a single transaction.
 */
export async function createCampaign(
  db: Executor,
  userId: string,
  input: CreateCampaignRequest,
  now: Date,
): Promise<CampaignDetail> {
  return db.transaction(async (tx) => {
    const [campaign] = await tx
      .insert(campaigns)
      .values({
        name: input.name,
        description: input.description,
        ruleset: input.ruleset,
        rulesetSettings: input.rulesetSettings,
        gmUserId: userId,
        createdAt: now,
        updatedAt: now,
      })
      .returning({
        id: campaigns.id,
        name: campaigns.name,
        description: campaigns.description,
        ruleset: campaigns.ruleset,
        rulesetSettings: campaigns.rulesetSettings,
        rulesetLocked: campaigns.rulesetLocked,
        createdAt: campaigns.createdAt,
      });
    if (campaign === undefined) throw new Error('campaign insert returned no row');

    const [member] = await tx
      .insert(campaignMembers)
      .values({
        campaignId: campaign.id,
        userId,
        role: 'gm',
        status: 'active',
        joinedAt: now,
      })
      .returning({ joinedAt: campaignMembers.joinedAt });
    if (member === undefined) throw new Error('campaign member insert returned no row');

    const [creator] = await tx
      .select({ name: users.name, email: users.email })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);
    if (creator === undefined) throw new Error('campaign creator user not found');

    const gmMember: CampaignMember = CampaignMemberSchema.parse({
      userId,
      displayName: displayNameOf(creator.name),
      role: 'gm',
      joinedAt: member.joinedAt.toISOString(),
      email: creator.email,
    });

    return CampaignDetailSchema.parse({
      id: campaign.id,
      name: campaign.name,
      description: campaign.description,
      ruleset: campaign.ruleset,
      rulesetSettings: campaign.rulesetSettings,
      rulesetLocked: campaign.rulesetLocked,
      role: 'gm',
      memberCount: 1,
      nextSession: null,
      createdAt: campaign.createdAt.toISOString(),
      members: [gmMember],
      completedSessions: [],
      pendingInvites: [],
      activeInviteLink: null,
    });
  });
}

/**
 * Returns the full campaign detail for an active member, or `undefined` when the campaign does not
 * exist or `userId` is not an active member.
 *
 * Enforces S1 DP-04 (other members' e-mails visible only to the GM) and hides GM-only invite data
 * (`pendingInvites`, `activeInviteLink`) from players.
 */
export async function getCampaignDetail(
  db: Executor,
  campaignId: string,
  userId: string,
  now: Date,
): Promise<CampaignDetail | undefined> {
  const [campaign] = await db
    .select({
      id: campaigns.id,
      name: campaigns.name,
      description: campaigns.description,
      ruleset: campaigns.ruleset,
      rulesetSettings: campaigns.rulesetSettings,
      rulesetLocked: campaigns.rulesetLocked,
      createdAt: campaigns.createdAt,
      role: campaignMembers.role,
    })
    .from(campaignMembers)
    .innerJoin(campaigns, eq(campaigns.id, campaignMembers.campaignId))
    .where(
      and(
        eq(campaignMembers.campaignId, campaignId),
        eq(campaignMembers.userId, userId),
        eq(campaignMembers.status, 'active'),
      ),
    )
    .limit(1);
  if (campaign === undefined) return undefined;

  const isGm = campaign.role === 'gm';

  const memberRows = await db
    .select({
      userId: campaignMembers.userId,
      role: campaignMembers.role,
      joinedAt: campaignMembers.joinedAt,
      name: users.name,
      email: users.email,
    })
    .from(campaignMembers)
    .innerJoin(users, eq(users.id, campaignMembers.userId))
    .where(and(eq(campaignMembers.campaignId, campaignId), eq(campaignMembers.status, 'active')))
    .orderBy(
      sql`case when ${campaignMembers.role} = 'gm' then 0 else 1 end`,
      asc(campaignMembers.joinedAt),
      asc(campaignMembers.userId),
    );

  const members: CampaignMember[] = memberRows.map((member) => {
    const includeEmail = isGm || member.userId === userId;
    return CampaignMemberSchema.parse({
      userId: member.userId,
      displayName: displayNameOf(member.name),
      role: member.role,
      joinedAt: member.joinedAt.toISOString(),
      ...(includeEmail ? { email: member.email } : {}),
    });
  });

  const sessionRows = await db
    .select(GAME_SESSION_COLUMNS)
    .from(gameSessions)
    .where(eq(gameSessions.campaignId, campaignId))
    .orderBy(desc(gameSessions.number));

  let nextSession: GameSessionSummary | null = null;
  const completedSessions: GameSessionSummary[] = [];
  for (const row of sessionRows) {
    if (isOpenSessionStatus(row.status) && nextSession === null) {
      nextSession = toGameSessionSummary(row);
    } else if (row.status === 'completed') {
      completedSessions.push(toGameSessionSummary(row));
    }
  }

  let gmFields:
    | {
        readonly pendingInvites: CampaignEmailInvite[];
        readonly activeInviteLink: InviteLink | null;
      }
    | undefined;

  if (isGm) {
    const inviteRows = await db
      .select({
        id: campaignInvites.id,
        email: campaignInvites.email,
        status: campaignInvites.status,
        createdAt: campaignInvites.createdAt,
      })
      .from(campaignInvites)
      .where(and(eq(campaignInvites.campaignId, campaignId), eq(campaignInvites.status, 'pending')))
      .orderBy(desc(campaignInvites.createdAt), asc(campaignInvites.id));

    const pendingInvites = inviteRows.map((invite) =>
      CampaignEmailInviteSchema.parse({
        id: invite.id,
        email: invite.email,
        status: invite.status,
        createdAt: invite.createdAt.toISOString(),
      }),
    );

    const [linkRow] = await db
      .select({
        code: campaignInviteLinks.code,
        expiresAt: campaignInviteLinks.expiresAt,
        createdAt: campaignInviteLinks.createdAt,
      })
      .from(campaignInviteLinks)
      .where(
        and(
          eq(campaignInviteLinks.campaignId, campaignId),
          isNull(campaignInviteLinks.revokedAt),
          or(isNull(campaignInviteLinks.expiresAt), gt(campaignInviteLinks.expiresAt, now)),
        ),
      )
      .limit(1);

    const activeInviteLink: InviteLink | null =
      linkRow === undefined
        ? null
        : InviteLinkSchema.parse({
            code: linkRow.code,
            expiresAt: linkRow.expiresAt ? linkRow.expiresAt.toISOString() : null,
            createdAt: linkRow.createdAt.toISOString(),
          });

    gmFields = { pendingInvites, activeInviteLink };
  }

  return CampaignDetailSchema.parse({
    id: campaign.id,
    name: campaign.name,
    description: campaign.description,
    ruleset: campaign.ruleset,
    rulesetSettings: campaign.rulesetSettings,
    rulesetLocked: campaign.rulesetLocked,
    role: campaign.role,
    memberCount: members.length,
    nextSession,
    createdAt: campaign.createdAt.toISOString(),
    members,
    completedSessions,
    ...(gmFields ?? {}),
  });
}

export type UpdateCampaignResult =
  | { readonly kind: 'ok'; readonly campaign: CampaignDetail }
  | { readonly kind: 'not_found' }
  | { readonly kind: 'forbidden' }
  | { readonly kind: 'invalid_ruleset_settings' };

/**
 * Updates editable fields (`name`, `description`, `rulesetSettings`) of a campaign.
 * Only the active GM may update; `ruleset` is immutable and `rulesetSettings` must strictly match it.
 */
export async function updateCampaign(
  db: Executor,
  campaignId: string,
  userId: string,
  patch: UpdateCampaignRequest,
  now: Date,
): Promise<UpdateCampaignResult> {
  const membership = await findActiveMembership(db, campaignId, userId);
  if (membership === undefined) return { kind: 'not_found' };
  if (membership.role !== 'gm') return { kind: 'forbidden' };

  let validatedSettings: Record<string, unknown> | undefined;
  if (patch.rulesetSettings !== undefined) {
    validatedSettings = validateRulesetSettings(membership.ruleset, patch.rulesetSettings);
    if (validatedSettings === undefined) {
      return { kind: 'invalid_ruleset_settings' };
    }
  }

  const hasChanges =
    patch.name !== undefined || patch.description !== undefined || validatedSettings !== undefined;

  if (hasChanges) {
    const updates: {
      name?: string;
      description?: string;
      rulesetSettings?: Record<string, unknown>;
      updatedAt: Date;
    } = { updatedAt: now };
    if (patch.name !== undefined) updates.name = patch.name;
    if (patch.description !== undefined) updates.description = patch.description;
    if (validatedSettings !== undefined) updates.rulesetSettings = validatedSettings;

    await db.update(campaigns).set(updates).where(eq(campaigns.id, campaignId));
  }

  const detail = await getCampaignDetail(db, campaignId, userId, now);
  if (detail === undefined) return { kind: 'not_found' };
  return { kind: 'ok', campaign: detail };
}

export type LeaveCampaignResult = 'left' | 'not_found' | 'gm_cannot_leave';

/**
 * Marks an active player as `left` (`left_at = now`) without deleting the row, preserving the
 * campaign-player link for future rejoining (domain D15). The GM cannot leave.
 */
export async function leaveCampaign(
  db: Executor,
  campaignId: string,
  userId: string,
  now: Date,
): Promise<LeaveCampaignResult> {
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
  if (membership.role === 'gm') return 'gm_cannot_leave';

  const updated = await db
    .update(campaignMembers)
    .set({ status: 'left', leftAt: now })
    .where(
      and(
        eq(campaignMembers.campaignId, campaignId),
        eq(campaignMembers.userId, userId),
        eq(campaignMembers.status, 'active'),
        eq(campaignMembers.role, 'player'),
      ),
    )
    .returning({ userId: campaignMembers.userId });

  return updated.length > 0 ? 'left' : 'not_found';
}

export type ScheduleSessionResult =
  | { readonly kind: 'ok'; readonly session: GameSessionSummary }
  | { readonly kind: 'not_found' }
  | { readonly kind: 'forbidden' }
  | { readonly kind: 'session_already_scheduled' };

/**
 * Schedules the next `prepared` game session (`number = max(number) + 1`, starting at `1`) inside
 * a transaction. At most one open session (`prepared`, `live` or `paused`) may exist per campaign
 * (S2 spec 5.1, S2 DP-11).
 */
export async function scheduleNextSession(
  db: Executor,
  campaignId: string,
  userId: string,
  input: ScheduleSessionRequest,
  now: Date,
): Promise<ScheduleSessionResult> {
  const membership = await findActiveMembership(db, campaignId, userId);
  if (membership === undefined) return { kind: 'not_found' };
  if (membership.role !== 'gm') return { kind: 'forbidden' };

  try {
    return await db.transaction(async (tx) => {
      // Serialize concurrent schedule attempts on the same campaign row.
      await tx
        .select({ id: campaigns.id })
        .from(campaigns)
        .where(eq(campaigns.id, campaignId))
        .for('update');

      const [stats] = await tx
        .select({
          maxNumber: sql<number>`(coalesce(max(${gameSessions.number}), 0))::int`,
          openCount: sql<number>`(count(*) filter (where ${gameSessions.status} in ('prepared', 'live', 'paused')))::int`,
        })
        .from(gameSessions)
        .where(eq(gameSessions.campaignId, campaignId));

      if ((stats?.openCount ?? 0) > 0) {
        return { kind: 'session_already_scheduled' };
      }

      const nextNumber = (stats?.maxNumber ?? 0) + 1;
      const [created] = await tx
        .insert(gameSessions)
        .values({
          campaignId,
          number: nextNumber,
          title: input.title,
          status: 'prepared',
          scheduledFor: new Date(input.scheduledFor),
          entryOpenedAt: null,
          createdAt: now,
          updatedAt: now,
        })
        .returning(GAME_SESSION_COLUMNS);

      if (created === undefined) throw new Error('game session insert returned no row');
      return { kind: 'ok', session: toGameSessionSummary(created) };
    });
  } catch (error) {
    if (isUniqueViolation(error, ONE_OPEN_INDEX) || isUniqueViolation(error, ONE_PREPARED_INDEX)) {
      return { kind: 'session_already_scheduled' };
    }
    throw error;
  }
}

export type UpdatePreparedSessionResult =
  | { readonly kind: 'ok'; readonly session: GameSessionSummary }
  | { readonly kind: 'not_found' }
  | { readonly kind: 'forbidden' }
  | { readonly kind: 'session_not_prepared' };

/**
 * Updates `title`, `scheduledFor` and/or `entryOpen` on a `prepared` or `paused` session belonging
 * to `campaignId` (S2 spec 5.1, domain D8). Only the active GM may call this.
 */
export async function updatePreparedSession(
  db: Executor,
  campaignId: string,
  sessionId: string,
  userId: string,
  patch: UpdateSessionRequest,
  now: Date,
): Promise<UpdatePreparedSessionResult> {
  const membership = await findActiveMembership(db, campaignId, userId);
  if (membership === undefined) return { kind: 'not_found' };
  if (membership.role !== 'gm') return { kind: 'forbidden' };

  const [existing] = await db
    .select(GAME_SESSION_COLUMNS)
    .from(gameSessions)
    .where(and(eq(gameSessions.id, sessionId), eq(gameSessions.campaignId, campaignId)))
    .limit(1);

  if (existing === undefined) return { kind: 'not_found' };
  if (!isEditableSessionStatus(existing.status)) return { kind: 'session_not_prepared' };

  const hasChanges =
    patch.title !== undefined || patch.scheduledFor !== undefined || patch.entryOpen !== undefined;

  if (!hasChanges) {
    return { kind: 'ok', session: toGameSessionSummary(existing) };
  }

  const updates: {
    title?: string;
    scheduledFor?: Date | null;
    entryOpenedAt?: Date | null;
    updatedAt: Date;
  } = { updatedAt: now };

  if (patch.title !== undefined) updates.title = patch.title;
  if (patch.scheduledFor !== undefined) {
    updates.scheduledFor = patch.scheduledFor === null ? null : new Date(patch.scheduledFor);
  }
  if (patch.entryOpen !== undefined) {
    updates.entryOpenedAt = patch.entryOpen ? now : null;
  }

  const [updated] = await db
    .update(gameSessions)
    .set(updates)
    .where(
      and(
        eq(gameSessions.id, sessionId),
        eq(gameSessions.campaignId, campaignId),
        inArray(gameSessions.status, EDITABLE_SESSION_STATUSES),
      ),
    )
    .returning(GAME_SESSION_COLUMNS);

  if (updated === undefined) return { kind: 'session_not_prepared' };
  return { kind: 'ok', session: toGameSessionSummary(updated) };
}
