const grid = document.querySelector('#product-grid');
const leadList = document.querySelector('#lead-list');
const deliveryList = document.querySelector('#delivery-list');
const leadCount = document.querySelector('#lead-count');
const adapterName = document.querySelector('#adapter-name');
const replayBtn = document.querySelector('#replay-btn');
const chat = document.querySelector('#sales-chat');

if (window.top !== window) {
  document.querySelector('.frame-notice').hidden = false;
}

if (chat) {
  chat.approval = {
    mode: 'ask',
    rules: [{ tool: 'submit_sales_lead', effect: 'ask' }],
  };
}

function money(value) {
  return new Intl.NumberFormat('en-US', {
    style: 'currency',
    currency: 'USD',
    maximumFractionDigits: 0,
  }).format(value);
}

function renderCatalog(products) {
  grid.replaceChildren();
  for (const product of products) {
    const card = document.createElement('article');
    card.className = 'card';
    const family = document.createElement('span');
    family.className = 'family';
    family.textContent = product.family;
    const title = document.createElement('h3');
    title.textContent = product.name;
    const tagline = document.createElement('p');
    tagline.textContent = product.tagline;
    const price = document.createElement('p');
    price.className = 'price';
    price.textContent = `From ${money(product.pricing.startingAtUsd)} · ${product.pricing.billing}`;
    const specs = document.createElement('ul');
    for (const spec of product.specs.slice(0, 2)) {
      const item = document.createElement('li');
      item.textContent = spec;
      specs.append(item);
    }
    const deploy = document.createElement('p');
    deploy.textContent = product.deployment[0] ?? '';
    card.append(family, title, tagline, price, specs, deploy);
    grid.append(card);
  }
}

function emptyItem(text) {
  const item = document.createElement('li');
  item.className = 'empty';
  item.textContent = text;
  return item;
}

function statusClass(status) {
  if (status === 'accepted') return 'ok';
  if (status === 'deduplicated') return 'dup';
  return 'fail';
}

function renderInbox(snapshot) {
  leadCount.textContent = String(snapshot.leads.length);
  leadList.replaceChildren();
  if (snapshot.leads.length === 0) {
    leadList.append(emptyItem('No leads yet. Approve a submit_sales_lead card to file one.'));
  }
  for (const lead of snapshot.leads) {
    const item = document.createElement('li');
    const kicker = document.createElement('div');
    kicker.className = 'kicker';
    const company = document.createElement('span');
    company.textContent = lead.company;
    const adapter = document.createElement('span');
    adapter.textContent = lead.adapter;
    kicker.append(company, adapter);
    const name = document.createElement('strong');
    name.textContent = `${lead.name} · ${lead.email}`;
    const interest = document.createElement('p');
    interest.textContent = lead.productInterest;
    const key = document.createElement('p');
    key.className = 'mono';
    key.textContent = `Idempotency-Key: ${lead.idempotencyKey}`;
    item.append(kicker, name, interest, key);
    leadList.append(item);
  }

  deliveryList.replaceChildren();
  if (snapshot.deliveries.length === 0) {
    deliveryList.append(emptyItem('Delivery log is empty.'));
  }
  for (const delivery of snapshot.deliveries) {
    const item = document.createElement('li');
    const kicker = document.createElement('div');
    kicker.className = 'kicker';
    const status = document.createElement('span');
    status.className = statusClass(delivery.status);
    status.textContent = delivery.status;
    const hmac = document.createElement('span');
    hmac.className = delivery.hmacVerified ? 'ok' : 'fail';
    hmac.textContent = delivery.hmacVerified ? 'HMAC verified' : `HMAC ${delivery.hmacReason ?? 'failed'}`;
    kicker.append(status, hmac);
    const detail = document.createElement('p');
    detail.textContent = delivery.detail;
    const key = document.createElement('p');
    key.className = 'mono';
    key.textContent = `Idempotency-Key: ${delivery.idempotencyKey ?? '—'}`;
    item.append(kicker, detail, key);
    deliveryList.append(item);
  }
}

async function refreshInbox() {
  const [inbox, config] = await Promise.all([
    fetch('/api/crm/inbox', { credentials: 'same-origin' }).then((response) => response.json()),
    fetch('/api/config', { credentials: 'same-origin' }).then((response) => response.json()),
  ]);
  adapterName.textContent = config.adapter;
  renderInbox(inbox);
}

replayBtn.addEventListener('click', async () => {
  replayBtn.disabled = true;
  try {
    await fetch('/api/demo/redeliver', { method: 'POST', credentials: 'same-origin' });
    await refreshInbox();
  } finally {
    replayBtn.disabled = false;
  }
});

const catalog = await fetch('/api/catalog', { credentials: 'same-origin' }).then((response) => response.json());
renderCatalog(catalog.products);
await refreshInbox();

const events = new EventSource('/api/crm/events');
events.onmessage = () => {
  void refreshInbox();
};
