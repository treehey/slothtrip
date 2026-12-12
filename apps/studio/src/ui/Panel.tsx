import type { ReactNode } from "react";
import { ModalOverlay, Modal, Dialog, Heading } from "react-aria-components";
import { Icon } from "./Icon.js";
export function Panel({
  title,
  onClose,
  children,
  locked = false
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
  locked?: boolean;
}) {
  return (
    <ModalOverlay
      isOpen
      isDismissable={!locked}
      isKeyboardDismissDisabled={locked}
      onOpenChange={(open) => {
        if (!open && !locked) onClose();
      }}
      className="overlay"
    >
      <Modal className="modal">
        <Dialog className="panel">
          <header className="row between">
            <Heading slot="title">{title}</Heading>
            <button className="plain" aria-label="关闭" disabled={locked} onClick={onClose}>
              <Icon name="close" />
            </button>
          </header>
          {children}
        </Dialog>
      </Modal>
    </ModalOverlay>
  );
}
