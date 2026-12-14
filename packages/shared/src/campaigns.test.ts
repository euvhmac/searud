import { describe, expect, it } from 'vitest';
import {
  type CampaignDetail,
  CampaignDetailSchema,
  CampaignListResponseSchema,
  CampaignMemberSchema,
  CampaignRoleSchema,
  CampaignRulesConfigSchema,
  CampaignSummarySchema,
  CreateCampaignRequestSchema,
  DEFAULT_FREE_SETTINGS,
  DEFAULT_SOTDL_SETTINGS,
  FreeSettingsSchema,
  RulesetSchema,
  SotdlSettingsSchema,
  UpdateCampaignRequestSchema,
} from './index';

const validCampaignId = 'f47ac10b-58cc-4372-a567-0e02b2c3d479';
const validUserId = '11111111-2222-4333-8444-555555555555';
const validSessionId = '22222222-3333-4444-8555-666666666666';
const validInviteId = '33333333-4444-4555-8666-777777777777';
const validIso = '2026-12-20T22:00:00.000Z';
const validInviteCode = 'AbCdEfGhIjKlMnOpQrStUv';

const validNextSession = {
  id: validSessionId,
  number: 1,
  title: 'A Taverna da Cinza',
  status: 'prepared' as const,
  scheduledFor: validIso,
  entryOpenedAt: null,
};

const validGmMember = {
  userId: validUserId,
  displayName: 'Mestre Baldo',
  role: 'gm' as const,
  joinedAt: validIso,
  email: 'gm@example.com',
};

const validPlayerMember = {
  userId: '44444444-5555-4666-8777-888888888888',
  displayName: 'Aldo',
  role: 'player' as const,
  joinedAt: validIso,
};

describe('RulesetSchema and CampaignRoleSchema', () => {
  it.each(['sotdl', 'free'])('accepts ruleset %s', (ruleset) => {
    expect(RulesetSchema.safeParse(ruleset).success).toBe(true);
  });

  it.each(['dnd5e', 'SOTDL', '', null])('rejects invalid ruleset %s', (value) => {
    expect(RulesetSchema.safeParse(value).success).toBe(false);
  });

  it.each(['gm', 'player'])('accepts role %s', (role) => {
    expect(CampaignRoleSchema.safeParse(role).success).toBe(true);
  });

  it.each(['owner', 'GM', '', null])('rejects invalid role %s', (value) => {
    expect(CampaignRoleSchema.safeParse(value).success).toBe(false);
  });
});

describe('SotdlSettingsSchema and FreeSettingsSchema', () => {
  it('validates DEFAULT_SOTDL_SETTINGS and DEFAULT_FREE_SETTINGS and keeps them immutable', () => {
    expect(SotdlSettingsSchema.parse(DEFAULT_SOTDL_SETTINGS)).toEqual({
      startingLevel: 0,
      useCorruption: true,
      useInsanity: true,
      startingEquipment: 'standard',
      diagonalRule: 'one_square',
    });
    expect(Object.isFrozen(DEFAULT_SOTDL_SETTINGS)).toBe(true);

    expect(FreeSettingsSchema.parse(DEFAULT_FREE_SETTINGS)).toEqual({
      allowPlayerFreeRolls: true,
    });
    expect(Object.isFrozen(DEFAULT_FREE_SETTINGS)).toBe(true);
  });

  it('accepts all valid SotdlSettings boundary values', () => {
    for (const startingLevel of [0, 1, 2, 3]) {
      const result = SotdlSettingsSchema.safeParse({
        startingLevel,
        useCorruption: false,
        useInsanity: false,
        startingEquipment: 'gm_defined',
        diagonalRule: 'alternating_1_2',
      });
      expect(result.success).toBe(true);
    }
  });

  it.each([
    ['startingLevel below 0', { ...DEFAULT_SOTDL_SETTINGS, startingLevel: -1 }],
    ['startingLevel above 3', { ...DEFAULT_SOTDL_SETTINGS, startingLevel: 4 }],
    ['non-integer startingLevel', { ...DEFAULT_SOTDL_SETTINGS, startingLevel: 1.5 }],
    ['invalid startingEquipment', { ...DEFAULT_SOTDL_SETTINGS, startingEquipment: 'custom' }],
    ['invalid diagonalRule', { ...DEFAULT_SOTDL_SETTINGS, diagonalRule: 'euclidean' }],
    ['missing required field (no silent defaults)', { startingLevel: 0 }],
    ['empty object', {}],
    ['extra free-ruleset key', { ...DEFAULT_SOTDL_SETTINGS, allowPlayerFreeRolls: true }],
    ['free settings payload', DEFAULT_FREE_SETTINGS],
  ])('SotdlSettingsSchema rejects %s', (_label, value) => {
    expect(SotdlSettingsSchema.safeParse(value).success).toBe(false);
  });

  it.each([
    ['empty object (no silent defaults)', {}],
    ['non-boolean allowPlayerFreeRolls', { allowPlayerFreeRolls: 'true' }],
    ['extra sotdl key', { ...DEFAULT_FREE_SETTINGS, startingLevel: 0 }],
    ['sotdl settings payload', DEFAULT_SOTDL_SETTINGS],
  ])('FreeSettingsSchema rejects %s', (_label, value) => {
    expect(FreeSettingsSchema.safeParse(value).success).toBe(false);
  });
});

