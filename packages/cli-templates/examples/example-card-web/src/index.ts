// Official Example 3: Frontend Workbench Card Plugin (SF-9 T002, D-2, R-platform-024.S1).
export interface WorkbenchCardInput {
  readonly orgName: string;
  readonly completedWorks: number;
  readonly pendingReviews: number;
}

export interface WorkbenchCardOutput {
  readonly cardId: string;
  readonly title: string;
  readonly metrics: readonly { readonly label: string; readonly value: string; readonly tabularNums: true }[];
}

export function renderCard(input: WorkbenchCardInput): WorkbenchCardOutput {
  return {
    cardId: 'example-card-web.release-card',
    title: `${input.orgName} · 发布就绪度`,
    metrics: [
      { label: '已完成工作', value: String(input.completedWorks), tabularNums: true },
      { label: '待评审项', value: String(input.pendingReviews), tabularNums: true },
    ],
  };
}
