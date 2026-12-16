import { LanguageSettings } from './components/LanguageSettings';
import { useChatGPTAccent } from '../shared/useChatGPTAccent';
import { useTheme } from '../shared/ThemeSelect';
import { SupportCard } from "../shared/SupportCard";
import { getReleaseCopy } from "../shared/i18n/release-copy";
import React, { useEffect, useState } from "react";
import { Navbar, DashboardSection } from "./components/Navbar";
import { GeneralSettings } from "./components/GeneralSettings";
import { ShortcutsGuide } from "./components/ShortcutsGuide";
import { FaqSection } from "./components/FaqSection";
import { getSettings, saveSettings, subscribeSettings } from "../shared/storage";
import { DEFAULT_SETTINGS } from "../shared/constants";
import { ExtensionSettings } from "../shared/types";
import { useTranslation } from "../shared/i18n";
import "./styles/options.css";

export const App: React.FC = () => {
  const [section, setSection] = useState<DashboardSection>("settings");
  const [settings, setSettings] = useState<ExtensionSettings>(DEFAULT_SETTINGS);
  useTheme(settings.theme);
  useChatGPTAccent();
  const { t } = useTranslation(settings.language);

  useEffect(() => subscribeSettings(setSettings), []);

  useEffect(() => {
    getSettings().then((loaded) => {
      setSettings(loaded);
    });

  }, []);

  const [saveError, setSaveError] = useState(false);
  const handleUpdateSettings = async (partial: Partial<ExtensionSettings>) => {
    try { const updated = await saveSettings(partial); setSettings(updated); setSaveError(false); }
    catch { setSaveError(true); }
  };

  return (
    <div className="dashboard-layout">
      <Navbar
        language={settings.language}
        currentSection={section}
        onSelectSection={setSection}
        theme={settings.theme}
        onThemeChange={theme => void handleUpdateSettings({ theme })}
        t={t}
      />

      {saveError && <p role="alert" style={{ padding: 12 }}>{getReleaseCopy(settings.language).savedError}</p>}
      <main className="dashboard-main">

        <header className="main-header">
          <div className="header-title-block">
            <h1>
              {section === "settings" && t.options.headers.preferencesTitle}
              {section === "languages" && t.options.general.languageTitle}
              {section === "shortcuts" && t.options.headers.shortcutsTitle}
              {section === "faq" && t.options.headers.faqTitle}
            </h1>
          </div>
        </header>

        {section === "settings" && <SupportCard language={settings.language} theme={settings.theme} />}
        {section === "settings" && (
          <GeneralSettings settings={settings} onUpdateSettings={handleUpdateSettings} t={t} />
        )}
        {section === "languages" && <LanguageSettings settings={settings} t={t} onUpdateSettings={handleUpdateSettings} />}
        {section === "shortcuts" && <ShortcutsGuide language={settings.language} t={t} />}
        {section === "faq" && <FaqSection t={t} language={settings.language} />}
      </main>
    </div>
  );
};
