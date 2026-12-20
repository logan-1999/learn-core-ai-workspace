import { AlertTriangle, Info } from 'lucide-react';
import './learn/learn.css';
import './ConfirmDialog.css';

interface ConfirmDialogProps {
  title: string;
  message: string;
  // Confirm/Cancel mode when both are given; a single-button "OK" dismissal
  // (used for reporting a result, replacing a plain window.alert) otherwise.
  confirmLabel?: string;
  onConfirm?: () => void;
  onClose: () => void;
  busy?: boolean;
  danger?: boolean;
}

export function ConfirmDialog({ title, message, confirmLabel, onConfirm, onClose, busy, danger }: ConfirmDialogProps) {
  return (
    <div className="learn-overlay confirm-dialog__overlay" onClick={onConfirm ? onClose : undefined}>
      <div className="learn-modal confirm-dialog" onClick={(e) => e.stopPropagation()}>
        <div className="confirm-dialog__icon">
          {danger ? <AlertTriangle size={18} /> : <Info size={18} />}
        </div>
        <h2 className="confirm-dialog__title">{title}</h2>
        <p className="confirm-dialog__message">{message}</p>
        <div className="confirm-dialog__actions">
          {onConfirm ? (
            <>
              <button type="button" className="confirm-dialog__button confirm-dialog__button--cancel" onClick={onClose} disabled={busy}>
                Cancel
              </button>
              <button
                type="button"
                className={`confirm-dialog__button ${danger ? 'confirm-dialog__button--danger' : 'confirm-dialog__button--primary'}`}
                onClick={onConfirm}
                disabled={busy}
              >
                {busy ? 'Working…' : confirmLabel}
              </button>
            </>
          ) : (
            <button type="button" className="confirm-dialog__button confirm-dialog__button--primary" onClick={onClose}>
              OK
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