describe('CampaignRulesConfigSchema', () => {
  it('accepts matching ruleset and rulesetSettings pairs', () => {
    expect(
      CampaignRulesConfigSchema.safeParse({
        ruleset: 'sotdl',
        rulesetSettings: DEFAULT_SOTDL_SETTINGS,
      }).success,
    ).toBe(true);
    expect(
      CampaignRulesConfigSchema.safeParse({
        ruleset: 'free',
        rulesetSettings: DEFAULT_FREE_SETTINGS,
      }).success,
    ).toBe(true);
  });

  it.each([
    ['sotdl with free settings', { ruleset: 'sotdl', rulesetSettings: DEFAULT_FREE_SETTINGS }],
    ['free with sotdl settings', { ruleset: 'free', rulesetSettings: DEFAULT_SOTDL_SETTINGS }],
    [
      'sotdl with allowPlayerFreeRolls mixed in',
      {
        ruleset: 'sotdl',
        rulesetSettings: { ...DEFAULT_SOTDL_SETTINGS, allowPlayerFreeRolls: true },
      },
    ],
    [
      'free with startingLevel mixed in',
      { ruleset: 'free', rulesetSettings: { ...DEFAULT_FREE_SETTINGS, startingLevel: 0 } },
    ],
    ['sotdl with empty settings', { ruleset: 'sotdl', rulesetSettings: {} }],
    ['free with empty settings', { ruleset: 'free', rulesetSettings: {} }],
  ])('rejects cross-ruleset or invalid pair: %s', (_label, value) => {
    expect(CampaignRulesConfigSchema.safeParse(value).success).toBe(false);
  });
});

describe('CreateCampaignRequestSchema', () => {
  it('accepts valid sotdl and free payloads, trimming name/description and defaulting description', () => {
    const sotdl = CreateCampaignRequestSchema.parse({
      name: '  Sombras de Rûl  ',
      ruleset: 'sotdl',
      rulesetSettings: DEFAULT_SOTDL_SETTINGS,
    });
    expect(sotdl).toEqual({
      name: 'Sombras de Rûl',
      description: '',
      ruleset: 'sotdl',
      rulesetSettings: DEFAULT_SOTDL_SETTINGS,
    });

    const free = CreateCampaignRequestSchema.parse({
      name: 'AB',
      description: '  Crônicas livres  ',
      ruleset: 'free',
      rulesetSettings: { allowPlayerFreeRolls: false },
    });
    expect(free).toEqual({
      name: 'AB',
      description: 'Crônicas livres',
      ruleset: 'free',
      rulesetSettings: { allowPlayerFreeRolls: false },
    });
  });

  it('accepts name at 80 chars and description at 500 chars', () => {
    const parsed = CreateCampaignRequestSchema.parse({
      name: `  ${'a'.repeat(80)}  `,
      description: `  ${'b'.repeat(500)}  `,
      ruleset: 'free',
      rulesetSettings: DEFAULT_FREE_SETTINGS,
    });
    expect(parsed.name).toHaveLength(80);
    expect(parsed.description).toHaveLength(500);
  });

  it.each([
    [
      'name shorter than 2 chars',
      { name: 'A', ruleset: 'free', rulesetSettings: DEFAULT_FREE_SETTINGS },
    ],
    [
      'name shorter than 2 chars after trim',
      { name: '  A  ', ruleset: 'free', rulesetSettings: DEFAULT_FREE_SETTINGS },
    ],
    [
      'name over 80 chars',
      { name: 'a'.repeat(81), ruleset: 'free', rulesetSettings: DEFAULT_FREE_SETTINGS },
    ],
    [
      'description over 500 chars',
      {
        name: 'Campanha',
        description: 'b'.repeat(501),
        ruleset: 'free',
        rulesetSettings: DEFAULT_FREE_SETTINGS,
      },
    ],
    [
      'sotdl with allowPlayerFreeRolls',
      { name: 'Campanha', ruleset: 'sotdl', rulesetSettings: DEFAULT_FREE_SETTINGS },
    ],
    [
      'free with startingLevel',
      { name: 'Campanha', ruleset: 'free', rulesetSettings: DEFAULT_SOTDL_SETTINGS },
    ],
    [
      'sotdl with extra free field',
      {
        name: 'Campanha',
        ruleset: 'sotdl',
        rulesetSettings: { ...DEFAULT_SOTDL_SETTINGS, allowPlayerFreeRolls: false },
      },
    ],
    [
      'free with extra sotdl field',
      {
        name: 'Campanha',
        ruleset: 'free',
        rulesetSettings: { ...DEFAULT_FREE_SETTINGS, startingLevel: 1 },
      },
    ],
    ['missing rulesetSettings', { name: 'Campanha', ruleset: 'sotdl' }],
  ])('rejects %s', (_label, value) => {
    expect(CreateCampaignRequestSchema.safeParse(value).success).toBe(false);
  });
});

