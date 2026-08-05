import { useState, type CSSProperties } from "react";
import { ImagePlus, Palette, RotateCcw } from "lucide-react";
import {
  defaultWorkspaceBrand,
  loadWorkspaceBrand,
  saveWorkspaceBrand,
  type WorkspaceBrand,
} from "../../shared/lib/workspaceBrand";
import { scopedStorageKey, usePersistenceScope } from "../../shared/hooks/PersistenceScopeContext";

const acceptedLogoTypes = new Set(["image/png", "image/jpeg", "image/webp"]);

export function BrandCustomizationPanel() {
  const storageKey = scopedStorageKey("cobraclaro:workspace-brand", usePersistenceScope());
  const [brand, setBrand] = useState<WorkspaceBrand>(() => loadWorkspaceBrand(storageKey));
  const [message, setMessage] = useState("");

  const persist = (next: WorkspaceBrand) => {
    setBrand(next);
    saveWorkspaceBrand(next, storageKey);
    setMessage("Identidad visual actualizada.");
  };

  const uploadLogo = (file?: File) => {
    if (!file) return;
    if (!acceptedLogoTypes.has(file.type) || file.size > 500_000) {
      setMessage("Usa una imagen PNG, JPG o WebP de hasta 500 KB.");
      return;
    }
    const reader = new FileReader();
    reader.onload = () => persist({ ...brand, logoDataUrl: String(reader.result) });
    reader.readAsDataURL(file);
  };

  return (
    <section className="panel brand-customization">
      <div className="advanced-heading">
        <div>
          <span className="eyebrow">IDENTIDAD DE MARCA</span>
          <h2>Una experiencia que se siente tuya</h2>
        </div>
        <Palette />
      </div>
      <div className="brand-customization-layout">
        <div className="brand-form-grid">
          <label>
            Nombre del producto
            <input value={brand.productName} maxLength={32}
              onChange={(event) => setBrand({ ...brand, productName: event.target.value })}
              onBlur={() => persist({ ...brand, productName: brand.productName.trim() || defaultWorkspaceBrand.productName })} />
          </label>
          <label>
            Título del portal
            <input value={brand.portalTitle} maxLength={48}
              onChange={(event) => setBrand({ ...brand, portalTitle: event.target.value })}
              onBlur={() => persist({ ...brand, portalTitle: brand.portalTitle.trim() || defaultWorkspaceBrand.portalTitle })} />
          </label>
          <label>
            Color principal
            <span className="brand-color-control">
              <input type="color" value={brand.accent}
                aria-label="Color principal de la marca"
                onChange={(event) => persist({ ...brand, accent: event.target.value })} />
              <output>{brand.accent.toUpperCase()}</output>
            </span>
          </label>
          <label>
            Estilo visual
            <select value={brand.visualPreset} onChange={(event) => persist({
              ...brand,
              visualPreset: event.target.value as WorkspaceBrand["visualPreset"],
            })}>
              <option value="classic">Clásico</option>
              <option value="executive">Ejecutivo</option>
              <option value="contrast">Alto contraste</option>
            </select>
          </label>
          <label>
            Geometría
            <select value={brand.cornerStyle} onChange={(event) => persist({
              ...brand,
              cornerStyle: event.target.value as WorkspaceBrand["cornerStyle"],
            })}>
              <option value="soft">Suave</option>
              <option value="structured">Estructurada</option>
            </select>
          </label>
          <label className="brand-logo-upload">
            Logotipo opcional
            <span><ImagePlus size={16} /> Seleccionar imagen</span>
            <input type="file" accept="image/png,image/jpeg,image/webp"
              onChange={(event) => uploadLogo(event.target.files?.[0])} />
          </label>
          <label>
            Dominio personalizado
            <input value={brand.customDomain} maxLength={100} placeholder="pagos.tuempresa.com"
              onChange={(event) => setBrand({ ...brand, customDomain: event.target.value })}
              onBlur={() => persist({ ...brand, customDomain: brand.customDomain.trim() })} />
          </label>
          <label>
            Texto legal del portal
            <input value={brand.legalFooter} maxLength={180}
              onChange={(event) => setBrand({ ...brand, legalFooter: event.target.value })}
              onBlur={() => persist({ ...brand, legalFooter: brand.legalFooter.trim() })} />
          </label>
        </div>
        <div className="brand-live-preview" style={{ "--brand-preview": brand.accent } as CSSProperties}>
          <small>VISTA PREVIA</small>
          <div className="brand-preview-mark">
            {brand.logoDataUrl ? <img src={brand.logoDataUrl} alt="" /> : <span>CC</span>}
          </div>
          <strong>{brand.productName}</strong>
          <p>{brand.portalTitle}</p>
          <button type="button">Continuar al pago</button>
          <small className="brand-preview-domain">{brand.customDomain}</small>
        </div>
      </div>
      <footer className="brand-customization-footer">
        <small role="status">{message || "Los cambios se previsualizan en este dispositivo."}</small>
        <button className="ghost-button" type="button" onClick={() => persist(defaultWorkspaceBrand)}>
          <RotateCcw size={15} /> Restaurar identidad
        </button>
      </footer>
    </section>
  );
}
