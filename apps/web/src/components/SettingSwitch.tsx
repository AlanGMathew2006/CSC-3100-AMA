import type { ReactNode } from "react";

// An on/off setting row on Profile (Budget alerts, Dark mode): the title and an optional line of
// detail on the left, the switch on the right. Clicking anywhere on the row flips it.
export function SettingSwitch({
  label,
  detail,
  checked,
  disabled = false,
  onChange,
}: {
  label: string;
  detail?: ReactNode;
  checked: boolean;
  disabled?: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="setting-card setting-switch">
      <span>
        <strong>{label}</strong>
        {detail && <small>{detail}</small>}
      </span>
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
    </label>
  );
}