describe('UpdateCampaignRequestSchema', () => {
  it('accepts partial updates with valid SotDL or Free settings', () => {
    expect(UpdateCampaignRequestSchema.parse({})).toEqual({});
    expect(UpdateCampaignRequestSchema.parse({ name: '  Novo Nome  ' })).toEqual({
      name: 'Novo Nome',
    });
    expect(UpdateCampaignRequestSchema.parse({ description: '  Atualizada  ' })).toEqual({
      description: 'Atualizada',
    });
    expect(UpdateCampaignRequestSchema.parse({ rulesetSettings: DEFAULT_SOTDL_SETTINGS })).toEqual({
      rulesetSettings: DEFAULT_SOTDL_SETTINGS,
    });
    expect(UpdateCampaignRequestSchema.parse({ rulesetSettings: DEFAULT_FREE_SETTINGS })).toEqual({
      rulesetSettings: DEFAULT_FREE_SETTINGS,
    });
  });

  it.each([
    ['name too short', { name: 'X' }],
    ['name too short after trim', { name: '   X   ' }],
    ['name over 80 chars', { name: 'a'.repeat(81) }],
    ['description over 500 chars', { description: 'b'.repeat(501) }],
    ['empty rulesetSettings object', { rulesetSettings: {} }],
    ['partial sotdl settings', { rulesetSettings: { startingLevel: 1 } }],
    [
      'mixed sotdl and free settings',
      { rulesetSettings: { ...DEFAULT_SOTDL_SETTINGS, allowPlayerFreeRolls: true } },
    ],
  ])('rejects %s', (_label, value) => {
    expect(UpdateCampaignRequestSchema.safeParse(value).success).toBe(false);
  });
});

describe('CampaignMemberSchema, CampaignSummarySchema and CampaignListResponseSchema', () => {
  it('accepts members with and without optional email', () => {
    expect(CampaignMemberSchema.safeParse(validGmMember).success).toBe(true);
    expect(CampaignMemberSchema.safeParse(validPlayerMember).success).toBe(true);
  });

  it('rejects invalid member payloads', () => {
    expect(CampaignMemberSchema.safeParse({ ...validGmMember, userId: 'bad' }).success).toBe(false);
    expect(CampaignMemberSchema.safeParse({ ...validGmMember, email: 'bad-email' }).success).toBe(
      false,
    );
    expect(
      CampaignMemberSchema.safeParse({ ...validGmMember, joinedAt: '2026-12-20T22:00:00' }).success,
    ).toBe(false);
  });

  it('validates CampaignSummarySchema and CampaignListResponseSchema', () => {
    const summary = {
      id: validCampaignId,
      name: 'Sombras do Vale',
      description: 'Mesa semanal',
      ruleset: 'sotdl' as const,
      role: 'gm' as const,
      memberCount: 4,
      nextSession: validNextSession,
      createdAt: validIso,
    };

    expect(CampaignSummarySchema.safeParse(summary).success).toBe(true);
    expect(CampaignSummarySchema.safeParse({ ...summary, nextSession: null }).success).toBe(true);
    expect(CampaignListResponseSchema.safeParse({ campaigns: [] }).success).toBe(true);
    expect(CampaignListResponseSchema.safeParse({ campaigns: [summary] }).success).toBe(true);

    expect(CampaignSummarySchema.safeParse({ ...summary, memberCount: 0 }).success).toBe(false);
    expect(CampaignSummarySchema.safeParse({ ...summary, id: 'not-uuid' }).success).toBe(false);
  });
});

