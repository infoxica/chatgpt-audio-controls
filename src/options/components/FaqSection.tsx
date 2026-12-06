import { playbackFaq } from '../../shared/i18n/playback-faq';
import React, { useState } from "react";
import { ChevronDown, ChevronUp, HelpCircle } from "lucide-react";
import { TranslationSchema } from "../../shared/i18n";
import { getReleaseCopy } from '../../shared/i18n/release-copy';
import { polishCopy } from '../../shared/i18n/polish';

interface FaqItemProps {
  question: string;
  answer: React.ReactNode;
}

const FaqItem: React.FC<FaqItemProps> = ({ question, answer }) => {
  const [open, setOpen] = useState(false);

  return (
    <div className="faq-item">
      <button
        type="button"
        className="faq-header"
        aria-expanded={open}
        onClick={() => setOpen(!open)}
      >
        <span>{question}</span>
        {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
      </button>
      {open && <div className="faq-body">{answer}</div>}
    </div>
  );
};

interface FaqSectionProps {
  t: TranslationSchema;
  language?: string;
}

export const FaqSection: React.FC<FaqSectionProps> = ({ t, language }) => {
  const copy = getReleaseCopy(language);
  return (
    <div className="settings-section">
      <div className="card">
        <div className="card-title">
          <HelpCircle size={16} color="var(--accent)" />
          <span>{t.options.faq.title}</span>
        </div>

        <div style={{ marginTop: 8 }}>
          {playbackFaq(language).map(([question, answer]) => (
            <FaqItem key={question} question={question} answer={<p>{answer}</p>} />
          ))}
          <FaqItem
            question={t.options.faq.q1}
            answer={<p>{t.options.faq.a1}</p>}
          />

          <FaqItem
            question={t.options.faq.q2}
            answer={<p>{polishCopy(language).layoutDescription}</p>}
          />

          <FaqItem
            question={t.options.faq.q3}
            answer={<p>{copy.sourceFormat}</p>}
          />

          <FaqItem
            question={t.options.faq.q4}
            answer={<p>{copy.compactHelp}</p>}
          />

          <FaqItem
            question={t.options.faq.q5}
            answer={<p>{t.options.faq.a5}</p>}
          />

          <FaqItem
            question={t.options.faq.q6}
            answer={<p>{copy.privacyBody}</p>}
          />
        </div>
      </div>
    </div>
  );
};
