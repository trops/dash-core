import React from "react";
import { ButtonIcon3, Modal } from "@trops/dash-react";
import { useConfigTokens } from "../../Dashboard/ConfigListRow";

/**
 * AiWindow — the small window of Settings › AI models' provider profiles
 * (DASH-369; drawings 10 and 11): a title with a close button, what's in it,
 * and its buttons. `over` is a window it opens on top of itself.
 */
export const AiWindow = ({
  title,
  testId,
  onClose,
  footer,
  over = null,
  children,
}) => {
  const { strong, hairline } = useConfigTokens();
  return (
    <Modal
      isOpen
      setIsOpen={(open) => !open && onClose()}
      width="w-full max-w-md"
      height="h-auto"
    >
      <section
        aria-label={title}
        data-testid={testId}
        className={`dr-modal-surface relative flex flex-col rounded-lg overflow-clip border ${hairline}`}
      >
        <div
          className={`flex flex-row items-center p-4 pr-12 border-b ${hairline}`}
        >
          <span className={`text-lg font-semibold min-w-0 ${strong}`}>
            {title}
          </span>
        </div>
        <div className="flex flex-col gap-4 p-4">{children}</div>
        <div
          className={`flex flex-row justify-end items-center gap-2 px-4 py-3 border-t ${hairline}`}
        >
          {footer}
        </div>
        {/* Last, so the window opens on its first field. */}
        <span className="absolute top-5 right-3">
          <ButtonIcon3 icon="xmark" ariaLabel="Close" onClick={onClose} />
        </span>
      </section>
      {over}
    </Modal>
  );
};
