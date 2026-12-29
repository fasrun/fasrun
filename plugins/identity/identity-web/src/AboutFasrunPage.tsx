// B20 "关于 Fasrun" read-only page accessible to all authenticated roles (SF-7 T008, D-2, D-8, R-identity-006.S2, 1.6 Figma).
import { useMemo, useState } from 'react';
import type { AboutFasrunResponse } from '@fasrun/plugin-identity-common';
import {
  FASRUN_EDITION,
  Card,
  CheckCircle2,
  FileText,
  Server,
  ShieldCheck,
  TabularNumber,
  AlertTriangle,
} from '@fasrun/ui';

export interface AboutFasrunPageProps {
  readonly about: AboutFasrunResponse;
}

export function AboutFasrunPage({ about }: AboutFasrunPageProps) {
  const [licenseFilter, setLicenseFilter] = useState('');

  const filteredLicenses = useMemo(() => {
    const q = licenseFilter.trim().toLowerCase();
    if (!q) return about.thirdPartyLicenses;
    return about.thirdPartyLicenses.filter(
      (item) => item.name.toLowerCase().includes(q) || item.license.toLowerCase().includes(q),
    );
  }, [about.thirdPartyLicenses, licenseFilter]);

  const supportedRange = about.nodeVersionPolicy.maxSupportedVersion
    ? `${about.nodeVersionPolicy.minSupportedVersion} ~ ${about.nodeVersionPolicy.maxSupportedVersion}`
    : `>= ${about.nodeVersionPolicy.minSupportedVersion}`;

  return (
    <div data-testid="page-about-fasrun" style={{ display: 'grid', gap: 'var(--fasrun-space-4)', maxWidth: '960px' }}>
      <header style={{ display: 'grid', gap: '4px' }}>
        <h1 style={{ margin: 0, fontSize: '22px', fontWeight: 700, color: 'var(--fasrun-color-text-primary)' }}>
          关于 {about.productName} {FASRUN_EDITION}
        </h1>
        <p style={{ margin: 0, fontSize: '13px', color: 'var(--fasrun-color-text-muted)' }}>
          只读版本、许可与本机执行节点兼容性信息（所有已登录角色均可查看）
        </p>
      </header>

      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
          gap: 'var(--fasrun-space-4)',
        }}
      >
        <Card title="产品与开源许可" subtitle="产品名仅采用纯文字标识，源码按 AGPL-3.0 开放">
          <dl style={{ margin: 0, display: 'grid', gap: '10px', fontSize: '13px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
              <dt style={{ color: 'var(--fasrun-color-text-muted)' }}>产品名称</dt>
              <dd style={{ margin: 0, fontWeight: 600 }}>
                {about.productName} {FASRUN_EDITION}
              </dd>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
              <dt style={{ color: 'var(--fasrun-color-text-muted)' }}>当前版本</dt>
              <dd style={{ margin: 0 }}>
                <TabularNumber value={about.productVersion} />
              </dd>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
              <dt style={{ color: 'var(--fasrun-color-text-muted)' }}>开源许可证</dt>
              <dd style={{ margin: 0, display: 'inline-flex', alignItems: 'center', gap: '4px', fontWeight: 600 }}>
                <ShieldCheck size={14} aria-hidden="true" />
                <span>{about.license}</span>
              </dd>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
              <dt style={{ color: 'var(--fasrun-color-text-muted)' }}>源代码仓库</dt>
              <dd style={{ margin: 0 }}>
                <a
                  href={about.sourceCodeUrl}
                  target="_blank"
                  rel="noreferrer"
                  style={{ color: 'var(--fasrun-color-accent)', textDecoration: 'underline' }}
                >
                  获取对应版本源码
                </a>
              </dd>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', gap: '12px' }}>
              <dt style={{ color: 'var(--fasrun-color-text-muted)' }}>官方文档</dt>
              <dd style={{ margin: 0 }}>
                <a
                  href={about.docsUrl}
                  target="_blank"
                  rel="noreferrer"
                  style={{ color: 'var(--fasrun-color-accent)', textDecoration: 'underline' }}
                >
                  {about.docsUrl}
                </a>
              </dd>
            </div>
          </dl>
        </Card>

        <Card title="本人执行节点与版本兼容" subtitle={`平台支持节点版本范围：${supportedRange}`}>
          {about.memberNodes.length === 0 ? (
            <p style={{ margin: 0, fontSize: '13px', color: 'var(--fasrun-color-text-muted)' }}>
              当前账号名下暂未登记个人执行节点。各组件版本与平台级升级请由平台管理员在「平台设置 → 版本与升级」查看。
            </p>
          ) : (
            <ul style={{ listStyle: 'none', margin: 0, padding: 0, display: 'grid', gap: '10px' }}>
              {about.memberNodes.map((node) => (
                <li
                  key={node.nodeId}
                  style={{
                    padding: '10px',
                    borderRadius: 'var(--fasrun-radius, 3px)',
                    border: '1px solid var(--fasrun-color-border)',
                    backgroundColor: 'var(--fasrun-color-surface-elevated)',
                    display: 'grid',
                    gap: '4px',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '6px',
                        fontWeight: 600,
                        fontSize: '13px',
                      }}
                    >
                      <Server size={14} aria-hidden="true" />
                      <span>{node.name}</span>
                    </span>
                    <span
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '4px',
                        fontSize: '12px',
                        padding: '2px 8px',
                        borderRadius: 'var(--fasrun-radius-full)',
                        backgroundColor: node.compatible
                          ? 'var(--fasrun-color-success-bg)'
                          : 'var(--fasrun-color-warning-bg)',
                        color: node.compatible ? 'var(--fasrun-color-success)' : 'var(--fasrun-color-warning)',
                      }}
                    >
                      {node.compatible ? (
                        <CheckCircle2 size={12} aria-hidden="true" />
                      ) : (
                        <AlertTriangle size={12} aria-hidden="true" />
                      )}
                      <span>{node.compatible ? '版本兼容' : '需升级'}</span>
                    </span>
                  </div>
                  <div style={{ fontSize: '12px', color: 'var(--fasrun-color-text-secondary)' }}>
                    节点版本：
                    <TabularNumber value={node.version} /> · 状态：{node.status}
                  </div>
                  {node.upgradeHint ? (
                    <div style={{ fontSize: '12px', color: 'var(--fasrun-color-warning)' }}>{node.upgradeHint}</div>
                  ) : null}
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      <Card
        title={`第三方开源组件许可清单（共 ${about.thirdPartyLicenses.length} 项）`}
        subtitle={`构建期自动生成于 ${about.thirdPartyLicensesGeneratedAt}`}
      >
        <div style={{ display: 'grid', gap: 'var(--fasrun-space-3)' }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '13px' }}>
            <FileText size={14} aria-hidden="true" />
            <span className="sr-only" style={{ position: 'absolute', width: '1px', height: '1px', overflow: 'hidden' }}>
              筛选开源组件
            </span>
            <input
              type="search"
              aria-label="筛选第三方开源组件或许可证"
              placeholder="按包名或许可证筛选（如 React、Apache-2.0、MIT）..."
              value={licenseFilter}
              onChange={(e) => setLicenseFilter(e.target.value)}
              style={{
                flex: 1,
                padding: '7px 10px',
                borderRadius: 'var(--fasrun-radius, 3px)',
                border: '1px solid var(--fasrun-color-border)',
                backgroundColor: 'var(--fasrun-color-surface)',
                color: 'var(--fasrun-color-text-primary)',
                fontSize: '13px',
              }}
            />
          </label>

          <div style={{ overflowX: 'auto' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '13px' }}>
              <thead>
                <tr style={{ borderBottom: '1px solid var(--fasrun-color-border)', textAlign: 'left' }}>
                  <th style={{ padding: '8px' }}>组件名称</th>
                  <th style={{ padding: '8px' }}>版本</th>
                  <th style={{ padding: '8px' }}>许可证</th>
                </tr>
              </thead>
              <tbody>
                {filteredLicenses.slice(0, 30).map((item) => (
                  <tr
                    key={`${item.name}@${item.version}`}
                    style={{ borderBottom: '1px solid var(--fasrun-color-border)' }}
                  >
                    <td style={{ padding: '8px', fontWeight: 500 }}>{item.name}</td>
                    <td style={{ padding: '8px' }}>
                      <TabularNumber value={item.version} />
                    </td>
                    <td style={{ padding: '8px', color: 'var(--fasrun-color-text-secondary)' }}>{item.license}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </Card>
    </div>
  );
}
