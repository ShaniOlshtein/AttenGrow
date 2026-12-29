import { useId } from "react";
import Plant, { FULL_BLOOM, SPECIES, SPECIES_HINT, SPECIES_NAME, Species } from "./Plant";

/** "Which plant this time?" - one of the four seeds. */
export default function SeedPicker({ value, onChange, recommended, legend = "איזה צמח בא לך לגדל הפעם?" }: {
  value: Species;
  onChange: (s: Species) => void;
  recommended?: Species;
  legend?: string;
}) {
  const name = useId();
  return (
    <fieldset className="seeds">
      <legend>{legend}</legend>
      <div className="seed-options">
        {SPECIES.map((s) => (
          <label key={s} className="seed-option">
            <input type="radio" name={name} value={s} checked={s === value} onChange={() => onChange(s)} />
            <span aria-hidden="true">
              <Plant level={FULL_BLOOM} species={s} size={44} />
            </span>
            <strong>{SPECIES_NAME[s]}</strong>
            <small>{s === recommended ? "מומלץ לתוכן הזה" : SPECIES_HINT[s]}</small>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
