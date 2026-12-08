import { useCallback, useEffect, useState } from 'react';

const money = (amount) => new Intl.NumberFormat('en-NG', {
  style: 'currency', currency: 'NGN', maximumFractionDigits: 0,
}).format(amount || 0);

async function api(path, options = {}) {
  const response = await fetch(path, {
    ...options,
    headers: { ...(options.body ? { 'Content-Type': 'application/json' } : {}), ...options.headers },
  });
  const data = response.status === 204 ? {} : await response.json();
  if (!response.ok) throw new Error(data.message || 'The request could not be completed.');
  return data;
}

export default function App() {
  const [authState, setAuthState] = useState(null);
  const [checking, setChecking] = useState(true);
  const [connectionError, setConnectionError] = useState('');

  const refreshAuth = useCallback(async () => {
    try {
      const state = await api('/api/auth/state');
      setAuthState(state);
      setConnectionError('');
    } catch (error) {
      setConnectionError(error.message);
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => { refreshAuth(); }, [refreshAuth]);

  async function authenticate(values) {
    const path = authState?.needsSetup ? '/api/auth/setup' : '/api/auth/login';
    const result = await api(path, { method: 'POST', body: JSON.stringify(values) });
    setAuthState((current) => ({ ...current, needsSetup: false, user: result.user }));
  }

  if (checking) return <div className="app-loading" role="status">Connecting to Haniel Stores…</div>;
  if (connectionError) return <div className="app-loading"><div className="connection-card"><span className="brand-mark">H</span><h1>Can’t reach the store API</h1><p>{connectionError}</p><button className="button button-primary" onClick={refreshAuth}>Try again</button><small>For local development, start both the API and Vite commands shown in the README.</small></div></div>;
  if (!authState?.user) return <AuthScreen state={authState} onAuthenticate={authenticate} />;
  return <InventoryApp user={authState.user} onLogout={refreshAuth} />;
}

function AuthScreen({ state, onAuthenticate }) {
  const needsSetup = state?.needsSetup;
  const [name, setName] = useState('');
  const [email, setEmail] = useState(state?.demoMode ? 'demo@hanielstores.dev' : '');
  const [password, setPassword] = useState(state?.demoMode ? 'DemoPass2026!' : '');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onAuthenticate({ ...(needsSetup ? { name } : {}), email, password });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="auth-shell">
      <section className="auth-brand-panel">
        <div className="brand-lockup"><span className="brand-mark">H</span><span>Haniel <b>Stores</b></span></div>
        <div className="auth-message"><p className="eyebrow-light">A clearer view of your stock</p><h1>Keep the shelves moving.</h1><p>Track products, see what needs a reorder, and make everyday stock decisions from one calm workspace.</p></div>
        <div className="auth-panel-foot"><span>Stock in view</span><span>One tidy dashboard</span><span>Built for independent shops</span></div>
      </section>
      <section className="auth-form-panel">
        <div className="auth-card">
          <p className="eyebrow">{needsSetup ? 'One-time setup' : 'Welcome back'}</p>
          <h2>{needsSetup ? 'Set up your store' : 'Sign in to your account'}</h2>
          <p className="auth-subtitle">{needsSetup ? 'Create the owner account for this local store database.' : 'Your products and stock are waiting.'}</p>
          {state?.demoMode && <div className="demo-login"><strong>Shared demo account</strong><span>Email: demo@hanielstores.dev</span><span>Password: DemoPass2026!</span><button type="button" onClick={() => { setEmail('demo@hanielstores.dev'); setPassword('DemoPass2026!'); }}>Use demo login</button></div>}
          {error && <p className="form-error" role="alert">{error}</p>}
          <form onSubmit={submit}>
            {needsSetup && <><label htmlFor="owner-name">Owner name</label><input id="owner-name" value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" required minLength={2} maxLength={70} /></>}
            <label htmlFor="owner-email">Email address</label><input id="owner-email" type="email" value={email} onChange={(event) => setEmail(event.target.value)} autoComplete="username" required maxLength={254} />
            <label htmlFor="owner-password">Password</label><input id="owner-password" type="password" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete={needsSetup ? 'new-password' : 'current-password'} required minLength={needsSetup ? 12 : 1} maxLength={128} />
            {needsSetup && <small className="field-hint">Use at least 12 characters. Passwords are hashed before they are stored.</small>}
            <button className="button button-primary auth-submit" type="submit" disabled={busy}>{busy ? 'Please wait…' : needsSetup ? 'Create owner account' : 'Sign in'} <span aria-hidden="true">→</span></button>
          </form>
          <p className="auth-footnote">This demo uses a server-side session cookie. Don’t reuse a personal password in a public demo.</p>
        </div>
      </section>
    </main>
  );
}

function InventoryApp({ user, onLogout }) {
  const [summary, setSummary] = useState(null);
  const [products, setProducts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState('');
  const [search, setSearch] = useState('');
  const [lowOnly, setLowOnly] = useState(false);
  const [refreshKey, setRefreshKey] = useState(0);
  const [editor, setEditor] = useState(null);
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(() => {
      setLoading(true);
      setLoadError('');
      const query = new URLSearchParams({ q: search, lowStock: String(lowOnly) });
      Promise.all([api(`/api/products?${query}`), api('/api/dashboard/summary')])
        .then(([productsResult, summaryResult]) => {
          if (!active) return;
          setProducts(productsResult.products);
          setSummary(summaryResult.summary);
        })
        .catch((error) => { if (active) setLoadError(error.message); })
        .finally(() => { if (active) setLoading(false); });
    }, 120);
    return () => { active = false; window.clearTimeout(timer); };
  }, [search, lowOnly, refreshKey]);

  async function saveProduct(values) {
    const editing = Boolean(editor?.id);
    const path = editing ? `/api/products/${editor.id}` : '/api/products';
    await api(path, { method: editing ? 'PUT' : 'POST', body: JSON.stringify(values) });
    setEditor(null);
    setNotice(editing ? 'Product updated.' : 'Product added to your inventory.');
    setRefreshKey((value) => value + 1);
  }

  async function deleteProduct(product) {
    if (!window.confirm(`Remove “${product.name}” from your inventory?`)) return;
    try {
      await api(`/api/products/${product.id}`, { method: 'DELETE' });
      setNotice(`${product.name} removed.`);
      setRefreshKey((value) => value + 1);
    } catch (error) {
      setNotice(error.message);
    }
  }

  async function logout() {
    try { await api('/api/auth/logout', { method: 'POST' }); } finally { onLogout(); }
  }

  return (
    <div className="dashboard-shell">
      <aside className="sidebar">
        <div className="brand-lockup"><span className="brand-mark">H</span><span>Haniel <b>Stores</b></span></div>
        <div className="sidebar-label">WORKSPACE</div>
        <div className="sidebar-link is-current"><span className="side-icon">▦</span> Inventory</div>
        <div className="sidebar-card"><span className="sidebar-card-dot" /><div><strong>Stock overview</strong><small>Keep products ready to sell</small></div></div>
        <div className="sidebar-bottom"><span className="avatar">{user.name.slice(0, 1).toUpperCase()}</span><div className="sidebar-user"><strong>{user.name}</strong><small>{user.email}</small></div><button className="logout-button" onClick={logout} title="Sign out" aria-label="Sign out">↗</button></div>
      </aside>
      <main className="dashboard-main">
        <header className="topbar"><div className="breadcrumb">Workspace <span>/</span> <strong>Inventory</strong></div><div className="topbar-right"><span className="live-dot" /> All changes save to your store database</div></header>
        <div className="dashboard-content">
          <section className="page-heading"><div><p className="eyebrow">{new Intl.DateTimeFormat('en-NG', { weekday: 'long', month: 'long', day: 'numeric' }).format(new Date()).toUpperCase()} · STORE AT A GLANCE</p><h1>Inventory</h1><p className="page-description">Keep product details and stock levels up to date.</p></div><button className="button button-primary add-button" onClick={() => setEditor({})}><span>＋</span> Add product</button></section>
          <section className="stats-grid" aria-label="Inventory summary">
            <StatCard label="Products" value={summary?.productCount ?? '—'} detail="In your catalog" icon="◫" />
            <StatCard label="Units in stock" value={summary?.totalUnits ?? '—'} detail="Across all products" icon="▤" />
            <StatCard label="Inventory value" value={summary ? money(summary.inventoryValue) : '—'} detail="Based on current stock" icon="₦" />
            <StatCard label="Need a reorder" value={summary?.lowStockCount ?? '—'} detail="At or below reorder level" icon="↗" alert={summary?.lowStockCount > 0} />
          </section>
          {notice && <div className="notice-bar" role="status">{notice}<button onClick={() => setNotice('')} aria-label="Dismiss message">×</button></div>}
          {editor !== null && <ProductEditor key={editor.id || 'new'} product={editor.id ? editor : null} onCancel={() => setEditor(null)} onSave={saveProduct} />}
          <section className="inventory-panel">
            <div className="inventory-heading"><div><h2>Products</h2><p>{loading ? 'Refreshing inventory…' : `${products.length} ${products.length === 1 ? 'product' : 'products'} shown`}</p></div><div className="inventory-controls"><label className="search-box"><span aria-hidden="true">⌕</span><input type="search" placeholder="Search name, SKU, category" value={search} onChange={(event) => setSearch(event.target.value)} aria-label="Search products" /></label><label className="filter-toggle"><input type="checkbox" checked={lowOnly} onChange={(event) => setLowOnly(event.target.checked)} /> Low stock</label></div></div>
            {loadError ? <div className="table-state error-state" role="alert"><p>{loadError}</p><button className="button button-outline" onClick={() => setRefreshKey((value) => value + 1)}>Try again</button></div> : loading ? <div className="table-state" role="status">Loading products…</div> : products.length ? <ProductTable products={products} onEdit={setEditor} onDelete={deleteProduct} /> : <div className="table-state"><strong>No matching products</strong><p>Try another search or add a product to this inventory.</p></div>}
          </section>
          <p className="dashboard-disclaimer">Sample catalog data for a portfolio demo. Use the demo account for testing; don’t store real customer information here.</p>
        </div>
      </main>
    </div>
  );
}

function StatCard({ label, value, detail, icon, alert = false }) {
  return <article className={`stat-card${alert ? ' stat-alert' : ''}`}><div className="stat-top"><span>{label}</span><span className="stat-icon" aria-hidden="true">{icon}</span></div><strong className="stat-value">{value}</strong><span className="stat-detail">{detail}</span></article>;
}

function ProductTable({ products, onEdit, onDelete }) {
  return <div className="table-wrap"><table><thead><tr><th>Product</th><th>SKU</th><th>Category</th><th>Price</th><th>In stock</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>{products.map((product) => <tr key={product.id}>
    <td><div className="product-name"><span className="product-thumb">{product.name.slice(0, 1).toUpperCase()}</span><div><strong>{product.name}</strong><small>{product.description || 'No description'}</small></div></div></td>
    <td><span className="sku-code">{product.sku}</span></td><td>{product.category}</td><td className="price-cell">{money(product.price)}</td>
    <td><span className={`stock-badge ${product.isLowStock ? 'stock-low' : 'stock-ok'}`}><span />{product.stock} {product.isLowStock ? 'Low' : 'Available'}</span></td>
    <td><div className="row-actions"><button onClick={() => onEdit(product)} aria-label={`Edit ${product.name}`}>Edit</button><button onClick={() => onDelete(product)} aria-label={`Remove ${product.name}`}>Remove</button></div></td>
  </tr>)}</tbody></table></div>;
}

function ProductEditor({ product, onCancel, onSave }) {
  const [form, setForm] = useState(() => product ? {
    name: product.name, sku: product.sku, category: product.category,
    description: product.description, price: String(product.price),
    stock: String(product.stock), reorderLevel: String(product.reorderLevel),
  } : { name: '', sku: '', category: '', description: '', price: '', stock: '0', reorderLevel: '5' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const isEditing = Boolean(product);
  const set = (key) => (event) => setForm((current) => ({ ...current, [key]: event.target.value }));

  async function submit(event) {
    event.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onSave({ ...form, price: Number(form.price), stock: Number(form.stock), reorderLevel: Number(form.reorderLevel) });
    } catch (requestError) {
      setError(requestError.message);
    } finally {
      setBusy(false);
    }
  }

  return <form className="editor-panel" onSubmit={submit}>
    <div className="editor-heading"><div><p className="eyebrow">CATALOG DETAILS</p><h2>{isEditing ? 'Edit product' : 'Add a product'}</h2></div><button type="button" className="icon-close" onClick={onCancel} aria-label="Close product form">×</button></div>
    {error && <p className="form-error" role="alert">{error}</p>}
    <div className="editor-grid">
      <label>Product name<input value={form.name} onChange={set('name')} required minLength={2} maxLength={80} /></label>
      <label>SKU<input value={form.sku} onChange={set('sku')} required maxLength={30} placeholder="e.g. APP-TEE-010" /></label>
      <label>Category<input value={form.category} onChange={set('category')} required maxLength={50} placeholder="e.g. Apparel" /></label>
      <label>Price (NGN)<input type="number" min="0" step="1" value={form.price} onChange={set('price')} required /></label>
      <label>Stock quantity<input type="number" min="0" step="1" value={form.stock} onChange={set('stock')} required /></label>
      <label>Reorder level<input type="number" min="0" step="1" value={form.reorderLevel} onChange={set('reorderLevel')} required /></label>
      <label className="editor-description">Description<input value={form.description} onChange={set('description')} maxLength={200} placeholder="A short product description" /></label>
    </div>
    <div className="editor-actions"><button type="button" className="button button-outline" onClick={onCancel}>Cancel</button><button type="submit" className="button button-primary" disabled={busy}>{busy ? 'Saving…' : isEditing ? 'Save changes' : 'Add product'}</button></div>
  </form>;
}
