"use client";

import { useState } from "react";
import { selectClass } from "@/components/bits";
import { Input } from "@/components/ui/input";

const OTHER = "__other__";

/** A choice list that ends with "Other…": picking it lets the person type their own option. */
export function OtherSelect({
  options,
  value,
  onChange,
  name,
  placeholder = "Type the new option",
  ariaLabel,
}: {
  options: string[];
  value: string;
  onChange: (value: string) => void;
  name?: string;
  placeholder?: string;
  ariaLabel?: string;
}) {
  const known = options.includes(value) || value === "";
  const [typing, setTyping] = useState(!known);
  return (
    <div className="grid gap-1.5">
      <select
        aria-label={ariaLabel}
        className={selectClass}
        value={typing ? OTHER : value}
        onChange={(event) => {
          if (event.target.value === OTHER) {
            setTyping(true);
            onChange("");
          } else {
            setTyping(false);
            onChange(event.target.value);
          }
        }}
      >
        {value === "" && !typing ? <option value="">Choose</option> : null}
        {options.map((option) => (
          <option key={option} value={option}>
            {option}
          </option>
        ))}
        <option value={OTHER}>Other… add your own</option>
      </select>
      {typing ? <Input autoFocus placeholder={placeholder} value={value} onChange={(event) => onChange(event.target.value)} required aria-label={placeholder} /> : null}
      {name ? <input type="hidden" name={name} value={value} /> : null}
    </div>
  );
}
