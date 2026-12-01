"use client";

import type { ComponentProps, ReactNode } from "react";
import { Field as SdkField, FieldDescription, FieldLabel } from "@ui-sdk/react/field";
import { Switch as SdkSwitch, SwitchThumb } from "@ui-sdk/react/switch";
import { fieldStyles } from "../field/field.styles";
import { focusRing, tv } from "../lib/tv";

const switchStyles = tv({
  slots: {
    row: "flex min-h-11 cursor-pointer items-center justify-between gap-4 py-2 text-ink",
    text: "flex flex-col gap-0.5",
    track: [
      "relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border-2 border-input bg-surface-muted",
      "transition-colors duration-(--duration-fast) motion-reduce:transition-none",
      "data-checked:border-action data-checked:bg-action",
      "data-disabled:cursor-not-allowed data-disabled:opacity-60",
      focusRing.default,
    ],
    thumb: [
      "size-5 translate-x-0.5 rounded-full bg-surface shadow-sm",
      "transition-transform duration-(--duration-fast) motion-reduce:transition-none",
      "data-checked:translate-x-5.5",
    ],
  },
});

export type SwitchProps = Omit<ComponentProps<typeof SdkSwitch>, "className" | "children"> & {
  label: ReactNode;
  description?: ReactNode;
};

/**
 * Switch: a setting that takes effect when it changes (the Staff Portal's
 * permission toggles, spec §15). The label names the setting and stays the
 * same in both states; the switch shows on or off.
 */
export function Switch({ label, description, ...props }: SwitchProps) {
  const s = switchStyles();
  const f = fieldStyles();
  return (
    <SdkField className={f.root()}>
      <FieldLabel className={s.row()}>
        <span className={s.text()}>
          <span className="font-semibold">{label}</span>
        </span>
        <SdkSwitch {...props} className={s.track()}>
          <SwitchThumb className={s.thumb()} />
        </SdkSwitch>
      </FieldLabel>
      {description ? <FieldDescription className={f.description({ class: "-mt-2" })}>{description}</FieldDescription> : null}
    </SdkField>
  );
}
