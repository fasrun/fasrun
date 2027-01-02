// B20 "关于 Fasrun" read-only page accessible to all authenticated roles (SF-7 T008, D-2, D-8, R-identity-006.S2, 1.6 Figma).
import { useMemo, useState } from 'react';
import type { AboutFasrunResponse } from '@fasrun/plugin-identity-common';
import {
  DataTable,
  PageHeader,
  Descriptions,
  Link,
  Input,
  FASRUN_EDITION,
  Card,
  CheckCircle2,
  FileText,
  Server,
  ShieldCheck,
  TabularNumber,
  AlertTriangle,
} from '@fasrun/ui';
import styles from './AboutFasrunPage.module.css';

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
    <div data-testid="page-about-fasrun" className={styles.page}>
      <PageHeader
        title={
          <>
            关于 {about.productName} {FASRUN_EDITION}
          </>
        }
        subtitle="只读版本、许可与本机执行节点兼容性信息（所有已登录角色均可查看）"
      />

      <div className={styles.columns}>
        <Card title="产品与开源许可" subtitle="产品名仅采用纯文字标识，源码按 AGPL-3.0 开放">
          <Descriptions
            columns={1}
            items={[
              {
                label: '产品名称',
                value: (
                  <strong>
                    {about.productName} {FASRUN_EDITION}
                  </strong>
                ),
              },
              { label: '当前版本', value: <TabularNumber value={about.productVersion} /> },
              {
                label: '开源许可证',
                value: (
                  <>
                    <ShieldCheck size={14} aria-hidden="true" />
                    <span>{about.license}</span>
                  </>
                ),
              },
              {
                label: '源代码仓库',
                value: (
                  <Link href={about.sourceCodeUrl} target="_blank" rel="noreferrer">
                    获取对应版本源码
                  </Link>
                ),
              },
              {
                label: '官方文档',
                value: (
                  <Link href={about.docsUrl} target="_blank" rel="noreferrer">
                    {about.docsUrl}
                  </Link>
                ),
              },
            ]}
          />
        </Card>

        <Card title="本人执行节点与版本兼容" subtitle={`平台支持节点版本范围：${supportedRange}`}>
          {about.memberNodes.length === 0 ? (
            <p className={styles.empty}>
              当前账号名下暂未登记个人执行节点。各组件版本与平台级升级请由平台管理员在「平台设置 → 版本与升级」查看。
            </p>
          ) : (
            <ul className={styles.nodes}>
              {about.memberNodes.map((node) => (
                <li key={node.nodeId} className={styles.node}>
                  <div className={styles.summary}>
                    <span className={styles.machine}>
                      <Server size={14} aria-hidden="true" />
                      <span>{node.name}</span>
                    </span>
                    <span className={styles.status} data-compatible={node.compatible}>
                      {node.compatible ? (
                        <CheckCircle2 size={12} aria-hidden="true" />
                      ) : (
                        <AlertTriangle size={12} aria-hidden="true" />
                      )}
                      <span>{node.compatible ? '版本兼容' : '需升级'}</span>
                    </span>
                  </div>
                  <div className={styles.version}>
                    节点版本：
                    <TabularNumber value={node.version} /> · 状态：{node.status}
                  </div>
                  {node.upgradeHint ? <div className={styles.warning}>{node.upgradeHint}</div> : null}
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
        <div className={styles.licenses}>
          <label className={styles.search}>
            <FileText size={14} aria-hidden="true" />
            <span className={'sr-only ' + styles.accessible}>筛选开源组件</span>
            <Input
              type="search"
              aria-label="筛选第三方开源组件或许可证"
              placeholder="按包名或许可证筛选（如 React、Apache-2.0、MIT）..."
              value={licenseFilter}
              onChange={(e) => setLicenseFilter(e.target.value)}
              className={styles.filter}
            />
          </label>

          <DataTable
            rows={filteredLicenses.slice(0, 30)}
            rowKey={(item) => item.name + '@' + item.version}
            columns={[
              { key: 'name', title: '组件名称' },
              { key: 'version', title: '版本', render: (item) => <TabularNumber value={item.version} /> },
              { key: 'license', title: '许可证' },
            ]}
          />
        </div>
      </Card>
    </div>
  );
}
