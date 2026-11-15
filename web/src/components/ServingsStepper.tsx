interface Props {
  servings: number;
  onChange: (n: number) => void;
}

/** The − / + control for how many servings a recipe is scaled to. */
export default function ServingsStepper({ servings, onChange }: Props) {
  return (
    <div className="flex items-center gap-2" role="group" aria-label="Servings">
      <button
        onClick={() => onChange(Math.max(1, servings - 1))}
        aria-label="Fewer servings"
        className="icon-pill h-8 w-8"
      >
        −
      </button>
      <span
        className="min-w-4 text-center text-[14px] font-semibold text-primary"
        aria-live="polite"
        aria-label={`${servings} servings`}
      >
        {servings}
      </span>
      <button
        onClick={() => onChange(servings + 1)}
        aria-label="More servings"
        className="icon-pill h-8 w-8"
      >
        +
      </button>
    </div>
  );
}
