# 组件契约索引

- 导出与模式见 `packages/ui/src/index.ts`、`packages/ui/src/patterns/index.ts`。
- 包入口见 `packages/ui/package.json#exports`。变体与兼容值见 `packages/ui/src/variants.ts`。
- 主题见 `packages/ui/src/token-source.ts`，分层见 `packages/ui/src/tokens.ts`。
- 样例见 `packages/ui/src/specimen.tsx`，工程约束见 `docs/design-system-and-plugin-ui-contract.md`。

禁止新增已弃用的 NumberInput、UserAvatar、Modal、SlideOverDrawer。依次使用 Input.Number、Avatar、Dialog、Drawer。其他弃用项按公开导出与类型上的 @deprecated 指引处理，保留既有兼容入口。
