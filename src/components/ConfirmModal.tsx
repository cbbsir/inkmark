import React, { useEffect } from "react";
import { AlertTriangle, X } from "lucide-react";
import { useAppStore } from "../store/useAppStore";

export const ConfirmModal: React.FC = () => {
  const dialog = useAppStore((s) => s.confirmDialog);
  const closeConfirmDialog = useAppStore((s) => s.closeConfirmDialog);

  useEffect(() => {
    if (!dialog) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        closeConfirmDialog();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [dialog, closeConfirmDialog]);

  if (!dialog) return null;

  const handleConfirm = () => {
    const action = dialog.onConfirm;
    closeConfirmDialog();
    void action();
  };

  return (
    <div
      className="inkmark-modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={dialog.title}
      onClick={closeConfirmDialog}
    >
      <div
        className="inkmark-modal inkmark-confirm-modal"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="inkmark-modal-header">
          <div className="inkmark-modal-title-group">
            {dialog.danger && (
              <AlertTriangle size={17} className="inkmark-confirm-danger-icon" />
            )}
            <h3>{dialog.title}</h3>
          </div>
          <button
            type="button"
            className="inkmark-icon-btn"
            aria-label="关闭"
            onClick={closeConfirmDialog}
          >
            <X size={16} />
          </button>
        </div>

        <p className="inkmark-modal-desc">{dialog.message}</p>

        <div className="inkmark-modal-actions">
          <button
            type="button"
            className="inkmark-btn-secondary"
            onClick={closeConfirmDialog}
          >
            {dialog.cancelLabel ?? "取消"}
          </button>
          <button
            type="button"
            className={dialog.danger ? "inkmark-btn-danger" : "inkmark-btn-primary"}
            onClick={handleConfirm}
            autoFocus
          >
            {dialog.confirmLabel ?? "确定"}
          </button>
        </div>
      </div>
    </div>
  );
};
