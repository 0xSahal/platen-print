# Decisions

Where the brief was silent or could be read two ways, this is what was chosen and why.

| Question | Decision | Why |
|---|---|---|
| Currency and tax | GBP, 20% VAT, prices shown including VAT | The brief names VAT and Xero. Both can be changed in Admin > Settings |
| Payment before or after the proof? | Payment first, then the formal proof | The customer has already seen a live proof in the designer. Staff only work on paid jobs, and nothing prints until approval |
| What is a "quote"? | A saved, unpaid configuration | It gives the QUOTE stage a real meaning with no separate quote form |
| Several products in one basket? | One order is one job | Each job has its own proof, files and stage. Mixing them would make the approval gate unclear |
| What is a reorder? | A new job at today's price, with the approval carried over | The artwork is identical and already approved, so it goes straight to production once paid |
| "Score" of a saved design | Print readiness out of 100 | It is computed from resolution, safe area, text size and missing data, and tells the customer what to fix |
| "MTB boards" | Handlebar number boards for mountain biking | It sits beside race numbers in the brief. As a product is data, the reading can be changed without code |
| AI files | Accepted when they contain PDF data, as Illustrator saves by default | Others cannot be previewed reliably, so staff attach a proof image to them |
| Section 9 gives customers an order's "files", section 10 says they never see production files | Customers get every proof version, the approval record and the invoice. Bleed PDFs, PNGs and per-row files are for staff only | Section 10 is the stricter rule and is stated as an access rule |
| Who can approve? | Only the customer | The approval log has to mean something. Staff can issue proofs but not approve them |
| Can an approval be withdrawn? | Staff can move a job back to artwork, which locks its files again | Mistakes get noticed after approval. The log keeps both events |
| Uploaded artwork | Always checked by staff before the proof goes out | The designer enforces the print rules. A finished file cannot be trusted to |
| Colour | RGB on screen, converted to CMYK in the PDF. Cut lines are a named `CutContour` spot colour | It is a plain conversion with no ICC profile. A real shop would supply its press profile |
| Long names in a list | Letter spacing tightens, then size shrinks to a set minimum. If it still does not fit, the row is flagged | No name is ever cut off, and nothing falls below a readable size |
| List size | 500 rows per job | It keeps generation inside one server run. If a run is cut short, it resumes where it stopped |

## Architecture

- **One engine for browser and server.** The alternative, a canvas library on screen and separate PDF code, drifts: line breaks and widths differ, and the customer approves something that is not what prints.
- **Own login instead of Supabase Auth.** It is a small amount of code (scrypt, hashed session tokens, rate limits), it works before any account exists, and it also issues bearer tokens for a mobile app. The trade-off is no social login.
- **A JSON API with services behind it.** Pages and the API call the same services, so a mobile app or corporate portal can use the platform as it stands.
- **Hosted card page.** Stripe Checkout takes the card, so card details never touch this server. The amount is confirmed with Stripe, not read from the return link. Stripe's local-currency conversion is off, so the customer pays exactly the quoted GBP price. A signed webhook records the payment even if the customer closes the tab. Editing or deleting a quote closes any Stripe page still open for it, so nobody pays an old price or for a deleted order.
- **Uploaded PDFs print as they look.** Print uses the same crop and rotation a PDF viewer shows, because that is what the customer approved.
- **Xero export as CSV.** It uses Xero's own import columns and sequential invoice numbers. The API version would send the same rows.

## Left out on purpose

- No subscriptions or recurring billing, as the brief asks.
- No refunds, courier tracking or stock. Staff would refund from the payment provider for now.
- No corporate account screens. The tables and links are in place.
- The live site uses Stripe in test mode (card 4242 4242 4242 4242, any future date and CVC). Without a Stripe key, a clearly labelled test payment page stands in for it.
