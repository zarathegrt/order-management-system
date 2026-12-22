import { useState } from "react";
import { IconEye, IconEyeOff } from "./Icons.jsx";

export default function PasswordField({
  id,
  label,
  value,
  onChange,
  error,
  placeholder = "Enter password",
  autoComplete = "current-password",
  disabled = false,
  hint,
}) {
  const [visible, setVisible] = useState(false);

  return (
    <div className="form-group">
      <label className="form-label" htmlFor={id}>
        {label}
      </label>
      <div className="password-input-wrap">
        <input
          id={id}
          type={visible ? "text" : "password"}
          className={`form-input password-input ${error ? "invalid" : ""}`}
          placeholder={placeholder}
          value={value}
          onChange={onChange}
          autoComplete={autoComplete}
          disabled={disabled}
        />
        <button
          type="button"
          className="password-toggle-btn"
          onClick={() => setVisible((prev) => !prev)}
          aria-label={visible ? "Hide password" : "Show password"}
          title={visible ? "Hide password" : "Show password"}
          disabled={disabled}
        >
          {visible ? <IconEyeOff /> : <IconEye />}
        </button>
      </div>
      {hint && !error && <span className="form-hint">{hint}</span>}
      {error && <span className="form-error">{error}</span>}
    </div>
  );
}
