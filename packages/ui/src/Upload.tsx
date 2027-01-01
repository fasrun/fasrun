import { useState, useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { ImagePlus, Upload as UploadIcon, X, RotateCcw } from 'lucide-react';
import { Button } from './components.js';
import { Progress } from './Progress.js';
import { useFasrunLocale } from './locale.js';
export interface UploadFile {
  uid: string;
  name: string;
  originFileObj: File;
  status: 'ready' | 'uploading' | 'done' | 'error' | 'removed' | 'cancelled';
  percent: number;
  response?: unknown;
}
export interface UploadProps {
  children?: ReactNode;
  action?: string | ((file: File) => Promise<string>);
  customRequest?: (options: {
    file: File;
    signal: AbortSignal;
    onProgress: (percent: number) => void;
  }) => Promise<unknown>;
  name?: string;
  accept?: string;
  disabled?: boolean;
  multiple?: boolean;
  maxCount?: number;
  listType?: 'text' | 'picture-card';
  showUploadList?: boolean;
  className?: string;
  style?: CSSProperties;
  onChange?: (info: { file: UploadFile; fileList: UploadFile[] }) => void;
  onRemove?: (file: UploadFile) => boolean | void | Promise<boolean | void>;
  beforeUpload?: (file: File, files: File[]) => boolean | void | symbol | Promise<boolean | void | symbol>;
}
const LIST_IGNORE = Symbol('ignore');
function Thumbnail({ file }: { file: File }) {
  const [url, set] = useState<string>();
  useEffect(() => {
    const path = URL.createObjectURL(file);
    set(path);
    return () => URL.revokeObjectURL(path);
  }, [file]);
  return <img src={url} alt="" width={48} height={48} />;
}
function UploadRoot({
  children,
  action,
  customRequest,
  name = 'file',
  accept,
  disabled,
  multiple,
  maxCount = Infinity,
  listType = 'text',
  showUploadList = true,
  className,
  style,
  onChange,
  onRemove,
  beforeUpload,
}: UploadProps) {
  const input = useRef<HTMLInputElement>(null),
    requests = useRef(new Map<string, AbortController>()),
    latest = useRef<UploadFile[]>([]);
  const [files, set] = useState<UploadFile[]>([]);
  const en = useFasrunLocale() === 'en',
    serial = useRef(0);
  useEffect(() => {
    const pending = requests.current;
    return () => {
      pending.forEach((c) => c.abort());
      pending.clear();
    };
  }, []);
  function update(file: UploadFile) {
    const list = latest.current;
    const next =
      file.status === 'removed'
        ? list.filter((v) => v.uid !== file.uid)
        : list.some((v) => v.uid === file.uid)
          ? list.map((v) => (v.uid === file.uid ? file : v))
          : [...list, file];
    latest.current = next;
    set(next);
    onChange?.({ file, fileList: next });
  }
  function stop(item: UploadFile, status: 'removed' | 'cancelled') {
    requests.current.get(item.uid)?.abort();
    requests.current.delete(item.uid);
    update({ ...item, status });
  }
  async function remove(file: UploadFile) {
    if ((await onRemove?.(file)) !== false) stop(file, 'removed');
  }
  async function send(item: UploadFile, all: File[]) {
    const file = item.originFileObj,
      controller = new AbortController(),
      { signal } = controller;
    requests.current.set(item.uid, controller);
    const progress = (percent: number) => {
      if (!signal.aborted) update({ ...item, status: 'uploading', percent });
    };
    try {
      const approved = await beforeUpload?.(file, all);
      if (signal.aborted || approved === LIST_IGNORE) return;
      if (!latest.current.some((v) => v.uid === item.uid) && latest.current.length >= maxCount) {
        if (maxCount === 1 && latest.current[0]) stop(latest.current[0], 'removed');
        else return;
      }
      if (approved === false || (!action && !customRequest)) {
        update({ ...item, status: 'ready' });
        return;
      }
      progress(0);
      let response: unknown;
      if (customRequest) response = await customRequest({ file, signal, onProgress: progress });
      else {
        const url = typeof action === 'function' ? await action(file) : action;
        if (!url || signal.aborted) throw new Error('Missing upload destination');
        const body = new FormData();
        body.append(name, file);
        const res = await fetch(url, { method: 'POST', body, signal });
        if (!res.ok) throw new Error('Upload failed');
        response = await res.text();
      }
      if (!signal.aborted) update({ ...item, status: 'done', percent: 100, response });
    } catch {
      if (!signal.aborted) update({ ...item, status: 'error' });
    } finally {
      if (requests.current.get(item.uid) === controller) requests.current.delete(item.uid);
    }
  }
  const labels = en
    ? {
        ready: 'Selected',
        uploading: 'Uploading',
        error: 'Failed',
        done: 'Uploaded',
        cancelled: 'Cancelled',
        removed: 'Removed',
      }
    : {
        ready: '已选择',
        uploading: '上传中',
        error: '上传失败',
        done: '已上传',
        cancelled: '已取消',
        removed: '已移除',
      };
  return (
    <div className={['fr-upload', className].filter(Boolean).join(' ')} style={style}>
      <input
        ref={input}
        type="file"
        aria-label={en ? 'Choose files' : '选择文件'}
        hidden
        accept={accept}
        disabled={disabled}
        multiple={multiple}
        onChange={(e) => {
          const all = Array.from(e.target.files ?? []);
          e.target.value = '';
          for (const file of all.slice(0, maxCount))
            void send(
              { uid: String(++serial.current), originFileObj: file, name: file.name, status: 'ready', percent: 0 },
              all,
            );
        }}
      />
      <span
        onClick={() => {
          if (!disabled) input.current?.click();
        }}
      >
        {children ?? (
          <Button disabled={disabled} icon={listType === 'picture-card' ? <ImagePlus /> : <UploadIcon />}>
            {en ? 'Choose files' : '选择文件'}
          </Button>
        )}
      </span>
      {showUploadList &&
        files.map((f) => (
          <div key={f.uid} data-status={f.status}>
            {listType === 'picture-card' && f.originFileObj.type.startsWith('image/') && (
              <Thumbnail file={f.originFileObj} />
            )}
            <span>{f.name}</span>
            <small>{labels[f.status]}</small>
            {f.status === 'uploading' ? (
              <>
                <Progress percent={f.percent} aria-label={f.name} />
                <Button size="sm" disabled={disabled} onClick={() => stop(f, 'cancelled')}>
                  {en ? 'Cancel' : '取消'}
                </Button>
              </>
            ) : null}
            {(f.status === 'error' || f.status === 'cancelled') && (
              <Button
                size="sm"
                disabled={disabled}
                iconOnly
                icon={<RotateCcw />}
                aria-label={en ? 'Retry' : '重试'}
                onClick={() => void send(f, [f.originFileObj])}
              />
            )}
            <Button
              disabled={disabled}
              aria-label={(en ? 'Remove ' : '移除') + f.name}
              iconOnly
              size="sm"
              variant="rimless"
              onClick={() => void remove(f)}
            >
              <X size={14} />
            </Button>
          </div>
        ))}
    </div>
  );
}
export const Upload = Object.assign(UploadRoot, {
  LIST_IGNORE,
  Button: UploadRoot,
  Picture: (props: UploadProps) => <UploadRoot {...props} listType="picture-card" />,
});
