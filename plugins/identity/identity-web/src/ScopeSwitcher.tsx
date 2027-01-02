import sheet from './ScopeSwitcher.module.css';
import {
  Avatar,
  Popover,
  Inline,
  Stack,
  useFasrunLocale,
  Button,
  Check,
  ChevronRight,
  ChevronsUpDown,
  Layers,
  X,
} from '@fasrun/ui';
import { messages } from './messages.js';
// Shared Organization & Team Scope Switcher for Workbench & Admin Console (SF-7 T008, D-2, D-8, 1.6 Figma 范围切换).
import { useEffect, useRef, useState } from 'react';
import type { FrontendSurface } from '@fasrun/frontend-plugin-api';
import type { AccessibleScopesResponse, ScopeOrganizationEntry } from '@fasrun/plugin-identity-common';
import { formatRoleListZh } from './role-labels.js';

export interface ScopeSwitcherProps {
  readonly teamHint?: (id: string | null) => string;
  readonly onCreateTeam?: () => void;
  readonly expanded?: boolean;
  readonly onExpandedChange?: (open: boolean) => void;
  readonly variant?: 'default' | 'workspace-card' | 'breadcrumb' | 'account';
  readonly collapsed?: boolean;
  readonly roleLabel?: string;
  readonly scopes: AccessibleScopesResponse;
  readonly surface: FrontendSurface;
  readonly currentOrgId: string;
  readonly currentTeamId: string | null;
  readonly onSelectScope: (orgId: string, teamId: string | null) => void;
}

