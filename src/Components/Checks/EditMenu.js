import React, { useState } from "react";
import { Button2, DropdownPanel, MenuItem2 } from "@trops/dash-react";

/**
 * "Edit ▾" on a check of yours (DASH-350, mark 91): Change with AI… and
 * Edit it yourself. As Settings › Skills' "+ New skill ▾".
 *
 * @param {{ label: string, onClick: () => void }[]} items
 */
export const EditMenu = ({ items }) => {
  const [open, setOpen] = useState(false);
  return (
    <div className="relative" data-testid="check-edit-menu">
      <Button2 title="Edit ▾" size="sm" onClick={() => setOpen((v) => !v)} />
      <DropdownPanel
        isOpen={open}
        onClose={() => setOpen(false)}
        position="absolute right-0 top-full mt-1"
        align="right"
        width="w-56"
      >
        {items.map((item) => (
          <MenuItem2
            key={item.label}
            onClick={() => {
              setOpen(false);
              item.onClick();
            }}
          >
            {item.label}
          </MenuItem2>
        ))}
      </DropdownPanel>
    </div>
  );
};

export default EditMenu;
