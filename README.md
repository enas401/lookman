# LookMan: Men's Clothing Store (Full Stack)

An e-commerce project built with **Node.js + SQLite**, with no external libraries (no `npm install` needed).

## Running the project
**Windows:** double-click `start.bat` (it starts the server and opens the browser).

Or manually:
1. Install Node.js **22.13 or newer** (24 recommended) from nodejs.org
2. Open a terminal in the project folder and run `node server.js`
3. Open http://localhost:3000

The database (`store.db`) is created automatically on first run, with 15 products and discount coupons.

**Admin account:** `admin@lookman.com` / `admin123` (development default; set `ADMIN_PASSWORD` before the first run).

## Product images
Put images in `public/images/` named `1.jpg` to `15.jpg` (the product number). An emoji is shown if an image is missing.

## Structure
- `server.js`: server, API and database
- `public/index.html`: front end (HTML, CSS, JavaScript)

## Database tables
users, sessions, products, ratings, comments, favorites, coupons, orders, order_items

## API
| Method | Path | Description |
|---|---|---|
| POST | /api/register, /api/login | Sign up / sign in |
| GET | /api/me | User data, ratings, favorites and purchases |
| GET | /api/products | Products with average ratings |
| POST | /api/rate | Rate from 1 to 5 |
| GET / POST | /api/comments/:id, /api/comments | Comments |
| POST | /api/favorites | Add or remove a favorite |
| GET | /api/coupon?code= | Check a coupon |
| POST | /api/orders | Create an order (prices are calculated on the server) |
| GET | /api/cf/similar/:id, /api/cf/recommend | Collaborative filtering |
| GET | /api/admin/stats | Statistics (admin only) |

## Recommendation system (Hybrid)
1. **Item-Based Collaborative Filtering:** a users × products rating matrix, with Cosine Similarity `sim(A,B) = (A·B) / (|A| × |B|)`.
2. **Content and behaviour heuristics:** category, tags, products bought together, and weighted user actions (purchase 3, cart 2, favorite 2, view 1, rating = stars − 3).
3. The front end combines both.

**Demo data:** 10 demo users with ratings. **Evaluation:** Hit Rate@5 (Leave-One-Out), compared with popularity and random suggestions. The figures are illustrative.

## Coupons
The admin can add, change or delete coupons from the dashboard. Defaults: LOOK10, LOOK20, LOOK50.

## Security
Passwords are hashed with scrypt and a salt, sessions use random tokens with customer and admin roles, input is validated on the server, and path traversal is blocked.

## Still needed for production
HTTPS, a real payment gateway (Paymob/Fawry), rate limiting and password reset.

## Deployment (Render)
1. Push the project to GitHub.
2. On render.com choose New + > Blueprint and select the repository (it reads `render.yaml`).
3. Enter a strong `ADMIN_PASSWORD` and click Apply.

On the free plan the service sleeps when idle and the SQLite database is reset on each deploy.
