# Haniel Stores — inventory manager

Haniel Stores extends my authentication UI and Express products CRUD assignment into a full-stack shop inventory dashboard. A store owner signs in, searches the catalog, updates stock, and gets low-stock and inventory-value summaries.

## Features

- First-run owner setup and sign-in with password hashes derived using Node's built-in `scrypt`.
- Random server-side sessions stored as SHA-256 token hashes in SQLite; the browser receives an `HttpOnly`, `SameSite=Lax` cookie.
- Authenticated product create, read, update, and delete operations.
- Search by product name, SKU, and category; filter for items at or below their reorder level.
- Dashboard summaries for catalog count, unit count, inventory value, and low-stock items.
- Server-side validation, unique SKU handling, rate-limited authentication, Helmet headers, and bounded request bodies.

## Technology

- React 19, Vite, and custom responsive CSS
- Node.js 24+, Express 5, and SQLite through Node's built-in `node:sqlite` module
- Server-side sessions, Node `scrypt` password hashing, and a REST API

## Run locally

Install dependencies once:

```bash
npm ci
```

Start the API in one terminal:

```bash
npm run dev:api
```

Start Vite in a second terminal:

```bash
npm run dev:web
```

Open the local URL printed by Vite. The first local visit prompts you to create one owner account. SQLite is created at `data/haniel-stores.sqlite` by default. Set `DB_PATH` to move it. Node 24 is required for the built-in SQLite API.

For a production build and local preview:

```bash
npm run build
npm start
```

## Demo sign-in

The included Render configuration enables a shared demonstration account:

- Email: `demo@hanielstores.dev`
- Password: `DemoPass2026!`

This is a public demo credential, not a secret. Do not use it for any personal or production account. Anyone can edit the shared sample products in a live deployment.

## API

| Method | Route | Access | Description |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Public | Service health check |
| `GET` | `/api/auth/state` | Public | Current session and first-run setup state |
| `POST` | `/api/auth/setup` | Public, first run only | Create the first owner |
| `POST` | `/api/auth/login` | Public | Start a server-side session |
| `POST` | `/api/auth/logout` | Signed in | Revoke the current session |
| `GET` | `/api/dashboard/summary` | Signed in | Read inventory totals and low-stock count |
| `GET` | `/api/products` | Signed in | Search and filter products |
| `POST` | `/api/products` | Signed in | Add a product |
| `PUT` | `/api/products/:id` | Signed in | Update a product |
| `DELETE` | `/api/products/:id` | Signed in | Remove a product |

## Deployment and scope

`render.yaml` configures a single Node web service for both the API and built React app. The free Render filesystem is temporary, so demo accounts and inventory may reset when the service restarts or redeploys. Use a persistent disk or managed database before using it for real business records.

This portfolio demo has one owner account and no email verification, password reset, staff roles, product images, checkout, or payment integration. Sample catalog names, stock, and prices are fictitious.

**Source code:** [GitHub repository](https://github.com/jasperhaniel-coder/haniel-stores-manager)  
**Live demo:** [haniel-stores-manager-g0i8.onrender.com](https://haniel-stores-manager-g0i8.onrender.com)  
**API health:** [health endpoint](https://haniel-stores-manager-g0i8.onrender.com/api/health)

