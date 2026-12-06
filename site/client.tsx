import { installImageViewer } from './image-viewer';
import { loadStoreStats } from './store-stats';
import { hydrateRoot } from 'react-dom/client';
import { SiteNavigation, type SiteNavigationProps } from './components';
import { HeaderControls, FaqAccordion, ConsentBanner, type HeaderControlsProps, type FaqAccordionProps, type ConsentBannerProps } from './components';

// Each locale embeds only its own translated component props, not every catalog.
function props<T>(id: string): T {
  return JSON.parse(document.getElementById(`${id}-props`)!.textContent!) as T;
}

hydrateRoot(document.getElementById('site-controls')!, <HeaderControls {...props<HeaderControlsProps>('site-controls')} />, { identifierPrefix: 'site-controls' });
hydrateRoot(document.getElementById('site-navigation')!, <SiteNavigation {...props<SiteNavigationProps>('site-navigation')} />, { identifierPrefix: 'site-navigation' });
const faq = document.getElementById('site-faq');
if (faq) hydrateRoot(faq, <FaqAccordion {...props<FaqAccordionProps>('site-faq')} />, { identifierPrefix: 'site-faq' });
const consent = document.getElementById('site-consent');
if (consent) hydrateRoot(consent, <ConsentBanner {...props<ConsentBannerProps>('site-consent')} />, { identifierPrefix: 'site-consent' });

installImageViewer();
const stats = document.querySelector<HTMLElement>('.store-stats');
if (stats) void loadStoreStats(stats);

const header = document.querySelector<HTMLElement>('.top');
if (header) {
  const measureHeader = () => document.documentElement.style.setProperty('--site-header-height', `${Math.ceil(header.getBoundingClientRect().height)}px`);
  new ResizeObserver(measureHeader).observe(header);
  measureHeader();
}

// Keep the visual and keyboard order identical when mobile navigation moves.
const navigation = document.getElementById('site-navigation');
const actions = navigation?.parentElement;
if (navigation && actions) {
  const mobileHeader = matchMedia('(max-width:1000px)');
  const orderHeader = () => mobileHeader.matches ? actions.append(navigation) : actions.prepend(navigation);
  mobileHeader.addEventListener('change', orderHeader); orderHeader();
}
