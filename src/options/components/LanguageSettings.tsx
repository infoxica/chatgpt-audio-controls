import { Check, Globe } from 'lucide-react';
import { SUPPORTED_LANGUAGES } from '../../shared/constants';
import { detectBrowserLanguage, type TranslationSchema } from '../../shared/i18n';
import type { ExtensionSettings } from '../../shared/types';

type Props = {
  settings: ExtensionSettings;
  t: TranslationSchema;
  onUpdateSettings: (patch: Partial<ExtensionSettings>) => void;
};

export function LanguageSettings({ settings, t, onUpdateSettings }: Props) {
  const detectedCode = detectBrowserLanguage();
  const detectedLangObj = SUPPORTED_LANGUAGES.find((l) => l.code === detectedCode);
  const currentLang = settings.language || "auto";

  return (
    <div className="settings-section">
      <div className="card">
        <div className="card-title">
          <Globe size={16} color="var(--accent)" />
          <span>{t.options.general.languageTitle}</span>
        </div>
        <p className="card-desc">
          {t.options.general.languageDesc}
        </p>

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(180px, 100%), 1fr))", gap: 8, marginTop: 8 }}>
          {SUPPORTED_LANGUAGES.map((lang) => {
            const isSelected = currentLang === lang.code;
            const isAuto = lang.code === "auto";

            return (
              <button
                key={lang.code}
                aria-pressed={isSelected}
                onClick={() => onUpdateSettings({ language: lang.code })}
                className={`btn-outline ${isSelected ? "active" : ""}`}
                style={{
                  borderColor: isSelected ? "var(--accent)" : undefined,
                  background: isSelected ? "var(--accent-light)" : undefined,
                  color: isSelected ? "var(--accent)" : undefined,
                  fontWeight: isSelected ? 700 : 500,
                  justifyContent: "space-between",
                  padding: "10px 12px",
                  height: "auto",
                  textAlign: "start",
                }}
              >
                <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
                  <span style={{ fontSize: 13 }}>{lang.nativeName}</span>
                  <span style={{ fontSize: 10.5, color: "var(--text-muted)", fontWeight: 400 }}>
                    {isAuto && detectedLangObj
                      ? `${t.options.general.languageDetected}: ${detectedLangObj.nativeName}`
                      : lang.label}
                  </span>
                </div>
                {isSelected && <Check size={14} color="var(--accent)" style={{ flexShrink: 0 }} />}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
