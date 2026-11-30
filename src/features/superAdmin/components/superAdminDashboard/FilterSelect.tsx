"use client";

import styles from "./FilterSelect.module.css";

interface FilterSelectProps<T extends string> {
  value: T | null;
  options: readonly T[];
  // NoInfer : T vient des options, pas de labels (ROLE_LABELS contient aussi superAdmin)
  labels: Record<NoInfer<T>, string>;
  allLabel: string;
  ariaLabel: string;
  onChange: (value: T | null) => void;
  /** Texte visible à côté du menu (ex. « Rôle : ») ; sinon seul ariaLabel est lu */
  label?: string;
}

export function FilterSelect<T extends string>({
  value, options, labels, allLabel, ariaLabel, onChange, label,
}: FilterSelectProps<T>) {
  const select = (
    <select
      className={styles.select}
      aria-label={label ? undefined : ariaLabel}
      value={value ?? ""}
      // find() convertit la string en T typé, sans cast
      onChange={(e) => onChange(options.find((o) => o === e.target.value) ?? null)}
    >
      <option value="">{allLabel}</option>
      {options.map((option) => (
        <option key={option} value={option}>
          {labels[option]}
        </option>
      ))}
    </select>
  );

  // Avec un texte visible : le <label> enveloppe le menu, comme MemberFilter
  return label ? (
    <label className={styles.filter}>
      <span>{label}</span>
      {select}
    </label>
  ) : (
    select
  );
}