import type { CampaignMember } from '@searud/shared';
import { Badge } from '../ui/Badge';
import { Panel } from '../ui/Panel';
import { formatCampaignRole } from './labels';

export interface MembersSectionProps {
  members: ReadonlyArray<CampaignMember>;
}

/**
 * Active campaign roster (S1 spec, 6.5 / DP-04). Always displays the GM first; e-mail addresses
 * are rendered only when included by the server (GM or the member themselves).
 */
export function MembersSection({ members }: MembersSectionProps) {
  const ordered = [...members].sort((a, b) => {
    if (a.role === b.role) return 0;
    return a.role === 'gm' ? -1 : 1;
  });

  return (
    <Panel as="section" aria-labelledby="campaign-members-title" className="campaign-section">
      <div className="campaign-section__header">
        <h3 id="campaign-members-title" className="campaign-section__heading">
          Participantes
        </h3>
        <Badge tone="neutral" className="numeric">
          {ordered.length}
        </Badge>
      </div>

      <ul className="campaign-members__list">
        {ordered.map((member) => (
          <li key={member.userId} className="campaign-members__item">
            <div className="campaign-members__identity">
              <span className="campaign-members__name">{member.displayName}</span>
              {member.email !== undefined ? (
                <span className="campaign-members__email">{member.email}</span>
              ) : null}
            </div>
            <Badge tone={member.role === 'gm' ? 'ember' : 'neutral'}>
              {formatCampaignRole(member.role)}
            </Badge>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
