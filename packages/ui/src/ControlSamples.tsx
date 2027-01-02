import { SpecimenCard } from './SpecimenCard.js';
import { useState } from 'react';
import { Button } from './components.js';
import { Alert, FormError } from './Alert.js';
import { CheckCircle2, XCircle } from './icons.js';
import { Progress } from './Progress.js';
import { Slider, type SliderRange } from './Slider.js';
import { Switch } from './Switch.js';
import { Textarea } from './Textarea.js';
import { TimePicker, TimeRangePicker, type TimeRange } from './TimePicker.js';

const stack = { display: 'grid', gap: 16 };
const row = { display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 24 } as const;
const columns = { ...stack, gridTemplateColumns: 'repeat(auto-fit,minmax(min(100%, 360px),1fr))', gap: 32 };

export function ControlSamples() {
  const [time, setTime] = useState('22:42');
  const [seconds, setSeconds] = useState('');
  const [period, setPeriod] = useState<TimeRange>(['22:08:23', '22:30:00']);
  const [amount, setAmount] = useState(20);
  const [range, setRange] = useState<SliderRange>([36, 66]);
  const marks = [26, 56, 88].map((value) => ({ value, label: value + ' km' }));
  return (
    <>
      <SpecimenCard names={['Alert']} title="提示信息" testId="specimen-alert">
        <div style={stack}>
          <Alert>未单独指定环境模板的仓库将使用团队默认模板。</Alert>
          <Alert tone="success">工作已创建，执行节点已就绪。</Alert>
          <Alert tone="warning">本月已使用团队预算的 80%，请留意剩余额度。</Alert>
          <Alert type="error">同步失败，请检查插件凭据与目标表格的访问权限。</Alert>
          <Alert
            title="配置已更新"
            density="compact"
            closable
            action={
              <Button size="sm" onClick={() => setTime('22:42')}>
                恢复时间
              </Button>
            }
          >
            可继续编辑其他设置。
          </Alert>
          <FormError>请填写有效的时间。</FormError>
        </div>
      </SpecimenCard>
      <SpecimenCard names={['Switch']} title="开关" testId="specimen-switch">
        <div style={row}>
          <Switch aria-label="自动更新" />
          <Switch aria-label="自动保存" defaultChecked />
          <Switch aria-label="禁止同步" disabled />
          <Switch aria-label="强制检查" defaultChecked disabled />
          <Switch aria-label="正在保存" defaultChecked loading />
        </div>
      </SpecimenCard>
      <SpecimenCard names={['Textarea']} title="多行输入框" testId="specimen-textarea">
        <div style={columns}>
          <Textarea aria-label="输入说明" placeholder="请输入说明" />
          <Textarea aria-label="编辑说明" defaultValue="支持清空和调整高度" clearable maxLength={100} showCount />
          <Textarea aria-label="只读示例" disabled defaultValue="当前不可编辑" />
          <Textarea aria-label="校验示例" aria-invalid="true" clearable defaultValue="请补充配置说明" />
        </div>
      </SpecimenCard>
      <SpecimenCard names={['TimePicker', 'TimeRangePicker']} title="时间选择器" testId="specimen-time">
        <div style={row}>
          <TimePicker value={time} onValueChange={setTime} />
          <TimePicker seconds aria-label="精确到秒" value={seconds} onValueChange={setSeconds} />
          <TimeRangePicker value={period} onValueChange={setPeriod} />
          <TimePicker disabled aria-label="不可编辑" value={time} onValueChange={setTime} />
          <TimePicker invalid aria-label="校验示例" value={time} onValueChange={setTime} />
        </div>
      </SpecimenCard>
      <SpecimenCard names={['Slider']} title="滑动输入条" testId="specimen-slider">
        <div style={columns}>
          <div style={stack}>
            <Slider aria-label="数值" value={amount} onValueChange={setAmount} showBounds />
            <Slider aria-label="里程" value={amount} onValueChange={setAmount} marks={marks} />
            <Slider aria-label="带刻度" value={amount} onValueChange={setAmount} ticks={5} inputPosition="left" />
            <Slider
              aria-label="完成比例"
              value={amount}
              onValueChange={setAmount}
              startIcon={<XCircle />}
              endIcon={<CheckCircle2 />}
              inputPosition="right"
            />
            <Slider aria-label="锁定数值" disabled value={amount} onValueChange={setAmount} />
          </div>
          <div style={stack}>
            <Slider range aria-label="范围" value={range} onValueChange={setRange} showBounds />
            <Slider range aria-label="里程范围" value={range} onValueChange={setRange} marks={marks} />
            <Slider range aria-label="刻度范围" value={range} onValueChange={setRange} ticks={5} inputPosition="left" />
            <Slider range aria-label="输入范围" value={range} onValueChange={setRange} inputPosition="right" />
            <Slider range aria-label="锁定范围" disabled value={range} onValueChange={setRange} />
          </div>
        </div>
      </SpecimenCard>
      <SpecimenCard names={['Progress']} title="进度条" testId="specimen-progress">
        <div style={columns}>
          {(['default', 'large'] as const).map((size) => (
            <div key={size} style={{ ...stack, alignContent: 'start' }}>
              <Progress size={size} value={0} aria-label="未开始" display="percent" />
              <Progress size={size} value={40} aria-label="进行中" display="percent" />
              <Progress size={size} value={amount} color="green" aria-label="滑动输入条进度" display="percent" />
              <Progress size={size} value={100} aria-label="已完成" display="icon" />
              <Progress size={size} value={40} aria-label="失败" status="failed" display="icon" />
              <div style={{ ...row, gap: 8 }}>
                <Progress shape="circle" size={size} value={0} aria-label="未开始" display="percent" />
                <Progress shape="circle" size={size} value={25} aria-label="进行中" display="percent" />
                <Progress shape="circle" size={size} value={100} aria-label="已完成" />
                <Progress shape="circle" size={size} value={25} aria-label="失败" status="failed" />
              </div>
            </div>
          ))}
        </div>
      </SpecimenCard>
    </>
  );
}
