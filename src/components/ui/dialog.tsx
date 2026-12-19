"use client";
import * as Dialog from "@radix-ui/react-dialog";
import { useRef, type ReactNode } from "react";
import { X } from "lucide-react";
import { Button } from "./button";
import { cn } from "@/lib/format";

type Props = {
  title: string;
  description?: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
  compact?: boolean;
};
export function Modal({ title, description, children, onClose, wide, compact }: Props) {
  const previous = useRef<HTMLElement | null>(null);
  return (
    <Dialog.Root
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <Dialog.Portal>
        <Dialog.Overlay className="backdrop" />
        <Dialog.Content
          className={cn("dialog", wide && "wide", compact && "compact")}
          {...(!description ? { "aria-describedby": undefined } : {})}
          onOpenAutoFocus={(e) => {
            previous.current = document.activeElement as HTMLElement;
            e.preventDefault();
            (e.target as HTMLElement)
              .querySelector<HTMLElement>("h2")
              ?.focus({ preventScroll: true });
          }}
          onCloseAutoFocus={(e) => {
            e.preventDefault();
            if (previous.current?.isConnected) previous.current.focus({ preventScroll: true });
          }}
        >
          <div className="modal-head">
            <Dialog.Title tabIndex={-1}>{title}</Dialog.Title>
            <Dialog.Close asChild>
              <Button variant="ghost" size="icon" aria-label="닫기">
                <X />
              </Button>
            </Dialog.Close>
          </div>
          {description && <Dialog.Description className="muted">{description}</Dialog.Description>}
          {children}
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
export function Confirmation({
  title,
  description,
  action,
  onConfirm,
  onClose,
}: {
  title: string;
  description: string;
  action: string;
  onConfirm: () => void;
  onClose: () => void;
}) {
  return (
    <Modal compact title={title} description={description} onClose={onClose}>
      <div className="actions mt-6">
        <Button variant="outline" onClick={onClose}>
          취소
        </Button>
        <Button variant="danger" onClick={onConfirm}>
          {action}
        </Button>
      </div>
    </Modal>
  );
}
