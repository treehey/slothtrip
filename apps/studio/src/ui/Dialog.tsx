import { Dialog as AriaDialog, Modal, ModalOverlay, type DialogProps } from "react-aria-components";

export function Dialog(props: DialogProps) {
  return (
    <ModalOverlay className="trip-dialog-overlay">
      <Modal>
        <AriaDialog {...props} className={props.className ?? "trip-dialog"} />
      </Modal>
    </ModalOverlay>
  );
}
