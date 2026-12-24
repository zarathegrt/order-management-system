import { IconRadio, IconSend } from "./Icons.jsx";

export default function RoleToggle({
  value,
  onChange,
  disabled = false,
  ariaLabel = "Select account role",
}) {
  const isConsumer = value === "CONSUMER";

  return (
    <div
      className={`role-toggle ${isConsumer ? "is-consumer" : "is-producer"}`}
      role="radiogroup"
      aria-label={ariaLabel}
    >
      <span className="role-toggle-thumb" aria-hidden="true" />
      <button
        type="button"
        role="radio"
        aria-checked={!isConsumer}
        className={`role-toggle-btn ${!isConsumer ? "active" : ""}`}
        disabled={disabled}
        onClick={() => onChange("PRODUCER")}
      >
        <IconSend />
        <span>Producer</span>
      </button>
      <button
        type="button"
        role="radio"
        aria-checked={isConsumer}
        className={`role-toggle-btn ${isConsumer ? "active" : ""}`}
        disabled={disabled}
        onClick={() => onChange("CONSUMER")}
      >
        <IconRadio />
        <span>Consumer</span>
      </button>
    </div>
  );
}
