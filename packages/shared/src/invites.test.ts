import { describe, expect, it } from 'vitest';
import {
  AcceptInviteResponseSchema,
  CampaignEmailInviteSchema,
  CreateEmailInviteRequestSchema,
  CreateInviteLinkRequestSchema,
  InviteLinkPreviewSchema,
  InviteLinkSchema,
  InviteStatusSchema,
  NotificationInviteSchema,
  NotificationsResponseSchema,
} from './index';

const validInviteId = 'f47ac10b-58cc-4372-a567-0e02b2c3d479';
const validCampaignId = '11111111-2222-4333-8444-555555555555';
const validIso = '2026-12-20T22:00:00.000Z';
const validCode22 = 'AbCdEfGhIjKlMnOpQrStUv';

describe('InviteStatusSchema', () => {
  it.each(['pending', 'accepted', 'declined', 'revoked'])('accepts %s', (status) => {
    expect(InviteStatusSchema.safeParse(status).success).toBe(true);
  });

  it.each([
    ['unknown status', 'expired'],
    ['uppercase', 'PENDING'],
    ['empty string', ''],
    ['null', null],
  ])('rejects %s', (_label, value) => {
    expect(InviteStatusSchema.safeParse(value).success).toBe(false);
  });
});

describe('CreateEmailInviteRequestSchema', () => {
  it('trims whitespace and lowercases valid addresses', () => {
    const mixedCase = `  ${'Player.One@example.com'.toUpperCase()}  `;
    expect(CreateEmailInviteRequestSchema.parse({ email: mixedCase })).toEqual({
      email: 'player.one@example.com',
    });
  });

  it('accepts an address at the 254-character limit and rejects 255 characters', () => {
    const exact254 = `${'a'.repeat(242)}@example.com`;
    expect(exact254).toHaveLength(254);
    expect(CreateEmailInviteRequestSchema.safeParse({ email: `  ${exact254}  ` }).success).toBe(
      true,
    );

    const over254 = `${'a'.repeat(243)}@example.com`;
    expect(over254).toHaveLength(255);
    expect(CreateEmailInviteRequestSchema.safeParse({ email: over254 }).success).toBe(false);
  });

  it.each([
    ['empty string', { email: '' }],
    ['whitespace only', { email: '    ' }],
    ['missing at-sign', { email: 'not-an-email' }],
    ['missing domain tld', { email: 'player@localhost' }],
    ['missing local part', { email: '@example.com' }],
    ['embedded space', { email: 'player one@example.com' }],
    ['non-string email', { email: 42 }],
    ['missing email field', {}],
  ])('rejects %s', (_label, value) => {
    expect(CreateEmailInviteRequestSchema.safeParse(value).success).toBe(false);
  });
});

describe('CampaignEmailInviteSchema', () => {
  const validInvite = {
    id: validInviteId,
    email: 'guest@example.com',
    status: 'pending' as const,
    createdAt: validIso,
  };

  it('accepts a valid invite', () => {
    expect(CampaignEmailInviteSchema.safeParse(validInvite).success).toBe(true);
  });

  it.each([
    ['invalid id', { ...validInvite, id: 'inv-1' }],
    ['invalid email', { ...validInvite, email: 'invalid' }],
    ['invalid status', { ...validInvite, status: 'cancelled' }],
    ['naive createdAt', { ...validInvite, createdAt: '2026-12-20T22:00:00' }],
  ])('rejects %s', (_label, value) => {
    expect(CampaignEmailInviteSchema.safeParse(value).success).toBe(false);
  });
});

describe('NotificationInviteSchema and NotificationsResponseSchema', () => {
  const validNotification = {
    id: validInviteId,
    campaignId: validCampaignId,
    campaignName: 'Sombras do Vale',
    ruleset: 'sotdl' as const,
    gmDisplayName: 'Mestre Baldo',
    createdAt: validIso,
  };

  it('accepts empty and populated notifications responses', () => {
    expect(NotificationInviteSchema.safeParse(validNotification).success).toBe(true);
    expect(
      NotificationInviteSchema.safeParse({ ...validNotification, ruleset: 'free' }).success,
    ).toBe(true);
    expect(NotificationsResponseSchema.safeParse({ invites: [] }).success).toBe(true);
    expect(NotificationsResponseSchema.safeParse({ invites: [validNotification] }).success).toBe(
      true,
    );
  });

  it.each([
    ['invalid campaignId', { ...validNotification, campaignId: '123' }],
    ['invalid ruleset', { ...validNotification, ruleset: 'other' }],
    ['missing gmDisplayName', { ...validNotification, gmDisplayName: undefined }],
    ['invalid createdAt', { ...validNotification, createdAt: '2026-12-20' }],
  ])('rejects %s', (_label, value) => {
    expect(NotificationInviteSchema.safeParse(value).success).toBe(false);
  });
});

