import { Component, type ReactNode } from 'react';
import { useModalFocus } from '../utils/useModalFocus';

interface Props {
  children: ReactNode;
  onClose: () => void;
  message: string;
  closeLabel: string;
}

function ReaderError({ onClose, message, closeLabel }: Omit<Props, 'children'>) {
  const ref = useModalFocus();
  return (
    <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={message}
      className="fixed inset-0 z-50 grid place-items-center bg-slate-950/90 p-4 text-slate-100"
      onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); onClose(); } }}>
      <div className="max-w-md rounded-xl border border-white/15 bg-slate-900 p-5">
        <p role="alert">{message}</p>
        <button type="button" onClick={onClose}
          className="mt-4 min-h-10 rounded-lg bg-amber-400 px-4 font-semibold text-slate-950">{closeLabel}</button>
      </div>
    </div>
  );
}

export class ReaderErrorBoundary extends Component<Props, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  render() {
    const { children, ...fallback } = this.props;
    return this.state.failed ? <ReaderError {...fallback} /> : children;
  }
}
