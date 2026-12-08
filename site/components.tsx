import { useEffect, useRef, useState, type ComponentPropsWithoutRef } from 'react';
import * as Accordion from '@radix-ui/react-accordion';
import * as Toggle from '@radix-ui/react-toggle';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import * as NavigationMenu from '@radix-ui/react-navigation-menu';
import { Slot } from '@radix-ui/react-slot';
import { ArrowUpRight, BookOpen, Check, ChevronDown, CircleHelp, Globe, Languages, LayoutDashboard, List, Menu, Minus, Moon, MousePointerClick, Play, Plus, Settings, ShieldCheck, Star, Sun, X } from 'lucide-react';
import { directionForLocale } from '../src/shared/i18n/direction';
import { consentKey, disableAnalytics, enableAnalytics, trackStoreClick, trackSupportClick } from './analytics';

export function Button({ asChild = false, variant = 'outline', className = '', ...props }: ComponentPropsWithoutRef<'button'> & {
  asChild?: boolean;
  variant?: 'outline' | 'primary' | 'link';
}) {
  const Component = asChild ? Slot : 'button';
  return <Component className={`ui-button ui-button-${variant} ${className}`} {...props} />;
}

export interface HeaderControlsProps {
  locale: string;
  languageLabel: string;
  themeLabel: string;
  closeLabel: string;
  options: { code: string; name: string; url: string }[];
}

export interface SiteNavigationProps {
  label: string;
  currentPath?: string;
  groups: { label: string; links: { label: string; href: string; description?: string; standaloneHeaderLink?: boolean }[] }[];
}

export function SiteNavigation({ label, groups, currentPath }: SiteNavigationProps) {
  const icons = [[Play, List, MousePointerClick, LayoutDashboard], [BookOpen, Settings, Globe, List], [CircleHelp, Star, ShieldCheck, ArrowUpRight]];
  const items = (group: SiteNavigationProps['groups'][number]) => group.links.map(link =>
    <DropdownMenu.Item asChild key={link.href}><a className="navigation-item" href={link.href} aria-current={currentPath === link.href ? "page" : undefined}>{link.label}</a></DropdownMenu.Item>);
  return <div className="site-navigation">
    <NavigationMenu.Root aria-label={label} className="desktop-navigation" delayDuration={100} skipDelayDuration={300}>
      <NavigationMenu.List className="mega-triggers">{groups.map((group, groupIndex) => <NavigationMenu.Item key={group.label} value={String(groupIndex)}>
        <NavigationMenu.Trigger className="navigation-trigger">{group.label}<ChevronDown size={14} aria-hidden="true" /></NavigationMenu.Trigger>
        <NavigationMenu.Content className="mega-content">
          <p className="mega-heading">{group.label}</p>
          <ul className="mega-links">{group.links.filter(link => !link.standaloneHeaderLink).map((link, index) => {
            const Icon = icons[groupIndex]?.[index] || ArrowUpRight;
            return <li key={link.href}><NavigationMenu.Link asChild><a className="mega-link" href={link.href} aria-current={currentPath === link.href ? "page" : undefined}>
              <span className="mega-icon"><Icon size={20} strokeWidth={1.6} aria-hidden="true" /></span>
              <span><span className="mega-link-title">{link.label}</span>{link.description && <span className="mega-description">{link.description}</span>}</span>
            </a></NavigationMenu.Link></li>;
          })}</ul>
        </NavigationMenu.Content>
      </NavigationMenu.Item>)}</NavigationMenu.List>
      <div className="mega-position"><NavigationMenu.Viewport className="mega-viewport" /></div>
    </NavigationMenu.Root>
    <nav aria-label={label} className="mobile-navigation"><DropdownMenu.Root>
      <DropdownMenu.Trigger className="navigation-trigger" aria-label={label}><Menu size={21} aria-hidden="true" /></DropdownMenu.Trigger>
      <DropdownMenu.Portal><DropdownMenu.Content className="navigation-menu" align="end" sideOffset={10} collisionPadding={12}>
        {groups.map(group => <DropdownMenu.Group key={group.label}><DropdownMenu.Label className="navigation-label">{group.label}</DropdownMenu.Label>{items(group)}</DropdownMenu.Group>)}
      </DropdownMenu.Content></DropdownMenu.Portal>
    </DropdownMenu.Root></nav>
  </div>;
}

