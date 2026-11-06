import { useRef, useState, type DragEvent } from 'react';

type Props = {
  kind: 'pdf' | 'image';
  multiple?: boolean;
  label: string;
  hint?: string;
  disabled?: boolean;
  onFiles: (files: File[]) => void;
};

const isPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name);
const isImage = (f: File) => /^image\/(jpeg|png|webp)$/.test(f.type) || /\.(jpe?g|png|webp)$/i.test(f.name);

export function FilePicker({ kind, multiple = false, label, hint, disabled, onFiles }: Props) {
  const [over, setOver] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const accept = kind === 'pdf' ? 'application/pdf,.pdf' : 'image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp';
  const matches = kind === 'pdf' ? isPdf : isImage;

  const take = (list: FileList | null) => {
    if (!list) return;
    const files = Array.from(list).filter(matches);
    if (files.length) onFiles(multiple ? files : files.slice(0, 1));
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setOver(false);
    if (!disabled) take(e.dataTransfer.files);
  };

  return (
    <div
      className={`drop${over ? ' over' : ''}`}
      onDragOver={(e) => {
        if (e.dataTransfer.types.includes('Files')) {
          e.preventDefault();
          setOver(true);
        }
      }}
      onDragLeave={() => setOver(false)}
      onDrop={onDrop}
    >
      <p className="drop-label">{label}</p>
      {hint && <p className="hint">{hint}</p>}
      <button type="button" disabled={disabled} onClick={() => input.current?.click()}>
        Choose {multiple ? 'files' : 'a file'}
      </button>
      <input
        ref={input}
        type="file"
        hidden
        accept={accept}
        multiple={multiple}
        onChange={(e) => {
          take(e.target.files);
          e.target.value = '';
        }}
      />
    </div>
  );
}
