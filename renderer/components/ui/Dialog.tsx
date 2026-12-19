import { useEffect, useId, useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "./Button";
import { cn } from "./cn";

interface DialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description?: string;
  children: ReactNode;
  footer?: ReactNode;
  className?: string;
  hideCloseButton?: boolean;
  dismissible?: boolean;
}

/**
 * Native modal <dialog> wrapper following modern top-layer accessibility rules:
 * no redundant role="dialog" / aria-modal, native Esc close, focus restoration,
 * and click-outside light-dismiss fallback.
 */
export function Dialog({
  open,
  onOpenChange,
  title,
  description,
  children,
  footer,
  className,
  hideCloseButton = false,
  dismissible = true,
}: DialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const descId = useId();
  const pressedOutsideRef = useRef(false);

  useEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  const isOutside = (clientX: number, clientY: number) => {
    const dialog = ref.current;
    if (!dialog) return false;
    const rect = dialog.getBoundingClientRect();
    return (
      clientX < rect.left ||
      clientX > rect.right ||
      clientY < rect.top ||
      clientY > rect.bottom
    );
  };

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      aria-describedby={description ? descId : undefined}
      {...({ closedby: dismissible ? "any" : "closerequest" } as Record<string, string>)}
      onClose={() => {
        if (ref.current) ref.current.returnValue = "";
        if (open) onOpenChange(false);
      }}
      onPointerDown={(e) => {
        if (!dismissible) return;
        pressedOutsideRef.current = isOutside(e.clientX, e.clientY);
      }}
      onPointerUp={(e) => {
        if (!dismissible) return;
        if (pressedOutsideRef.current && isOutside(e.clientX, e.clientY)) {
          ref.current?.close();
        }
        pressedOutsideRef.current = false;
      }}
      className={cn(
        "m-auto w-[min(460px,calc(100vw-32px))] rounded-xl border border-(--border-strong) bg-(--surface-elevated) text-(--text-primary) shadow-(--shadow-popover)",
        className,
      )}
    >
      <div className="flex items-start justify-between gap-4 border-b border-(--border) px-5 py-4">
        <div className="flex flex-col gap-1 min-w-0">
          <h1 id={titleId} className="text-[15px] font-semibold tracking-normal text-(--text-primary)">
            {title}
          </h1>
          {description && (
            <p id={descId} className="text-[13px] leading-5 text-(--text-secondary)">
              {description}
            </p>
          )}
        </div>
        {!hideCloseButton && (
          <Button
            variant="ghost"
            size="icon-sm"
            aria-label="Close dialog"
            onClick={() => ref.current?.close()}
            className="shrink-0 -me-1 -mt-1"
          >
            <X className="w-4 h-4" strokeWidth={1.75} />
          </Button>
        )}
      </div>

      <div className="px-5 py-4">{children}</div>

      {footer && (
        <div className="flex items-center justify-end gap-2 border-t border-(--border) px-5 py-3 bg-(--surface-sunken)/50 rounded-b-xl">
          {footer}
        </div>
      )}
    </dialog>
  );
}

interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: "danger" | "primary";
  onConfirm: () => void;
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel = "Cancel",
  tone = "danger",
  onConfirm,
}: ConfirmDialogProps) {
  return (
    <Dialog
      open={open}
      onOpenChange={onOpenChange}
      title={title}
      description={description}
      footer={
        <>
          <Button
            variant="secondary"
            size="sm"
            autoFocus={tone === "danger"}
            onClick={() => onOpenChange(false)}
          >
            {cancelLabel}
          </Button>
          <Button
            variant={tone === "danger" ? "danger" : "primary"}
            size="sm"
            autoFocus={tone !== "danger"}
            onClick={() => {
              onConfirm();
              onOpenChange(false);
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <p className="text-[13px] text-(--text-secondary) leading-5">
        This action takes effect immediately.
      </p>
    </Dialog>
  );
}