export function HeaderControls({ locale, languageLabel, themeLabel, closeLabel, options }: HeaderControlsProps) {
  const [light, setLight] = useState(false);
  const themeKey = 'cgpt-audio-website-theme';
  const dialog = useRef<HTMLDialogElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const [languagesOpen, setLanguagesOpen] = useState(false);
  useEffect(() => {
    if (!languagesOpen || !dialog.current) return;
    const modal = dialog.current, previousOverflow = document.documentElement.style.overflow;
    modal.showModal(); document.documentElement.style.overflow = 'hidden';
    const desktop = matchMedia('(min-width:1001px)');
    const closeOnDesktop = () => { if (desktop.matches) setLanguagesOpen(false); };
    desktop.addEventListener('change', closeOnDesktop);
    return () => {
      desktop.removeEventListener('change', closeOnDesktop);
      modal.close(); document.documentElement.style.overflow = previousOverflow;
      if (!desktop.matches) trigger.current?.focus();
    };
  }, [languagesOpen]);
  useEffect(() => {
    let saved: string | null = null;
    try { saved = localStorage.getItem(themeKey); } catch { /* Storage can be disabled. */ }
    const hint = location.pathname === '/feedback' ? new URL(location.href).searchParams.get('theme') : null;
    const light = saved ? saved === 'light' : hint === 'light' || (hint === 'system' && matchMedia('(prefers-color-scheme: light)').matches);
    document.documentElement.dataset.theme = light ? 'light' : 'dark';
    setLight(light);
  }, []);
  return <div className="header-settings">
    <NavigationMenu.Root className="desktop-languages" aria-label={languageLabel} delayDuration={100}>
      <NavigationMenu.List className="mega-triggers"><NavigationMenu.Item>
        <NavigationMenu.Trigger id="locale" className="language-picker navigation-trigger" aria-label={`${languageLabel}: ${options.find(item => item.code === locale)?.name || locale}`} title={languageLabel}>
          <Languages size={20} strokeWidth={1.6} aria-hidden="true" /><ChevronDown className="language-chevron" size={14} aria-hidden="true" />
        </NavigationMenu.Trigger>
        <NavigationMenu.Content className="language-mega-content">
          <p className="mega-heading">{languageLabel}</p>
          <ul className="language-grid">{options.map(option => <li key={option.code}>
            <NavigationMenu.Link asChild active={option.code === locale}><a href={option.url} lang={option.code} className="language-grid-link">
              <span>{option.name}</span>{option.code === locale && <Check size={16} aria-hidden="true" />}
            </a></NavigationMenu.Link>
          </li>)}</ul>
        </NavigationMenu.Content>
      </NavigationMenu.Item></NavigationMenu.List>
      <div className="mega-position"><NavigationMenu.Viewport className="mega-viewport language-mega-viewport" /></div>
    </NavigationMenu.Root>
    <div className="mobile-languages">
      <button ref={trigger} id="locale-mobile" className="language-picker" aria-haspopup="dialog" aria-expanded={languagesOpen} aria-label={`${languageLabel}: ${options.find(item => item.code === locale)?.name || locale}`} onClick={() => setLanguagesOpen(true)}>
        <Languages size={20} strokeWidth={1.6} aria-hidden="true" />
      </button>
      <dialog ref={dialog} dir={directionForLocale(locale)} className="language-dialog" aria-labelledby="language-dialog-title" onKeyDown={event => {
        if (event.key !== 'Tab') return;
        const focusable = event.currentTarget.querySelectorAll<HTMLElement>('button,a[href]');
        const first = focusable[0], last = focusable[focusable.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
      }} onCancel={event => { event.preventDefault(); setLanguagesOpen(false); }}>
        <div className="language-dialog-header"><h2 id="language-dialog-title">{languageLabel}</h2><button autoFocus type="button" aria-label={closeLabel} onClick={() => setLanguagesOpen(false)}><X size={24} aria-hidden="true" /></button></div>
        <ul className="language-grid">{options.map(option => <li key={option.code}>
          <a href={option.url} lang={option.code} className="language-grid-link" aria-current={option.code === locale ? 'page' : undefined}>
            <span>{option.name}</span>{option.code === locale && <Check size={16} aria-hidden="true" />}
          </a>
        </li>)}</ul>
      </dialog>
    </div>
    <Toggle.Root asChild pressed={light} onPressedChange={next => {
      setLight(next);
      document.documentElement.dataset.theme = next ? 'light' : 'dark';
      try { localStorage.setItem(themeKey, next ? 'light' : 'dark'); } catch { /* Current-page appearance still changes. */ }
    }}>
      <Button id="theme-toggle" className="theme-toggle" aria-label={themeLabel} title={themeLabel}>
        <Sun className="sun" size={19} strokeWidth={1.6} aria-hidden="true" />
        <Moon className="moon" size={19} strokeWidth={1.6} aria-hidden="true" />
      </Button>
    </Toggle.Root>
  </div>;
}

export interface FaqAccordionProps { items: [string, string][] }

export function FaqAccordion({ items }: FaqAccordionProps) {
  return <Accordion.Root type="multiple" className="faq-accordion">
    {items.map(([question, answer], index) => <Accordion.Item className="faq-item" key={index} value={String(index)}>
      <Accordion.Header className="faq-heading">
        <Accordion.Trigger className="faq-trigger">
          <span>{question}</span>
          <span className="disclosure-icons">
            <Plus className="disclosure-open" size={20} strokeWidth={1.6} aria-hidden="true" />
            <Minus className="disclosure-close" size={20} strokeWidth={1.6} aria-hidden="true" />
          </span>
        </Accordion.Trigger>
      </Accordion.Header>
      <Accordion.Content className="faq-content" forceMount><p>{answer}</p></Accordion.Content>
    </Accordion.Item>)}
  </Accordion.Root>;
}

export interface ConsentBannerProps { title: string; body: string; accept: string; decline: string }

export function ConsentBanner({ title, body, accept, decline }: ConsentBannerProps) {
  const [open, setOpen] = useState(false);
  const panel = useRef<HTMLElement>(null);
  const focusOnOpen = useRef(false);
  useEffect(() => {
    let preference = '';
    try { preference = localStorage.getItem(consentKey) || ''; } catch { /* Ask without relying on storage. */ }
    setOpen(preference !== 'accepted' && preference !== 'declined');
    if (preference === 'accepted') enableAnalytics();
    const preferences = document.getElementById('analytics-preferences');
    const show = () => { focusOnOpen.current = true; setOpen(true); };
    preferences?.addEventListener('click', show);
    document.addEventListener('click', trackStoreClick);
    document.addEventListener('click', trackSupportClick);
    return () => {
      preferences?.removeEventListener('click', show);
      document.removeEventListener('click', trackStoreClick);
      document.removeEventListener('click', trackSupportClick);
    };
  }, []);
  useEffect(() => {
    if (open && focusOnOpen.current) panel.current?.focus();
  }, [open]);
  const choose = (allow: boolean) => {
    try { localStorage.setItem(consentKey, allow ? 'accepted' : 'declined'); } catch { /* Choice remains valid on this page. */ }
    if (allow) enableAnalytics(); else disableAnalytics();
    setOpen(false);
    if (focusOnOpen.current) document.getElementById('analytics-preferences')?.focus();
    focusOnOpen.current = false;
  };
  return <aside ref={panel} id="consent" role="region" aria-labelledby="consent-title" hidden={!open} tabIndex={-1}>
    <h2 id="consent-title">{title}</h2><p>{body}</p>
    <div className="links">
      <Button id="analytics-accept" variant="primary" onClick={() => choose(true)}>{accept}</Button>
      <Button id="analytics-decline" onClick={() => choose(false)}>{decline}</Button>
    </div>
  </aside>;
}
