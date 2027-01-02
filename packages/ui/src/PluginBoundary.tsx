import { Component, type ReactNode } from 'react';
import { Alert } from './Alert.js';
import { Button, OverlayPortal } from './components.js';
import { useFasrunLocale } from './locale.js';

export interface PluginBoundaryProps {
  pluginId: string;
  pluginName: string;
  children: ReactNode;
}
function Failure({ name, retry }: { name: string; retry: () => void }) {
  const locale = useFasrunLocale();
  return (
    <Alert tone="danger" className="fr-plugin-error">
      <span>
        {
          {
            'zh-CN': '插件「' + name + '」渲染失败',
            'zh-TW': '外掛「' + name + '」顯示失敗',
            en: 'Could not render ' + name,
          }[locale]
        }
      </span>
      <Button size="sm" onClick={retry}>
        {{ 'zh-CN': '重试渲染', 'zh-TW': '重試顯示', en: 'Retry' }[locale]}
      </Button>
    </Alert>
  );
}
class RenderGuard extends Component<{ name: string; children: ReactNode }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  override render() {
    return this.state.failed ? (
      <Failure name={this.props.name} retry={() => this.setState({ failed: false })} />
    ) : (
      this.props.children
    );
  }
}
export function PluginBoundary({ pluginId, pluginName, children }: PluginBoundaryProps) {
  return (
    <div className="fr-plugin-slot" data-fasrun-plugin-boundary="true" data-plugin-id={pluginId}>
      <RenderGuard key={pluginId} name={pluginName}>
        <OverlayPortal>{children}</OverlayPortal>
      </RenderGuard>
    </div>
  );
}
