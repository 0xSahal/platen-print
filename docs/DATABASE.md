# Database

Postgres, defined in `src/server/db/schema.ts` and created by the SQL in `drizzle/`. Locally it runs on PGlite (Postgres compiled to WASM). Live, it runs on Supabase. Both use the same migrations.

```mermaid
erDiagram
  organisations ||--o{ users : has
  organisations ||--o{ orders : "billed to"
  users ||--o{ sessions : "logged in"
  users ||--o{ designs : saves
  users ||--o{ uploads : owns
  users ||--o{ orders : places
  divisions ||--o{ products : groups
  products ||--o{ templates : offers
  products ||--o{ designs : "designed for"
  products ||--o{ orders : "ordered as"
  orders ||--|{ proofs : "v1, v2"
  orders ||--o{ order_events : "stage history"
  proofs ||--o{ proof_events : "approval log"
  proofs ||--o{ print_files : unlocks
  orders ||--o| invoices : "billed by"
  orders ||--o{ emails : about
```

## Tables

| Table | Holds | Worth knowing |
|---|---|---|
| `users` | Customers and staff, separated by `role` | Email is unique regardless of case. Passwords are scrypt hashes |
| `organisations` | Corporate accounts | Already linked to users and orders. No screens yet |
| `sessions` | Active logins | Stores a SHA-256 of the token, never the token |
| `password_resets` | Reset links | Hashed, single use, expiring |
| `rate_limits` | Attempt counters | For login, sign-up, reset and uploads |
| `divisions` | The six business areas | Rows, so a seventh is an insert |
| `products` | One flexible product per family | `config` holds sizes, shapes, materials, options and print rules. `pricing` holds rates and volume tiers |
| `templates` | Starting designs and the gallery | Rescaled to the size the customer picks |
| `uploads` | Every customer file | Original plus a safe PNG preview. The type is read from the file's bytes |
| `designs` | Saved designs | `score` is print readiness out of 100 |
| `orders` | One job each | `price` is a snapshot and never changes after payment. `approved_proof_id` is the gate |
| `proofs` | v1, v2 and so on | A full copy of the artwork and list. Unique per order and version |
| `proof_events` | Who did what to which version, when, from which IP | Only ever added to. The name is copied in, so later account changes do not rewrite history |
| `order_events` | Every stage change | Feeds the job history |
| `print_files` | Generated files | Tied to a proof, with a checksum. `row_index` is the CSV row |
| `invoices` | Invoice numbers | A sequence of their own, given at payment. One per order |
| `emails` | Every message | Written before sending, so a mail fault is visible and never breaks an order |
| `settings` | Currency, VAT and delivery | Edited in Admin > Settings |

## Choices

- **Money is whole pence.** Unit rates are tenths of a penny, so a 7.2p sticker keeps its precision.
- **JSON for artwork, product rules and selections.** They are read and written whole and validated by zod on the way in. Everything searched or reported on, such as stage, customer, date, product and total, is a real column with an index.
- **Row-level security is on for every table, with no policies.** Only the server reaches the database. Supabase's public REST API can read nothing, even with the anon key.
- **Files are in a private bucket.** Rows hold the key, and downloads go through routes that check the role first.
