interface ResultData {
  url: string;
  meta: { title?: string };
  excerpt: string;
}

interface ResultHandle {
  data(): Promise<ResultData>;
}

interface Pagefind {
  search(term: string): Promise<{ results: ResultHandle[] }>;
}

interface Search {
  term: string;
  results: ResultHandle[];
}

const PAGEFIND_URL = '/pagefind/pagefind.js';
const BATCH_SIZE = 10;

function resultItem({ url, meta, excerpt }: ResultData) {
  const target = new URL(url, location.href);
  const heading = document.createElement('h2');
  heading.textContent = meta.title ?? target.pathname;
  if (target.origin === location.origin && target.pathname.startsWith('/posts/')) {
    const link = document.createElement('a');
    link.href = target.href;
    link.textContent = heading.textContent;
    heading.replaceChildren(link);
  }

  const snippet = document.createElement('p');
  for (const [index, part] of excerpt.split(/<mark>([\s\S]*?)<\/mark>/).entries()) {
    const text = part.replaceAll('&lt;', '<').replaceAll('&gt;', '>');
    if (index % 2 === 1) {
      const mark = document.createElement('mark');
      mark.textContent = text;
      snippet.append(mark);
    } else {
      snippet.append(text);
    }
  }
  const item = document.createElement('li');
  item.append(heading, snippet);
  return item;
}

function setupSearch(form: HTMLFormElement) {
  const input = form.querySelector<HTMLInputElement>('input[type="search"]');
  const clear = form.querySelector<HTMLButtonElement>('[data-clear]');
  const more = form.querySelector<HTMLButtonElement>('[data-more]');
  const status = form.querySelector<HTMLElement>('[role="status"]');
  const list = form.querySelector<HTMLUListElement>('.search-results');
  if (!input || !clear || !more || !status || !list) return;

  let timer: number | undefined;
  let current: Search | undefined;

  const appendResults = async (search: Search) => {
    const offset = list.childElementCount;
    const count = search.results.length;
    const summary = `${count} ${count === 1 ? 'result' : 'results'} for "${search.term}"`;
    more.setAttribute('aria-disabled', 'true');
    try {
      const batch = search.results.slice(offset, offset + BATCH_SIZE);
      const data = await Promise.all(batch.map((result) => result.data()));
      if (current !== search) return;
      const items = data.map(resultItem);
      list.append(...items);
      status.textContent = summary;
      if (document.activeElement === more) {
        (items[0]?.querySelector('a') ?? input).focus();
      }
      more.hidden = list.childElementCount === count;
    } catch {
      if (current !== search) return;
      status.textContent = offset === 0
        ? 'Could not load search results.'
        : `${summary}. Could not load more results.`;
      if (offset === 0) current = undefined;
    } finally {
      if (current === search) more.removeAttribute('aria-disabled');
    }
  };

  const runSearch = async (search: Search) => {
    try {
      const pagefind: Pagefind = await import(/* @vite-ignore */ PAGEFIND_URL);
      if (current !== search) return;
      const { results } = await pagefind.search(search.term);
      if (current !== search) return;
      search.results = results;
      await appendResults(search);
    } catch {
      if (current !== search) return;
      current = undefined;
      status.textContent = 'Search is unavailable. Refresh the page to try again.';
    }
  };

  const queueSearch = (term: string) => {
    if (term && current?.term === term) return;
    window.clearTimeout(timer);
    current = undefined;
    list.replaceChildren();
    more.hidden = true;
    more.removeAttribute('aria-disabled');
    const message = term ? 'Searching…' : '';
    if (status.textContent !== message) status.textContent = message;
    if (!term) return;
    const search: Search = { term, results: [] };
    current = search;
    timer = window.setTimeout(() => void runSearch(search), 150);
  };

  const clearQuery = () => {
    input.value = '';
    queueSearch('');
    input.focus();
  };

  form.addEventListener('submit', (event) => event.preventDefault());
  input.addEventListener('input', (event) => {
    if (!(event instanceof InputEvent && event.isComposing)) queueSearch(input.value.trim());
  });
  input.addEventListener('compositionstart', () => queueSearch(''));
  input.addEventListener('compositionend', () => queueSearch(input.value.trim()));
  input.addEventListener('keydown', (event) => {
    if (event.key !== 'Escape' || event.isComposing || !input.value) return;
    event.preventDefault();
    clearQuery();
  });
  clear.addEventListener('click', clearQuery);
  more.addEventListener('click', () => {
    if (current && !more.hasAttribute('aria-disabled')) void appendResults(current);
  });
  input.disabled = false;
  clear.disabled = false;
}

const form = document.querySelector<HTMLFormElement>('.post-search');
if (form) setupSearch(form);
