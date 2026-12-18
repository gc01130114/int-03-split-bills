interface AlertProps {
  kind: 'error' | 'success' | 'info';
  message: string;
  onDismiss?: () => void;
}

export function Alert({ kind, message, onDismiss }: AlertProps) {
  return (
    <div className={`alert alert-${kind}`} role="alert">
      <span>{message}</span>
      {onDismiss && (
        <button
          type="button"
          className="alert-close"
          onClick={onDismiss}
          aria-label="Dismiss message"
        >
          ×
        </button>
      )}
    </div>
  );
}
