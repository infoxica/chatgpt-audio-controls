import { expect, test } from 'bun:test';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';

// Exercise the installed script's batch and save logic. Substitute the listing
// editor at its DOM boundaries so these tests never contact Partner Center.
const script = readFileSync(new URL('../userscript/partner-center-search-terms.user.js', import.meta.url), 'utf8');
function fixture() {
  const storage = new Map(), checkpoints = [], events = new EventTarget();
  let persisted = [], edited = [], opens = 0;
  const ui = {
    open() { opens++; edited = [...persisted]; },
    commit(terms) { edited = [...terms]; },
    matches(terms) { return JSON.stringify(edited) === JSON.stringify(terms); },
    focus() { events.dispatchEvent(new Event('beforeunload')); },
    click() {},
    persist() { persisted = [...edited]; },
  };
  const start = script.indexOf('  const observer = new MutationObserver(addHelper);');
  expect(start).toBeGreaterThan(0);
  const api = runInNewContext(script.slice(0, start) + `
    detailsHeading = () => '';
    getTableRows = () => [{}];
    openLanguage = async () => ui.open();
    closeDetails = async () => {};
    termsMatch = terms => ui.matches(terms);
    replaceTerms = async language => {
      if (termsMatch(TERMS[language])) return false;
      ui.commit(TERMS[language]);
      return true;
    };
    scrollPage = async () => {};
    saveButton = () => ({click: () => ui.click()});
    focusControl = async () => ui.focus();
    return {run:updateAllListings, terms:TERMS, validate:validateTerms};
  })();`, {
    ui, window:events, document:{querySelector:()=>({})},
    location:{pathname:'/microsoftedge/71ac656c-8949-434b-be83-9d205e33c8d7/listings'},
    sessionStorage:{
      setItem(k,v) {storage.set(k,v); checkpoints.push(JSON.parse(v));},
      getItem:k=>storage.get(k), removeItem:k=>storage.delete(k),
    },
  });
  const batch = {labels:['English'],status:'running',index:0,lastCompleted:null};
  const status = {dataset:{}};
  return {api, ui, checkpoints, opens:()=>opens, run:()=>api.run(status,batch)};
}

test('every configured locale fits; a bad later locale stops the batch before editing English', async () => {
  const f = fixture();
  for (const key of Object.keys(f.api.terms)) expect(f.api.validate(key)).toHaveLength(7);
  f.api.terms.vi[0] = 'word '.repeat(22);
  await expect(f.run()).rejects.toThrow('vi');
  expect(f.opens()).toBe(0);
});

test('navigation before Save and a returned listing table cannot advance an unverified checkpoint', async () => {
  const f = fixture();
  f.ui.click = () => {
    expect(f.checkpoints.at(-1)).toMatchObject({phase:'saving', index:0, lastCompleted:null});
  };
  await expect(f.run()).rejects.toThrow('could not be verified');
  expect(f.opens()).toBe(2);
  expect(f.checkpoints.every(c => c.index === 0 && c.lastCompleted === null)).toBe(true);
  f.ui.click = () => f.ui.persist();
  await f.run();
  expect(f.opens()).toBe(4);
  expect(f.checkpoints.at(-1)).toMatchObject({index:1,lastCompleted:'English'});
});
