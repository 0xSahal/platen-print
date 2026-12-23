# Platen

A web-to-print platform for a shop with six divisions: labels and stickers, race and event numbers, MTB boards, stamps, trophies and laser-cut work. Customers set a size, see the price, design or upload artwork, pay, and approve a proof. Staff run the job through one pipeline and download press-ready files.

"Platen" is a made-up brand for this assessment, and every design in the gallery is a sample drawn in the app's own designer.

Live: https://platen-print.vercel.app (payments run in Stripe test mode)

## Run it

Needs Node 22 or newer. No accounts are required: without keys the app uses a built-in Postgres, a local folder for files, a test payment page and an email log.

```bash
npm install
npm run setup   # migrations, catalogue, demo accounts and demo jobs
npm run dev     # http://localhost:3000
```

Demo logins are `admin@platen.example` and `customer@platen.example`. `npm run setup` writes their passwords to `.env.local`, which is never committed.

## How it fits together

```
src/engine      Pure TypeScript: pricing, geometry, text fitting, checks, rendering, pipeline rules
src/server      Database, storage, login, print output, and one service file per area
src/app/api     JSON API: thin routes that check the role, validate, and call a service
src/app         Pages: shop, designer, customer account, admin
src/components  Interface pieces shared by those pages
drizzle         SQL migrations
tests           Engine tests and full job-flow tests
scripts         Setup, plus two checks to run against a live server
```

**The proof is the print.** The browser and the server run the same `src/engine` code. A design becomes one list of paint instructions, which is drawn as SVG on screen, and as a vector CMYK PDF and a high-resolution PNG for production. Text is measured from the font files themselves, so a name that fits on screen fits on press.

**A product is data.** Sizes, shapes, materials, options and price tiers live in the `products` table and are edited in Admin > Products. A new product or division needs no code.

**Approval is a gate, not a label.** Print files are generated only from an approved proof. The API refuses them without one, whatever the interface shows.

## Checks

```bash
npm test             # pricing, fitting, print output, job flow, access rules
npm run typecheck
npm run lint
npm run build
node scripts/smoke.mjs   [url]   # every page, for each role
node scripts/journey.mjs [url]   # sign-up to reorder, plus refusals. Creates test jobs
node scripts/edge.mjs    [url]   # 137 awkward or hostile inputs. Development only: needs the simulated payment page
```

## More

- [Database](docs/DATABASE.md)
- [Decisions, and where the brief was silent](docs/DECISIONS.md)
- [Going live](docs/DEPLOY.md)
- [PRD checklist](docs/CHECKLIST.md)

The fonts in `public/fonts` come from Google Fonts and keep their own open licences.