describe('InviteLinkSchema', () => {
  it('accepts codes from 16 to 64 chars and nullable expiresAt', () => {
    expect(
      InviteLinkSchema.safeParse({
        code: 'a'.repeat(16),
        expiresAt: validIso,
        createdAt: validIso,
      }).success,
    ).toBe(true);
    expect(
      InviteLinkSchema.safeParse({
        code: validCode22,
        expiresAt: null,
        createdAt: validIso,
      }).success,
    ).toBe(true);
    expect(
      InviteLinkSchema.safeParse({
        code: 'a'.repeat(64),
        expiresAt: null,
        createdAt: validIso,
      }).success,
    ).toBe(true);
  });

  it.each([
    ['code shorter than 16 chars', { code: 'a'.repeat(15), expiresAt: null, createdAt: validIso }],
    ['code longer than 64 chars', { code: 'a'.repeat(65), expiresAt: null, createdAt: validIso }],
    [
      'naive expiresAt',
      { code: validCode22, expiresAt: '2026-12-27T22:00:00', createdAt: validIso },
    ],
    ['missing expiresAt', { code: validCode22, createdAt: validIso }],
  ])('rejects %s', (_label, value) => {
    expect(InviteLinkSchema.safeParse(value).success).toBe(false);
  });
});

describe('CreateInviteLinkRequestSchema', () => {
  it('defaults expiresInDays to 7 when body is omitted or empty and accepts 1..30 or null', () => {
    expect(CreateInviteLinkRequestSchema.parse(undefined)).toEqual({ expiresInDays: 7 });
    expect(CreateInviteLinkRequestSchema.parse({})).toEqual({ expiresInDays: 7 });
    expect(CreateInviteLinkRequestSchema.parse({ expiresInDays: undefined })).toEqual({
      expiresInDays: 7,
    });
    expect(CreateInviteLinkRequestSchema.parse({ expiresInDays: null })).toEqual({
      expiresInDays: null,
    });
    expect(CreateInviteLinkRequestSchema.parse({ expiresInDays: 1 })).toEqual({
      expiresInDays: 1,
    });
    expect(CreateInviteLinkRequestSchema.parse({ expiresInDays: 30 })).toEqual({
      expiresInDays: 30,
    });
  });

  it.each([
    ['null body', null],
    ['zero days', { expiresInDays: 0 }],
    ['negative days', { expiresInDays: -7 }],
    ['more than 30 days', { expiresInDays: 31 }],
    ['non-integer days', { expiresInDays: 7.5 }],
    ['string days', { expiresInDays: '7' }],
  ])('rejects %s', (_label, value) => {
    expect(CreateInviteLinkRequestSchema.safeParse(value).success).toBe(false);
  });
});

describe('InviteLinkPreviewSchema and AcceptInviteResponseSchema', () => {
  const validPreview = {
    code: validCode22,
    campaignId: validCampaignId,
    campaignName: 'Sombras do Vale',
    ruleset: 'sotdl' as const,
    gmDisplayName: 'Mestre Baldo',
    alreadyMember: false,
    expired: false,
  };

  it('accepts valid link previews and accept responses', () => {
    expect(InviteLinkPreviewSchema.safeParse(validPreview).success).toBe(true);
    expect(
      InviteLinkPreviewSchema.safeParse({
        ...validPreview,
        ruleset: 'free',
        alreadyMember: true,
        expired: true,
      }).success,
    ).toBe(true);

    expect(
      AcceptInviteResponseSchema.safeParse({ campaignId: validCampaignId, rejoined: false })
        .success,
    ).toBe(true);
    expect(
      AcceptInviteResponseSchema.safeParse({ campaignId: validCampaignId, rejoined: true }).success,
    ).toBe(true);
  });

  it.each([
    ['invalid campaignId', { ...validPreview, campaignId: 'bad' }],
    ['invalid ruleset', { ...validPreview, ruleset: 'invalid' }],
    ['non-boolean alreadyMember', { ...validPreview, alreadyMember: 'no' }],
    ['non-boolean expired', { ...validPreview, expired: 0 }],
  ])('InviteLinkPreviewSchema rejects %s', (_label, value) => {
    expect(InviteLinkPreviewSchema.safeParse(value).success).toBe(false);
  });

  it.each([
    ['invalid campaignId', { campaignId: 'not-uuid', rejoined: false }],
    ['non-boolean rejoined', { campaignId: validCampaignId, rejoined: 'true' }],
    ['missing rejoined', { campaignId: validCampaignId }],
  ])('AcceptInviteResponseSchema rejects %s', (_label, value) => {
    expect(AcceptInviteResponseSchema.safeParse(value).success).toBe(false);
  });
});
