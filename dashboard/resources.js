// Read-only resource catalog. This page only fetches /api/resources (GET).
const COLLECTIONS = [
  {key: 'skills', title: 'Creative Skills'},
  {key: 'plugins', title: 'Plugins'},
  {key: 'video', title: 'Video resources'},
  {key: 'themes', title: 'Themes'},
  {key: 'templates', title: 'Templates'},
];
const collectionByKey = new Map(COLLECTIONS.map(item => [item.key, item]));
const state = {data: null, active: 'all', query: ''};
const nav = document.getElementById('resource-nav');
const filters = document.getElementById('resource-filters');
const sectionsRoot = document.getElementById('resource-sections');
const status = document.getElementById('resource-status');
const count = document.getElementById('resource-count');
const empty = document.getElementById('resource-empty');
const error = document.getElementById('resource-error');
const retry = document.getElementById('resource-retry');
const search = document.getElementById('resource-search');

function element(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

function validHref(href) {
  if (typeof href !== 'string' || !href.startsWith('/') || href.startsWith('//')) return false;
  try {
    const url = new URL(href, location.origin);
    return url.origin === location.origin && url.pathname === href.split(/[?#]/, 1)[0];
  } catch {
    return false;
  }
}

function validItem(item, key) {
  if (!item || typeof item !== 'object' || Array.isArray(item)) return false;
  if (!['id', 'name', 'description', 'href'].every(field => typeof item[field] === 'string')) return false;
  if (!item.id.trim() || !item.name.trim() || !validHref(item.href)) return false;
  const extraFields = {
    skills: ['category'], plugins: ['source'], themes: [], templates: ['kind'], video: ['kind'],
  }[key];
  if (!extraFields.every(field => typeof item[field] === 'string')) return false;
  if (key === 'video' && item.src !== undefined && (typeof item.src !== 'string' || !validHref(item.src))) return false;
  if (key === 'video' && item.seconds !== undefined && (typeof item.seconds !== 'number' || !Number.isFinite(item.seconds) || item.seconds < 0)) return false;
  return true;
}

function itemSearchText(item, key) {
  const labels = [item.id, item.name, item.description, item.href];
  if (key === 'skills') labels.push(item.category);
  if (key === 'plugins') labels.push(item.source);
  if (key === 'templates' || key === 'video') labels.push(item.kind);
  return labels.filter(Boolean).join(' ').toLocaleLowerCase();
}

function resourceCard(item, key) {
  const card = element('article', 'resource-card');
  if (key === 'video' && item.src) {
    const source = new URL(item.src, location.origin);
    if (source.pathname.startsWith('/gallery/') && /\.mp4$/i.test(source.pathname)) {
      const video = element('video', 'resource-media');
      video.src = item.src;
      video.controls = true;
      video.preload = 'none';
      video.playsInline = true;
      video.setAttribute('aria-label', item.name);
      card.append(video);
    }
  }
  const heading = element('h3', '', item.name);
  const description = element('p', 'resource-description', item.description);
  card.append(heading, description);

  const tags = [];
  if (key === 'skills' && item.category) tags.push(item.category);
  if (key === 'plugins' && item.source) tags.push(item.source);
  if ((key === 'templates' || key === 'video') && item.kind) tags.push(item.kind);
  if (key === 'video' && Number.isFinite(item.seconds)) tags.push(`${item.seconds} s`);
  if (tags.length) {
    const metadata = element('div', 'resource-meta');
    metadata.setAttribute('aria-label', 'Resource details');
    for (const tag of tags) metadata.append(element('span', 'resource-tag', tag));
    card.append(metadata);
  }

  const footer = element('div', 'resource-card-footer');
  const link = element('a', '', 'Open resource');
  link.href = item.href;
  footer.append(link);
  if (key === 'video' && item.src) {
    const source = new URL(item.src, location.origin);
    if (source.pathname.startsWith('/library/') && /\.(?:wav|mp3|m4a|ogg|aac)$/i.test(source.pathname)) {
      const preview = element('audio', 'resource-media');
      preview.src = item.src;
      preview.controls = true;
      preview.preload = 'none';
      preview.setAttribute('aria-label', item.name);
      card.append(preview);
    }
  }
  card.append(footer);
  return card;
}

function buildCatalog() {
  nav.replaceChildren();
  filters.replaceChildren();
  sectionsRoot.replaceChildren();
  const allItems = COLLECTIONS.flatMap(collection => state.data[collection.key].map(item => ({item, key: collection.key})));
  const navLinks = new Map();
  const collectionSections = new Map();

  for (const collection of COLLECTIONS) {
    const section = element('section', 'resource-section');
    section.id = `resources-${collection.key}`;
    section.dataset.collection = collection.key;
    const header = element('header');
    const heading = element('h2', '', collection.title);
    const sectionCount = element('span', 'section-count');
    sectionCount.setAttribute('aria-label', `${collection.title} result count`);
    header.append(heading, sectionCount);
    const grid = element('div', 'resource-grid');
    grid.setAttribute('role', 'list');
    for (const item of state.data[collection.key]) {
      const card = resourceCard(item, collection.key);
      card.setAttribute('role', 'listitem');
      card.dataset.search = itemSearchText(item, collection.key);
      grid.append(card);
    }
    section.append(header, grid);
    sectionsRoot.append(section);
    collectionSections.set(collection.key, {section, sectionCount, grid});

    const link = element('a');
    link.href = `#${section.id}`;
    link.dataset.collection = collection.key;
    const label = element('span', '', collection.title);
    const number = element('span', 'resource-nav-count', String(state.data[collection.key].length));
    number.setAttribute('aria-label', `${state.data[collection.key].length} resources`);
    link.append(label, number);
    link.addEventListener('click', () => setActive(collection.key));
    nav.append(link);
    navLinks.set(collection.key, {link, number});
  }

  for (const filter of [{key: 'all', title: 'All'}, ...COLLECTIONS.map(({key, title}) => ({key, title}))]) {
    const button = element('button', 'resource-filter', filter.title);
    button.type = 'button';
    button.dataset.filter = filter.key;
    button.setAttribute('aria-pressed', String(filter.key === state.active));
    button.addEventListener('click', () => setActive(filter.key));
    filters.append(button);
  }
  state.navLinks = navLinks;
  state.collectionSections = collectionSections;
  state.allItems = allItems;
  updateView();
}

function setActive(key) {
  if (key !== 'all' && !collectionByKey.has(key)) return;
  state.active = key;
  for (const button of filters.children) button.setAttribute('aria-pressed', String(button.textContent === (key === 'all' ? 'All' : collectionByKey.get(key).title)));
  updateView();
}

function updateView() {
  if (!state.data || !state.collectionSections) return;
  const query = state.query.trim().toLocaleLowerCase();
  let visibleTotal = 0;
  let collectionTotal = 0;
  for (const collection of COLLECTIONS) {
    const record = state.collectionSections.get(collection.key);
    const isActive = state.active === 'all' || state.active === collection.key;
    let matching = 0;
    for (const card of record.grid.children) {
      const visible = isActive && (!query || card.dataset.search.includes(query));
      card.hidden = !visible;
      if (visible) matching++;
    }
    record.section.hidden = matching === 0;
    record.sectionCount.textContent = `${matching} ${matching === 1 ? 'item' : 'items'}`;
    const navRecord = state.navLinks.get(collection.key);
    navRecord.number.textContent = String(matching);
    navRecord.link.classList.toggle('active', state.active === collection.key);
    navRecord.link.setAttribute('aria-current', state.active === collection.key ? 'location' : 'false');
    if (matching > 0) collectionTotal++;
    visibleTotal += matching;
  }
  for (const button of filters.children) button.setAttribute('aria-pressed', String(button.dataset.filter === state.active));
  count.textContent = `${visibleTotal} ${visibleTotal === 1 ? 'resource' : 'resources'}`;
  empty.hidden = visibleTotal !== 0;
  if (!visibleTotal) empty.textContent = query ? `No resources match “${state.query.trim()}”.` : 'No resources in this collection yet.';
  status.textContent = `Browse ${state.allItems.length} resources across ${COLLECTIONS.length} collections.`;
}

async function loadResources() {
  retry.disabled = true;
  retry.hidden = true;
  error.hidden = true;
  status.textContent = 'Loading resources…';
  try {
    const response = await fetch('/api/resources', {method: 'GET', headers: {Accept: 'application/json'}, credentials: 'same-origin'});
    if (!response.ok) throw new Error(`Resource request failed (${response.status}).`);
    const payload = await response.json();
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw new Error('The resource response must be an object.');
    for (const collection of COLLECTIONS) {
      if (!Array.isArray(payload[collection.key]) || !payload[collection.key].every(item => validItem(item, collection.key))) {
        throw new Error(`The ${collection.title} collection is missing or contains an invalid item.`);
      }
    }
    state.data = Object.fromEntries(COLLECTIONS.map(collection => [collection.key, payload[collection.key]]));
    buildCatalog();
  } catch (cause) {
    status.textContent = 'Resources could not be loaded.';
    error.textContent = cause instanceof Error ? cause.message : 'The resource request failed.';
    error.hidden = false;
    retry.hidden = false;
  } finally {
    retry.disabled = false;
  }
}

search.addEventListener('input', event => {
  state.query = event.currentTarget.value;
  updateView();
});
retry.addEventListener('click', loadResources);
loadResources();
