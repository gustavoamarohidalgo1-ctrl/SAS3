import { FlaskConical } from "lucide-react";

export function DemoSafetyBanner() {
  return (
    <div className="demo-safety-banner" role="note">
      <span className="demo-safety-icon" aria-hidden="true">
        <FlaskConical size={17} />
      </span>
      <div>
        <strong>Entorno de demostración</strong>
        <span>
          Los datos se guardan únicamente en este navegador. No importes
          información personal o financiera real.
        </span>
      </div>
    </div>
  );
}