describe('CampaignDetailSchema', () => {
  const baseDetail = {
    id: validCampaignId,
    name: 'Sombras do Vale',
    description: 'Mesa semanal',
    role: 'gm' as const,
    memberCount: 2,
    nextSession: validNextSession,
    createdAt: validIso,
    rulesetLocked: false,
    members: [validGmMember, validPlayerMember],
    completedSessions: [],
  };

  it('accepts GM view for a sotdl campaign with pendingInvites and activeInviteLink', () => {
    const parsed: CampaignDetail = CampaignDetailSchema.parse({
      ...baseDetail,
      ruleset: 'sotdl',
      rulesetSettings: DEFAULT_SOTDL_SETTINGS,
      pendingInvites: [
        {
          id: validInviteId,
          email: 'friend@example.com',
          status: 'pending',
          createdAt: validIso,
        },
      ],
      activeInviteLink: {
        code: validInviteCode,
        expiresAt: validIso,
        createdAt: validIso,
      },
    });

    expect(parsed.ruleset).toBe('sotdl');
    if (parsed.ruleset === 'sotdl') {
      expect(parsed.rulesetSettings.startingLevel).toBe(0);
    }
    expect(parsed.pendingInvites).toHaveLength(1);
    expect(parsed.activeInviteLink?.code).toBe(validInviteCode);
  });

  it('accepts GM view with activeInviteLink null', () => {
    const result = CampaignDetailSchema.safeParse({
      ...baseDetail,
      ruleset: 'sotdl',
      rulesetSettings: DEFAULT_SOTDL_SETTINGS,
      pendingInvites: [],
      activeInviteLink: null,
    });
    expect(result.success).toBe(true);
  });

  it('accepts player view for a free campaign without GM-only fields', () => {
    const parsed: CampaignDetail = CampaignDetailSchema.parse({
      ...baseDetail,
      role: 'player',
      members: [{ ...validGmMember, email: undefined }, validPlayerMember],
      ruleset: 'free',
      rulesetSettings: DEFAULT_FREE_SETTINGS,
    });

    expect(parsed.ruleset).toBe('free');
    if (parsed.ruleset === 'free') {
      expect(parsed.rulesetSettings.allowPlayerFreeRolls).toBe(true);
    }
    expect(parsed.pendingInvites).toBeUndefined();
    expect(parsed.activeInviteLink).toBeUndefined();
  });

  it.each([
    [
      'sotdl with free settings',
      { ...baseDetail, ruleset: 'sotdl', rulesetSettings: DEFAULT_FREE_SETTINGS },
    ],
    [
      'free with sotdl settings',
      { ...baseDetail, ruleset: 'free', rulesetSettings: DEFAULT_SOTDL_SETTINGS },
    ],
    [
      'sotdl with extra allowPlayerFreeRolls',
      {
        ...baseDetail,
        ruleset: 'sotdl',
        rulesetSettings: { ...DEFAULT_SOTDL_SETTINGS, allowPlayerFreeRolls: true },
      },
    ],
    [
      'free with extra startingLevel',
      {
        ...baseDetail,
        ruleset: 'free',
        rulesetSettings: { ...DEFAULT_FREE_SETTINGS, startingLevel: 0 },
      },
    ],
    [
      'invalid activeInviteLink code length',
      {
        ...baseDetail,
        ruleset: 'free',
        rulesetSettings: DEFAULT_FREE_SETTINGS,
        activeInviteLink: { code: 'short', expiresAt: null, createdAt: validIso },
      },
    ],
  ])('rejects %s', (_label, value) => {
    expect(CampaignDetailSchema.safeParse(value).success).toBe(false);
  });
});