export function ScopeSwitcher({
  teamHint,
  onCreateTeam,
  expanded,
  onExpandedChange,
  variant = 'default',
  collapsed,
  roleLabel,
  scopes,
  surface,
  currentOrgId,
  currentTeamId,
  onSelectScope,
}: ScopeSwitcherProps) {
  const locale = useFasrunLocale();
  const msg = messages(locale);
  const [localOpen, setLocalOpen] = useState(false);
  const open = expanded ?? localOpen;
  const setOpen = (value: boolean) => {
    setLocalOpen(value);
    onExpandedChange?.(value);
  };
  const availableOrgs: readonly ScopeOrganizationEntry[] =
    surface === 'admin' ? scopes.adminScopes : scopes.workbenchScopes;
  const activeOrg = availableOrgs.find((o) => o.orgId === currentOrgId) ?? availableOrgs[0];
  const activeTeam = activeOrg?.teams.find((t) => t.teamId === currentTeamId) ?? null;

  const activeRoles = activeTeam
    ? activeTeam.roles
    : activeOrg
      ? activeOrg.orgRoles.length > 0
        ? activeOrg.orgRoles
        : Array.from(new Set(activeOrg.teams.flatMap((t) => t.roles)))
      : [];

  const account = variant === 'account';
  const trigger = useRef<HTMLButtonElement>(null);
  const closeTimer = useRef<number | undefined>(undefined);
  const cancelClose = () => window.clearTimeout(closeTimer.current);
  useEffect(() => cancelClose, [open]);
  const card = variant === 'workspace-card';
  const wrapper = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!card || !open) return;
    const outside = (e: PointerEvent) => {
      if (e.target instanceof Node && !wrapper.current?.contains(e.target)) setOpen(false);
    };
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('keydown', escape);
    };
  }, [card, open]);
  const prefix = card ? 'sidebar-scope' : variant === 'breadcrumb' ? 'breadcrumb-scope' : 'scope-switcher';
  const org = activeOrg?.name ?? msg('选择组织'),
    team = activeTeam?.name ?? (activeOrg?.allTeamsOption ? msg('全部团队') : msg('选择团队'));
  const label = org + ' / ' + team;
  function choose(id: string | null, orgId = currentOrgId) {
    setOpen(false);
    onSelectScope(orgId, id);
  }
  const teams = activeOrg
    ? [...(activeOrg.allTeamsOption ? [{ teamId: null, name: msg('全部团队') }] : []), ...activeOrg.teams]
    : [];
  const options =
    open &&
    variant !== 'default' &&
    (activeOrg ? (
      <>
        {!account && <h3>{surface === 'admin' ? msg('切换团队视角') : msg('切换团队工作空间')}</h3>}
        {account && !teams.length && <p>{msg('暂无可切换的团队')}</p>}
        {teams.map(({ teamId, name }) => (
          <Button
            variant="rimless"
            embedded
            type="button"
            key={teamId ?? 'all'}
            data-testid={'scope-option-' + activeOrg.orgId + '-' + (teamId ?? 'all')}
            aria-pressed={teamId === currentTeamId}
            onClick={() => choose(teamId, activeOrg.orgId)}
          >
            <span>{name}</span>
            <small>{teamHint?.(teamId)}</small>
            {teamId === currentTeamId && <Check size={16} />}
          </Button>
        ))}
        {(!account || availableOrgs.length > 1) && (
          <>
            <hr />
            <h3>{msg('切换所属组织')}</h3>
            {availableOrgs.map((o) => (
              <Button
                variant="rimless"
                embedded
                key={o.orgId}
                type="button"
                data-scope-org-id={o.orgId}
                data-testid={
                  o.orgId !== activeOrg.orgId && o.allTeamsOption ? 'scope-option-' + o.orgId + '-all' : undefined
                }
                aria-pressed={currentOrgId === o.orgId}
                disabled={!o.allTeamsOption && !o.teams.length}
                onClick={() =>
                  choose(
                    o.orgId === currentOrgId ? currentTeamId : o.allTeamsOption ? null : (o.teams[0]?.teamId ?? null),
                    o.orgId,
                  )
                }
              >
                {o.name}
                {o.orgId === currentOrgId && <Check size={14} />}
              </Button>
            ))}
          </>
        )}
        {onCreateTeam && (
          <>
            <hr />
            <Button
              variant="rimless"
              embedded
              className="fr-create-team"
              type="button"
              onClick={() => {
                setOpen(false);
                onCreateTeam();
              }}
            >
              {msg('+ 创建新团队 / 工作空间')}
            </Button>
          </>
        )}
      </>
    ) : (
      <p>{msg('当前账号在此视图暂无可切换的授权范围。')}</p>
    ));
  return (
    <div
      ref={wrapper}
      data-testid={prefix}
      className={[account ? 'fr-account-scope' : undefined, !account && sheet['root']].filter(Boolean).join(' ')}
      onPointerEnter={account ? cancelClose : undefined}
      onPointerLeave={
        account
          ? (event) => {
              if (event.pointerType !== 'mouse' || window.innerWidth <= 815 || !open) return;
              if (event.currentTarget.querySelector('[role="dialog"]')?.contains(document.activeElement)) return;
              // Allow diagonal travel from the team row to the first or last option.
              cancelClose();
              closeTimer.current = window.setTimeout(() => setOpen(false), 220);
            }
          : undefined
      }
      onFocus={account ? cancelClose : undefined}
      onBlur={
        account || card
          ? (event) => {
              if (open && event.relatedTarget && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
            }
          : undefined
      }
      onKeyDown={
        account || card
          ? (event) => {
              if (open && (event.key === 'ArrowLeft' || event.key === 'Escape')) {
                event.preventDefault();
                event.stopPropagation();
                setOpen(false);
                trigger.current?.focus();
              }
            }
          : undefined
      }
    >
      <Popover
        placementMode="inline"
        trigger="manual"
        open={open}
        ariaLabel={msg('切换组织与团队范围')}
        testId={prefix + '-popover'}
        overlayClassName={variant === 'default' ? sheet['popover']! : account ? 'fr-team-flyout' : 'shell-pop fr-scope'}
        content={
          variant !== 'default' ? (
            account ? (
              <div className="fr-team-options">{options}</div>
            ) : (
              options
            )
          ) : (
            <>
              <Inline gap="0" justify="space-between" align="center">
                <strong className={sheet['name']}>
                  {surface === 'admin'
                    ? msg('配置中心范围（仅列出有管理角色的范围）')
                    : msg('工作范围切换（先选组织，再选团队）')}
                </strong>
                <Button variant="ghost" aria-label={msg('关闭范围切换器')} onClick={() => setOpen(false)}>
                  <X size={14} aria-hidden="true" />
                </Button>
              </Inline>

              {availableOrgs.length === 0 ? (
                <div className={sheet['caption']}>{msg('当前账号在此视图暂无可切换的授权范围。')}</div>
              ) : (
                availableOrgs.map((org) => {
                  const isOrgSelected = org.orgId === currentOrgId;
                  return (
                    <div key={org.orgId} data-scope-org-id={org.orgId} className={sheet['panel']}>
                      <Inline gap="2" justify="space-between" align="center">
                        <span className={sheet['organization']}>{org.name}</span>
                        {org.orgRoles.length > 0 ? (
                          <span className={sheet['scopeMeta']}>
                            {formatRoleListZh(org.orgRoles).split(' · ').map(msg).join(' · ')}
                          </span>
                        ) : null}
                      </Inline>

                      <Stack gap="1">
                        {org.allTeamsOption ? (
                          <Button
                            variant="rimless"
                            embedded
                            type="button"
                            data-testid={`scope-option-${org.orgId}-all`}
                            aria-pressed={isOrgSelected && currentTeamId === null}
                            onClick={() => {
                              onSelectScope(org.orgId, null);
                              setOpen(false);
                            }}
                            className={[sheet['team'], isOrgSelected && currentTeamId === null && sheet['selected']]
                              .filter(Boolean)
                              .join(' ')}
                          >
                            <span>
                              {msg('全部团队')} {isOrgSelected && teamHint?.(null)}
                            </span>
                            <span className={sheet['role']}>
                              {org.orgRoles.length > 0
                                ? formatRoleListZh(org.orgRoles).split(' · ').map(msg).join(' · ')
                                : msg('跨团队视图')}
                            </span>
                          </Button>
                        ) : null}

                        {org.teams.map((team) => {
                          const selected = isOrgSelected && currentTeamId === team.teamId;
                          return (
                            <Button
                              variant="rimless"
                              embedded
                              key={team.teamId}
                              type="button"
                              data-testid={`scope-option-${org.orgId}-${team.teamId}`}
                              aria-pressed={selected}
                              onClick={() => {
                                onSelectScope(org.orgId, team.teamId);
                                setOpen(false);
                              }}
                              className={[sheet['organizationEntry'], selected && sheet['selected']]
                                .filter(Boolean)
                                .join(' ')}
                            >
                              <span>
                                {team.name} {isOrgSelected && teamHint?.(team.teamId)}
                              </span>
                              <span className={sheet['scopeMeta']}>
                                {formatRoleListZh(team.roles).split(' · ').map(msg).join(' · ')}
                              </span>
                            </Button>
                          );
                        })}
                      </Stack>
                    </div>
                  );
                })
              )}
            </>
          )
        }
      >
        {account ? (
          <Button
            variant="rimless"
            embedded
            ref={trigger}
            type="button"
            role="menuitem"
            className="fr-team-trigger"
            data-testid={prefix + '-trigger'}
            aria-haspopup="dialog"
            aria-expanded={open}
            onPointerEnter={(event) => {
              if (event.pointerType === 'mouse' && window.innerWidth > 815) setOpen(true);
            }}
            onClick={() => setOpen(window.innerWidth > 815 || !open)}
            onKeyDown={(event) => {
              if (event.key !== 'ArrowRight') return;
              event.preventDefault();
              setOpen(true);
              requestAnimationFrame(() => {
                const list = trigger.current?.parentElement?.querySelector('[role="dialog"]');
                (
                  list?.querySelector<HTMLButtonElement>('button[aria-pressed="true"]:enabled') ??
                  list?.querySelector<HTMLButtonElement>('button:enabled')
                )?.focus();
              });
            }}
          >
            <small>{org}</small>
            <span>{team}</span>
            <ChevronRight size={16} />
          </Button>
        ) : variant !== 'default' ? (
          <Button
            variant="rimless"
            embedded
            type="button"
            ref={trigger}
            className={card ? 'workspace-card' : 'breadcrumb-parent'}
            data-testid={prefix + '-trigger'}
            aria-haspopup="dialog"
            aria-expanded={open}
            aria-label={collapsed ? label : undefined}
            onClick={() => setOpen(!open)}
          >
            <span aria-hidden="true" className="fr-sr" data-testid={prefix + '-label'}>
              {label}
            </span>
            {card ? (
              <>
                <Avatar decorative shape="square" size={32} content={org[0] ?? ''} color="blue" tooltipProps={false} />
                {!collapsed && (
                  <>
                    <span className="workspace-meta">
                      <span className="workspace-title">{team}</span>
                      <span className="workspace-sub-row">
                        <span className="workspace-sub">{org}</span>
                        <span className="role-mini-badge">
                          {roleLabel ?? formatRoleListZh(activeRoles).split(' · ').map(msg).join(' · ')}
                        </span>
                      </span>
                    </span>
                    <ChevronsUpDown size={14} />
                  </>
                )}
              </>
            ) : (
              <>
                {surface === 'admin' && !activeTeam ? org + ' · ' : ''}
                {team}
                <ChevronsUpDown size={12} />
              </>
            )}
          </Button>
        ) : (
          <Button
            variant="rimless"
            embedded
            type="button"
            data-testid="scope-switcher-trigger"
            aria-expanded={open}
            aria-haspopup="dialog"
            onClick={() => setOpen(!open)}
            className={sheet['scope-switcher-trigger']}
          >
            <Layers size={15} aria-hidden="true" />
            <span data-testid="scope-switcher-label">
              {activeOrg?.name ?? msg('选择组织')} / {activeTeam ? activeTeam.name : msg('全部团队')}
            </span>
            <span className={sheet['label']}>{formatRoleListZh(activeRoles).split(' · ').map(msg).join(' · ')}</span>
          </Button>
        )}
      </Popover>
    </div>
  );
}
