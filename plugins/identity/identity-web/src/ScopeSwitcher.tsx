import { useFasrunLocale } from '@fasrun/ui';
import { messages } from './messages.js';
// Shared Organization & Team Scope Switcher for Workbench & Admin Console (SF-7 T008, D-2, D-8, 1.6 Figma 范围切换).
import { useEffect, useRef, useState } from 'react';
import type { FrontendSurface } from '@fasrun/frontend-plugin-api';
import type { AccessibleScopesResponse, ScopeOrganizationEntry } from '@fasrun/plugin-identity-common';
import { Button, Check, ChevronRight, ChevronsUpDown, Layers, X } from '@fasrun/ui';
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
          <button
            type="button"
            key={teamId ?? 'all'}
            data-testid={'scope-option-' + activeOrg.orgId + '-' + (teamId ?? 'all')}
            aria-pressed={teamId === currentTeamId}
            onClick={() => choose(teamId, activeOrg.orgId)}
          >
            <span>{name}</span>
            <small>{teamHint?.(teamId)}</small>
            {teamId === currentTeamId && <Check size={16} />}
          </button>
        ))}
        {(!account || availableOrgs.length > 1) && (
          <>
            <hr />
            <h3>{msg('切换所属组织')}</h3>
            {availableOrgs.map((o) => (
              <button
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
              </button>
            ))}
          </>
        )}
        {onCreateTeam && (
          <>
            <hr />
            <button
              className="fr-create-team"
              type="button"
              onClick={() => {
                setOpen(false);
                onCreateTeam();
              }}
            >
              {msg('+ 创建新团队 / 工作空间')}
            </button>
          </>
        )}
      </>
    ) : (
      <p>{msg('当前账号在此视图暂无可切换的授权范围。')}</p>
    ));
  return (
    <div
      style={account ? undefined : { position: 'relative', minWidth: 0 }}
      ref={wrapper}
      data-testid={prefix}
      className={account ? 'fr-account-scope' : undefined}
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
      {account ? (
        <button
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
        </button>
      ) : variant !== 'default' ? (
        <button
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
              <span className="workspace-avatar">{org[0]}</span>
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
        </button>
      ) : (
        <button
          type="button"
          data-testid="scope-switcher-trigger"
          aria-expanded={open}
          aria-haspopup="dialog"
          onClick={() => setOpen(!open)}
          style={{
            display: 'inline-flex',
            alignItems: 'center',
            flexWrap: 'wrap',
            maxWidth: '100%',
            gap: '8px',
            padding: '6px 12px',
            borderRadius: 'var(--fasrun-radius, 3px)',
            border: '1px solid var(--fasrun-color-border)',
            backgroundColor: 'var(--fasrun-color-surface-elevated)',
            color: 'var(--fasrun-color-text-primary)',
            fontSize: '13px',
            fontWeight: 500,
            cursor: 'pointer',
          }}
        >
          <Layers size={15} aria-hidden="true" />
          <span data-testid="scope-switcher-label">
            {activeOrg?.name ?? msg('选择组织')} / {activeTeam ? activeTeam.name : msg('全部团队')}
          </span>
          <span
            style={{
              fontSize: '11px',
              padding: '1px 6px',
              borderRadius: 'var(--fasrun-radius-full)',
              backgroundColor: 'var(--fasrun-color-info-bg)',
              color: 'var(--fasrun-color-info)',
            }}
          >
            {formatRoleListZh(activeRoles).split(' · ').map(msg).join(' · ')}
          </span>
        </button>
      )}

      {open && variant !== 'default' ? (
        <div
          role="dialog"
          aria-label={msg('切换组织与团队范围')}
          data-testid={prefix + '-popover'}
          className={account ? 'fr-team-flyout' : 'shell-pop fr-scope'}
        >
          {account ? <div className="fr-team-options">{options}</div> : options}
        </div>
      ) : open ? (
        <div
          role="dialog"
          aria-label={msg('切换组织与团队范围')}
          data-testid={prefix + '-popover'}
          style={{
            position: 'absolute',
            top: 'calc(100% + 6px)',
            left: 0,
            zIndex: 50,
            width: '340px',
            maxHeight: '70dvh',
            overflowY: 'auto',
            maxWidth: '90vw',
            borderRadius: 'var(--fasrun-radius, 3px)',
            border: '1px solid var(--fasrun-color-border)',
            backgroundColor: 'var(--fasrun-color-surface)',
            boxShadow: '0 10px 28px rgba(15, 23, 42, 0.16)',
            padding: 'var(--fasrun-space-3)',
            display: 'grid',
            gap: 'var(--fasrun-space-3)',
          }}
        >
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
            <strong style={{ fontSize: '13px', color: 'var(--fasrun-color-text-primary)' }}>
              {surface === 'admin'
                ? msg('管理控制台范围（仅列出有管理角色的范围）')
                : msg('工作范围切换（先选组织，再选团队）')}
            </strong>
            <Button variant="ghost" aria-label={msg('关闭范围切换器')} onClick={() => setOpen(false)}>
              <X size={14} aria-hidden="true" />
            </Button>
          </div>

          {availableOrgs.length === 0 ? (
            <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-muted)', padding: '8px' }}>
              {msg('当前账号在此视图暂无可切换的授权范围。')}
            </div>
          ) : (
            availableOrgs.map((org) => {
              const isOrgSelected = org.orgId === currentOrgId;
              return (
                <div
                  key={org.orgId}
                  data-scope-org-id={org.orgId}
                  style={{
                    border: '1px solid var(--fasrun-color-border)',
                    borderRadius: 'var(--fasrun-radius, 3px)',
                    padding: 'var(--fasrun-space-2)',
                    display: 'grid',
                    gap: '6px',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                    <span style={{ fontSize: '13px', fontWeight: 600, color: 'var(--fasrun-color-text-primary)' }}>
                      {org.name}
                    </span>
                    {org.orgRoles.length > 0 ? (
                      <span style={{ fontSize: '11px', color: 'var(--fasrun-color-text-muted)' }}>
                        {formatRoleListZh(org.orgRoles).split(' · ').map(msg).join(' · ')}
                      </span>
                    ) : null}
                  </div>

                  <div style={{ display: 'grid', gap: '4px' }}>
                    {org.allTeamsOption ? (
                      <button
                        type="button"
                        data-testid={`scope-option-${org.orgId}-all`}
                        aria-pressed={isOrgSelected && currentTeamId === null}
                        onClick={() => {
                          onSelectScope(org.orgId, null);
                          setOpen(false);
                        }}
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          padding: '6px 8px',
                          borderRadius: 'var(--fasrun-radius, 3px)',
                          border: 'none',
                          cursor: 'pointer',
                          textAlign: 'left',
                          fontSize: '12px',
                          backgroundColor:
                            isOrgSelected && currentTeamId === null
                              ? 'var(--fasrun-color-info-bg)'
                              : 'var(--fasrun-color-surface-elevated)',
                          color:
                            isOrgSelected && currentTeamId === null
                              ? 'var(--fasrun-color-info)'
                              : 'var(--fasrun-color-text-primary)',
                          fontWeight: isOrgSelected && currentTeamId === null ? 600 : 400,
                        }}
                      >
                        <span>
                          {msg('全部团队')} {isOrgSelected && teamHint?.(null)}
                        </span>
                        <span style={{ fontSize: '11px', opacity: 0.85 }}>
                          {org.orgRoles.length > 0
                            ? formatRoleListZh(org.orgRoles).split(' · ').map(msg).join(' · ')
                            : msg('跨团队视图')}
                        </span>
                      </button>
                    ) : null}

                    {org.teams.map((team) => {
                      const selected = isOrgSelected && currentTeamId === team.teamId;
                      return (
                        <button
                          key={team.teamId}
                          type="button"
                          data-testid={`scope-option-${org.orgId}-${team.teamId}`}
                          aria-pressed={selected}
                          onClick={() => {
                            onSelectScope(org.orgId, team.teamId);
                            setOpen(false);
                          }}
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                            padding: '6px 8px',
                            borderRadius: 'var(--fasrun-radius, 3px)',
                            border: 'none',
                            cursor: 'pointer',
                            textAlign: 'left',
                            fontSize: '12px',
                            backgroundColor: selected ? 'var(--fasrun-color-info-bg)' : 'transparent',
                            color: selected ? 'var(--fasrun-color-info)' : 'var(--fasrun-color-text-primary)',
                            fontWeight: selected ? 600 : 400,
                          }}
                        >
                          <span>
                            {team.name} {isOrgSelected && teamHint?.(team.teamId)}
                          </span>
                          <span style={{ fontSize: '11px', color: 'var(--fasrun-color-text-muted)' }}>
                            {formatRoleListZh(team.roles).split(' · ').map(msg).join(' · ')}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>
      ) : null}
    </div>
  );
}
