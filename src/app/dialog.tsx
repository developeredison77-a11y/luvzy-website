import { createPortal } from 'react-dom';

/** Renders a modal on document.body; clicking the backdrop calls `onClick`. */
export function ModalPortal({ onClick, children }: { onClick: React.MouseEventHandler<HTMLDivElement>; children: React.ReactNode }) {
  return createPortal(<div className="modal-backdrop" role="presentation" onClick={onClick}>{children}</div>, document.body);
}
