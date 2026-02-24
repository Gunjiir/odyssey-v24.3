"use client";

import { SelectSingle, SelectOption } from "./SelectSingle";

type LanguagePickerProps = {
  primary: string;
  secondary?: string | null;
  options: Array<SelectOption<string>>;
  onChange: (value: { primary: string; secondary?: string }) => void;
};

const noneOption: SelectOption<string> = { id: "", label: "Aucune" };

export const LanguagePicker = ({ primary, secondary, options, onChange }: LanguagePickerProps) => {
  const secondaryValue = secondary ?? "";
  return (
    <>
      <SelectSingle
        label="Langue principale"
        value={primary}
        options={options}
        onChange={(value) => {
          const nextSecondary = secondaryValue === value ? "" : secondaryValue;
          onChange({ primary: value, secondary: nextSecondary || undefined });
        }}
      />
      <SelectSingle
        label="Langue secondaire"
        value={secondaryValue}
        options={[noneOption, ...options]}
        onChange={(value) => {
          const resolved = value === primary ? "" : value;
          onChange({ primary, secondary: resolved || undefined });
        }}
      />
    </>
  );
};
